import { test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { signDownloadPayload } from "../worker/crypto.ts";

// The Worker uses extensionless imports (resolved by wrangler); teach Node the same.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\.\/\w+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { default: worker } = await import("../worker/index.ts");

// No GitHub release unless a test publishes one.
let published: unknown = null;
let offline = false;
globalThis.fetch = (async (input: RequestInfo | URL) => {
  const url = String(input);
  if (offline) throw new TypeError("network down");
  if (url.endsWith("/releases/latest/download/latest.json")) {
    return published ? Response.json(published) : new Response("Not Found", { status: 404 });
  }
  if (url.endsWith("/releases/download/v9.9.9/Lumos-Windows-Setup.exe")) return new Response("MZ-release");
  throw new Error(`unexpected fetch: ${url}`);
}) as typeof fetch;

const SECRET = "test-signing-secret";
const { DEFAULT_APP_CONFIG } = await import("../worker/types.ts");
const KEY = DEFAULT_APP_CONFIG.installerKey;

async function download(asset: Response, r2Body?: string) {
  const writes: string[] = [];
  const row = {
    id: "tok",
    build_config_json: "{}",
    disabled: 0,
    expires_at: null,
    max_downloads: null,
    download_count: 0,
  };
  const env = {
    DOWNLOAD_SIGNING_SECRET: SECRET,
    CONFIG: { get: async () => null },
    ASSETS: { fetch: async () => asset },
    INSTALLERS: r2Body && {
      get: async () => ({
        body: new Response(r2Body).body,
        size: r2Body.length,
        writeHttpMetadata() {},
      }),
    },
    DB: {
      prepare: (sql: string) => ({
        bind: () => ({
          first: async () => row,
          run: async () => void writes.push(sql),
        }),
      }),
    },
  };
  const exp = Math.floor(Date.now() / 1000) + 60;
  const sig = await signDownloadPayload(SECRET, { tokenId: "tok", r2Key: KEY, exp });
  const req = new Request(`https://lumos.test/api/dl?t=tok&exp=${exp}&sig=${sig}`);
  const res = await worker.fetch(req, env as never);
  return { res, counted: writes.some((sql) => sql.startsWith("UPDATE tokens")) };
}

const spaFallback = () =>
  new Response("<html></html>", { headers: { "content-type": "text/html; charset=utf-8" } });

test("/api/dl serves the bundled installer", async () => {
  const exe = new Response("MZ", { headers: { "content-type": "application/octet-stream" } });
  const { res, counted } = await download(exe);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "MZ");
  assert.equal(counted, true);
});

test("/api/dl returns installer_missing, uncounted, when assets answer with the SPA page", async () => {
  const { res, counted } = await download(spaFallback());
  assert.equal(res.status, 404);
  assert.equal(((await res.json()) as { code: string }).code, "installer_missing");
  assert.equal(counted, false);
});

test("/api/dl falls through to R2 when assets answer with the SPA page", async () => {
  const { res } = await download(spaFallback(), "MZ-r2");
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "MZ-r2");
});

test("a failed GitHub read is not the same as nothing published", async () => {
  // Its own copy of the module, so nothing is remembered from the other tests.
  const { latestRelease } = await import(`../worker/release.ts?${"fresh"}`);
  offline = true;
  assert.equal(await latestRelease(0), undefined);
  offline = false;
  assert.equal(await latestRelease(100_000), null);
});

// Last on purpose: the Worker remembers a published release for five minutes.
test("/api/config keeps the stored config without a release, then lists a published one", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 120_000 });
  const env = { CONFIG: { get: async () => null } };
  const config = async () =>
    (await (await worker.fetch(new Request("https://lumos.test/api/config"), env as never)).json()) as {
      latestVersion: string;
      downloads: { name: string; url: string }[];
    };
  const before = await config();
  assert.equal(before.latestVersion, DEFAULT_APP_CONFIG.latestVersion);
  assert.deepEqual(before.downloads, []);

  const file = { size: 10, sha256: "a".repeat(64) };
  published = {
    version: "9.9.9",
    notes: "new",
    files: [
      { name: "Lumos-Windows-Setup.exe", ...file },
      { name: "Lumos-Linux.deb", ...file },
      { name: "evil.sh", ...file },
    ],
  };
  t.mock.timers.tick(120_000);
  const after = await config();
  assert.equal(after.latestVersion, "9.9.9");
  assert.deepEqual(
    after.downloads.map((d) => d.url),
    ["Lumos-Windows-Setup.exe", "Lumos-Linux.deb"].map(
      (name) => `https://github.com/ikio-nen/lumos/releases/download/v9.9.9/${name}`,
    ),
  );

  published = null; // GitHub goes away: keep the last good answer.
  t.mock.timers.tick(600_000);
  assert.equal((await config()).latestVersion, "9.9.9");

  const { res, counted } = await download(spaFallback());
  assert.equal(await res.text(), "MZ-release");
  assert.equal(res.headers.get("content-disposition"), 'attachment; filename="Lumos-Windows-Setup.exe"');
  assert.equal(res.headers.get("x-lumos-sha256"), "a".repeat(64));
  assert.equal(counted, true);

  offline = true; // The release is known, but its file can't be fetched: serve and describe the older one.
  const { res: older } = await download(spaFallback(), "MZ-r2");
  assert.equal(await older.text(), "MZ-r2");
  assert.equal(older.headers.get("x-lumos-sha256"), null);
  assert.equal(
    older.headers.get("content-disposition"),
    `attachment; filename="${DEFAULT_APP_CONFIG.installerFilename}"`,
  );
});
