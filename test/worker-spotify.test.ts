import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import { encryptSecret, signAccessSession } from "../worker/crypto.ts";

// The worker uses extensionless imports (bundler resolution); teach node to follow them.
registerHooks({
  resolve: (spec, ctx, next) => next(/^\.\/\w+$/.test(spec) ? `${spec}.ts` : spec, ctx),
});
const { handleSpotifyCallback, handleSpotifyNowPlaying, handleSpotifySettings, handleSpotifyStatus } =
  await import("../worker/spotify.ts");

const SECRET = "test-secret";
const FUTURE = Date.now() + 3_600_000;

async function setup(row: { scopes?: string; recent?: number } = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8"));
  db.exec("PRAGMA foreign_keys = OFF");
  for (const id of ["tokA", "tokB"]) {
    db.prepare(
      "INSERT INTO tokens (id, label, token_prefix, token_hash, created_at) VALUES (?, ?, 'p', ?, 0)",
    ).run(id, id, id);
  }
  db.prepare(
    `INSERT INTO spotify_connections (session_id, token_id, refresh_token_enc, access_token_enc, access_expires_at,
      scopes, sync_enabled, recently_played_enabled, library_enabled, created_at, updated_at)
     VALUES ('sid', 'tokA', ?, ?, ?, ?, 1, ?, 1, 0, 0)`,
  ).run(
    await encryptSecret(SECRET, "refresh"),
    await encryptSecret(SECRET, "access"),
    FUTURE,
    row.scopes ?? "user-read-currently-playing user-read-recently-played",
    row.recent ?? 1,
  );
  const env = {
    TOKEN_SECRET: SECRET,
    SPOTIFY_CLIENT_ID: "id",
    SPOTIFY_CLIENT_SECRET: "secret",
    DB: {
      prepare: (sql: string) => ({
        bind: (...args: any[]) => ({
          first: async () => db.prepare(sql).get(...args) ?? null,
          run: async () => db.prepare(sql).run(...args),
        }),
      }),
    },
  } as any;
  const access = await signAccessSession(SECRET, { tokenId: "tokA", email: "a@example.com", exp: FUTURE });
  const req = (init: RequestInit = {}) =>
    new Request("https://x.test/", { ...init, headers: { cookie: `lumos_access=${access}; lumos_sp_sid=sid` } });
  return { db, env, req };
}

/** Replace fetch with canned Spotify answers; returns the list of paths called. */
function mockSpotify(t: any, answers: Record<string, () => Response>) {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const path = new URL(url).pathname.split("/").pop()!;
    calls.push(path);
    return answers[path]();
  });
  return calls;
}

const recent = () =>
  Response.json({ items: [{ played_at: "2026-01-01T00:00:00Z", track: { name: "Old", artists: [{ name: "X" }], album: { images: null } } }] });
const idle = () => new Response(null, { status: 204 });

test("idle returns the last track separately, and caches it", async (t) => {
  const { env, req } = await setup();
  const calls = mockSpotify(t, { "currently-playing": idle, "recently-played": recent });
  for (let i = 0; i < 2; i++) {
    const body: any = await (await handleSpotifyNowPlaying(req(), env)).json();
    assert.equal(body.track, null);
    assert.equal(body.lastTrack.title, "Old");
    assert.equal(body.lastTrack.position, 0);
  }
  assert.deepEqual(calls, ["currently-playing", "recently-played", "currently-playing"]);
});

test("history is not read without the recently-played opt-in", async (t) => {
  const { env, req } = await setup({ recent: 0 });
  const calls = mockSpotify(t, { "currently-playing": idle, "recently-played": recent });
  const body: any = await (await handleSpotifyNowPlaying(req(), env)).json();
  assert.equal(body.lastTrack, null);
  assert.deepEqual(calls, ["currently-playing"]);
});

test("a failing history lookup still gives a clean idle response", async (t) => {
  const { env, req } = await setup();
  t.mock.method(console, "error", () => {});
  mockSpotify(t, { "currently-playing": idle, "recently-played": () => new Response("<html>") });
  const res = await handleSpotifyNowPlaying(req(), env);
  assert.equal(res.status, 200);
  assert.equal(((await res.json()) as any).lastTrack, null);
});

test("rate limits and outages are errors, with no history call", async (t) => {
  for (const status of [429, 503]) {
    const { env, req } = await setup();
    t.mock.restoreAll();
    const calls = mockSpotify(t, { "currently-playing": () => new Response("", { status }), "recently-played": recent });
    assert.equal((await handleSpotifyNowPlaying(req(), env)).status, 502);
    assert.deepEqual(calls, ["currently-playing"]);
  }
});

test("library is only offered when its scopes were granted", async () => {
  const patch = { method: "PATCH", body: JSON.stringify({ libraryEnabled: true }) };
  const two = await setup();
  const status: any = await (await handleSpotifyStatus(two.req(), two.env)).json();
  assert.deepEqual([status.libraryAvailable, status.libraryEnabled], [false, false]);
  assert.equal((await handleSpotifySettings(two.req(patch), two.env)).status, 400);

  const four = await setup({ scopes: "user-library-read playlist-read-private" });
  assert.equal((await handleSpotifySettings(four.req(patch), four.env)).status, 200);
});

test("callback needs the starting browser, and a new token resets the toggles", async (t) => {
  const { db, env } = await setup();
  mockSpotify(t, { token: () => Response.json({ access_token: "a", refresh_token: "r" }) });
  const finish = (tokenId: string, cookie: string) => {
    db.prepare(
      "INSERT INTO spotify_oauth_states (state, session_id, token_id, expires_at) VALUES ('st', 'sid', ?, ?)",
    ).run(tokenId, FUTURE);
    const url = new URL("https://x.test/auth/spotify/callback?code=c&state=st");
    return handleSpotifyCallback(new Request(url, { headers: { cookie } }), env, url);
  };
  const row = () => {
    const r: any = db.prepare("SELECT * FROM spotify_connections WHERE session_id = 'sid'").get();
    return [r.token_id, r.sync_enabled, r.recently_played_enabled, r.library_enabled];
  };

  const stolen = await finish("tokB", "lumos_sp_sid=other");
  assert.match(stolen.headers.get("location")!, /invalid_state/);
  assert.deepEqual(row(), ["tokA", 1, 1, 1]);

  await finish("tokA", "lumos_sp_sid=sid");
  assert.deepEqual(row(), ["tokA", 1, 1, 1]);

  await finish("tokB", "lumos_sp_sid=sid");
  assert.deepEqual(row(), ["tokB", 0, 0, 0]);
});
