// Spotify OAuth Authorization Code flow (server-side in Cloudflare Worker).
// Strictly gated behind a valid, active, email-bound access token issued by the admin.
// Scopes: `user-read-currently-playing user-read-recently-played` only.
// Refresh tokens are encrypted with AES-256-GCM (TOKEN_SECRET) before storing in D1.
// Privacy toggles default OFF (0). Unlink deletes the row from D1 immediately.

import {
  decryptSecret,
  emailsMatch,
  encryptSecret,
  generateNonce,
  verifyAccessSession,
} from "./crypto";
import type { Env, SpotifyConnectionRow, TokenRow } from "./types";

export const SPOTIFY_SCOPES =
  "user-read-currently-playing user-read-recently-played";
export const ACCESS_COOKIE = "lumos_access";
const SESSION_COOKIE = "lumos_sp_sid";
const ACCOUNTS_BASE = "https://accounts.spotify.com";
const API_BASE = "https://api.spotify.com/v1";
const LIBRARY_SCOPES = ["user-library-read", "playlist-read-private"];
const LAST_TRACK_TTL_MS = 45_000;

/** Library endpoints only work for connections that were granted the (no longer requested) library scopes. */
function hasLibraryScopes(row: Pick<SpotifyConnectionRow, "scopes">): boolean {
  const granted = row.scopes.split(/\s+/);
  return LIBRARY_SCOPES.every((s) => granted.includes(s));
}

function json(data: unknown, status = 200, extraHeaders?: Headers): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(JSON.stringify(data), { status, headers });
}

async function spotifyApiError(res: Response): Promise<Response> {
  let detail = "";
  try {
    const raw = await res.text();
    try {
      const parsed = JSON.parse(raw) as { error?: { message?: string } | string };
      if (typeof parsed.error === "string") detail = parsed.error;
      else if (parsed.error?.message) detail = parsed.error.message;
      else detail = raw;
    } catch {
      detail = raw;
    }
  } catch {
    detail = "";
  }
  const clean = detail.replace(/\s+/g, " ").trim().slice(0, 180);
  const msg = clean ? `Spotify API returned ${res.status}: ${clean}` : `Spotify API returned ${res.status}`;
  return json({ ok: false, error: msg }, 502);
}

function getMasterSecret(env: Env): string {
  return (env.TOKEN_SECRET || env.DOWNLOAD_SIGNING_SECRET || "").trim();
}

function isSpotifyConfigured(env: Env): boolean {
  return Boolean(
    env.SPOTIFY_CLIENT_ID?.trim() &&
      env.SPOTIFY_CLIENT_SECRET?.trim() &&
      getMasterSecret(env),
  );
}

function requestOrigin(req: Request): string {
  const url = new URL(req.url);
  const fwdHost = (req.headers.get("x-forwarded-host") ?? "").split(",")[0].trim().toLowerCase();
  const fwdProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const allowedHosts = new Set([
    "lumos.745482.xyz",
    "lumos-windows.falacylabs.workers.dev",
    "localhost",
    "127.0.0.1",
  ]);
  if (fwdHost) {
    const bareHost = fwdHost.split(":")[0];
    if (allowedHosts.has(bareHost)) {
      const proto = fwdProto === "http" || fwdProto === "https" ? fwdProto : url.protocol.replace(":", "");
      return `${proto}://${fwdHost}`;
    }
  }
  return url.origin;
}

function redirectUri(req: Request, env: Env): string {
  const origin = requestOrigin(req);
  const bareHost = new URL(origin).hostname.toLowerCase();
  if (bareHost === "lumos.745482.xyz" || bareHost === "lumos-windows.falacylabs.workers.dev") {
    return `${origin}/auth/spotify/callback`;
  }
  if (env.SPOTIFY_REDIRECT_URI?.trim()) return env.SPOTIFY_REDIRECT_URI.trim();
  return `${origin}/auth/spotify/callback`;
}

export function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function cookieHeader(
  req: Request,
  name: string,
  value: string,
  maxAge = 60 * 60 * 24 * 30,
): string {
  const fwdProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const secure = fwdProto ? fwdProto === "https" : new URL(req.url).protocol === "https:";
  const attrs = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

/** Verify the browser's email-bound access cookie AND re-check token status in D1. */
export async function requireActiveAccessToken(
  req: Request,
  env: Env,
): Promise<{ ok: true; token: TokenRow; email: string } | { ok: false; error: string; code: string }> {
  const secret = getMasterSecret(env);
  if (!secret) return { ok: false, error: "Server signing secret is not configured.", code: "missing_secret" };

  const session = await verifyAccessSession(secret, readCookie(req, ACCESS_COOKIE));
  if (!session) {
    return {
      ok: false,
      error: "Enter the access token sent to your email before linking Spotify.",
      code: "token_required",
    };
  }

  const row = await env.DB.prepare("SELECT * FROM tokens WHERE id = ? LIMIT 1")
    .bind(session.tokenId)
    .first<TokenRow>();
  if (!row || row.disabled) {
    return { ok: false, error: "This access token has been revoked.", code: "token_revoked" };
  }
  if (row.expires_at !== null && row.expires_at <= Date.now()) {
    return { ok: false, error: "This access token has expired.", code: "token_expired" };
  }
  if (!row.spotify_allowed) {
    return { ok: false, error: "Spotify linking is disabled for this token.", code: "spotify_denied" };
  }
  if (row.allowed_email && !emailsMatch(row.allowed_email, session.email)) {
    return { ok: false, error: "This token does not match your email.", code: "email_mismatch" };
  }

  return { ok: true, token: row, email: session.email || row.allowed_email || "" };
}

async function exchangeToken(env: Env, body: URLSearchParams): Promise<{
  ok: true;
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  scope?: string;
} | { ok: false; error: string }> {
  const basic = btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`);
  const res = await fetch(`${ACCOUNTS_BASE}/api/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${basic}`,
      "content-type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !data.access_token) {
    return { ok: false, error: data.error_description || data.error || `Spotify token error (${res.status})` };
  }
  return {
    ok: true,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in ?? 3600,
    scope: data.scope,
  };
}

async function getValidAccessToken(env: Env, row: SpotifyConnectionRow): Promise<string | null> {
  const secret = getMasterSecret(env);
  if (!secret || !isSpotifyConfigured(env)) return null;

  const now = Date.now();
  if (row.access_token_enc && row.access_expires_at && row.access_expires_at > now + 30_000) {
    try {
      return await decryptSecret(secret, row.access_token_enc);
    } catch {
      // fall through to refresh
    }
  }

  let refreshToken: string;
  try {
    refreshToken = await decryptSecret(secret, row.refresh_token_enc);
  } catch {
    return null;
  }

  const exchanged = await exchangeToken(
    env,
    new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }),
  );
  if (!exchanged.ok) return null;

  const accessEnc = await encryptSecret(secret, exchanged.accessToken);
  const refreshEnc = exchanged.refreshToken
    ? await encryptSecret(secret, exchanged.refreshToken)
    : row.refresh_token_enc;
  const expiresAt = now + exchanged.expiresIn * 1000;

  await env.DB.prepare(
    `UPDATE spotify_connections
     SET access_token_enc = ?, access_expires_at = ?, refresh_token_enc = ?, updated_at = ?
     WHERE session_id = ?`,
  )
    .bind(accessEnc, expiresAt, refreshEnc, now, row.session_id)
    .run();

  return exchanged.accessToken;
}

export async function handleSpotifyStatus(req: Request, env: Env): Promise<Response> {
  const configured = isSpotifyConfigured(env);
  const access = await requireActiveAccessToken(req, env);
  const sid = readCookie(req, SESSION_COOKIE);

  if (!access.ok) {
    return json({
      ok: true,
      configured,
      requiresToken: true,
      accessGranted: false,
      accessEmail: null,
      connected: false,
      scopes: SPOTIFY_SCOPES,
      devModeLimit: 5,
    });
  }

  if (!sid) {
    return json({
      ok: true,
      configured,
      requiresToken: true,
      accessGranted: true,
      accessEmail: access.email || null,
      tokenLabel: access.token.label,
      connected: false,
      scopes: SPOTIFY_SCOPES,
      devModeLimit: 5,
    });
  }

  const row = await env.DB.prepare(
    "SELECT session_id, token_id, linked_email, spotify_user_id, display_name, scopes, sync_enabled, recently_played_enabled, library_enabled, updated_at FROM spotify_connections WHERE session_id = ? AND token_id = ? LIMIT 1",
  )
    .bind(sid, access.token.id)
    .first<Omit<SpotifyConnectionRow, "refresh_token_enc" | "access_token_enc" | "access_expires_at" | "created_at">>();

  if (!row) {
    return json({
      ok: true,
      configured,
      requiresToken: true,
      accessGranted: true,
      accessEmail: access.email || null,
      tokenLabel: access.token.label,
      connected: false,
      scopes: SPOTIFY_SCOPES,
      devModeLimit: 5,
    });
  }

  return json({
    ok: true,
    configured,
    requiresToken: true,
    accessGranted: true,
    accessEmail: access.email || null,
    tokenLabel: access.token.label,
    connected: true,
    displayName: row.display_name || "Spotify user",
    scopes: row.scopes,
    syncEnabled: Boolean(row.sync_enabled),
    recentlyPlayedEnabled: Boolean(row.recently_played_enabled),
    libraryAvailable: hasLibraryScopes(row),
    libraryEnabled: Boolean(row.library_enabled) && hasLibraryScopes(row),
    updatedAt: row.updated_at,
    devModeLimit: 5,
  });
}

export async function handleSpotifyConnect(req: Request, env: Env, url: URL): Promise<Response> {
  // Strictly block linking until the user has unlocked this session with their email-bound token.
  const access = await requireActiveAccessToken(req, env);
  if (!access.ok) {
    return json({ ok: false, error: access.error, code: access.code }, 403);
  }

  if (!isSpotifyConfigured(env)) {
    return json(
      {
        ok: false,
        error: "Spotify OAuth is not configured on this server yet. Add SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, and TOKEN_SECRET via wrangler secret.",
        code: "spotify_unconfigured",
      },
      503,
    );
  }

  const returnTo = url.searchParams.get("returnTo") === "/download" ? "/download" : "/listen";
  const sid = readCookie(req, SESSION_COOKIE) || generateNonce(24);
  const state = generateNonce(24);
  const expiresAt = Date.now() + 10 * 60_000;

  await env.DB.prepare(
    "INSERT INTO spotify_oauth_states (state, session_id, token_id, linked_email, return_to, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(state, sid, access.token.id, access.email || null, returnTo, expiresAt)
    .run();

  const authUrl = new URL(`${ACCOUNTS_BASE}/authorize`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("client_id", env.SPOTIFY_CLIENT_ID!);
  authUrl.searchParams.set("scope", SPOTIFY_SCOPES);
  authUrl.searchParams.set("redirect_uri", redirectUri(req, env));
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("show_dialog", "true");

  const headers = new Headers();
  headers.set("location", authUrl.toString());
  headers.append("set-cookie", cookieHeader(req, SESSION_COOKIE, sid));
  return new Response(null, { status: 302, headers });
}

export async function handleSpotifyCallback(req: Request, env: Env, url: URL): Promise<Response> {
  const origin = requestOrigin(req);
  const errorParam = url.searchParams.get("error");
  if (errorParam) {
    return Response.redirect(`${origin}/listen?spotify_error=${encodeURIComponent(errorParam)}`, 302);
  }

  const code = url.searchParams.get("code") ?? "";
  const state = url.searchParams.get("state") ?? "";
  if (!code || !state) {
    return Response.redirect(`${origin}/listen?spotify_error=missing_code`, 302);
  }

  const stored = await env.DB.prepare(
    "SELECT state, session_id, token_id, linked_email, return_to, expires_at FROM spotify_oauth_states WHERE state = ? LIMIT 1",
  )
    .bind(state)
    .first<{
      state: string;
      session_id: string;
      token_id: string;
      linked_email: string | null;
      return_to: string;
      expires_at: number;
    }>();

  if (stored) {
    await env.DB.prepare("DELETE FROM spotify_oauth_states WHERE state = ?").bind(state).run();
  }
  // The browser finishing the flow must be the one that started it, or tokens land in someone else's session.
  if (
    !stored ||
    stored.expires_at < Date.now() ||
    !stored.token_id ||
    readCookie(req, SESSION_COOKIE) !== stored.session_id
  ) {
    return Response.redirect(`${origin}/listen?spotify_error=invalid_state`, 302);
  }

  // Re-verify the inviting token is still active in D1 before storing any Spotify credentials.
  const tok = await env.DB.prepare("SELECT * FROM tokens WHERE id = ? LIMIT 1")
    .bind(stored.token_id)
    .first<TokenRow>();
  if (
    !tok ||
    tok.disabled ||
    !tok.spotify_allowed ||
    (tok.expires_at !== null && tok.expires_at <= Date.now())
  ) {
    return Response.redirect(`${origin}/listen?spotify_error=token_revoked`, 302);
  }

  const secret = getMasterSecret(env);
  if (!isSpotifyConfigured(env) || !secret) {
    return Response.redirect(`${origin}/listen?spotify_error=unconfigured`, 302);
  }

  const exchanged = await exchangeToken(
    env,
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri(req, env),
    }),
  );
  if (!exchanged.ok) {
    return Response.redirect(`${origin}/listen?spotify_error=exchange_failed`, 302);
  }
  if (!exchanged.refreshToken) {
    return Response.redirect(`${origin}/listen?spotify_error=missing_refresh_token`, 302);
  }

  const now = Date.now();
  const refreshEnc = await encryptSecret(secret, exchanged.refreshToken);
  const accessEnc = await encryptSecret(secret, exchanged.accessToken);
  const expiresAt = now + exchanged.expiresIn * 1000;

  // Privacy: all toggles default to OFF (0) on fresh connect, and reset when a different access token relinks.
  await env.DB.prepare(
    `INSERT INTO spotify_connections (session_id, token_id, linked_email, spotify_user_id, display_name, refresh_token_enc, access_token_enc, access_expires_at, scopes, sync_enabled, recently_played_enabled, library_enabled, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 'Spotify Connected', ?, ?, ?, ?, 0, 0, 0, ?, ?)
     ON CONFLICT(session_id) DO UPDATE SET
       token_id = excluded.token_id,
       linked_email = excluded.linked_email,
       refresh_token_enc = excluded.refresh_token_enc,
       access_token_enc = excluded.access_token_enc,
       access_expires_at = excluded.access_expires_at,
       scopes = excluded.scopes,
       sync_enabled = CASE WHEN token_id = excluded.token_id THEN sync_enabled ELSE 0 END,
       recently_played_enabled = CASE WHEN token_id = excluded.token_id THEN recently_played_enabled ELSE 0 END,
       library_enabled = CASE WHEN token_id = excluded.token_id THEN library_enabled ELSE 0 END,
       updated_at = excluded.updated_at`,
  )
    .bind(
      stored.session_id,
      tok.id,
      stored.linked_email || tok.allowed_email || null,
      refreshEnc,
      accessEnc,
      expiresAt,
      exchanged.scope || SPOTIFY_SCOPES,
      now,
      now,
    )
    .run();

  const headers = new Headers();
  const target = stored.return_to === "/download" ? "/download" : "/listen";
  headers.set("location", `${origin}${target}?spotify=connected`);
  headers.append("set-cookie", cookieHeader(req, SESSION_COOKIE, stored.session_id));
  return new Response(null, { status: 302, headers });
}

export async function handleSpotifySettings(req: Request, env: Env): Promise<Response> {
  const access = await requireActiveAccessToken(req, env);
  if (!access.ok) return json({ ok: false, error: access.error, code: access.code }, 403);

  const sid = readCookie(req, SESSION_COOKIE);
  if (!sid) return json({ ok: false, error: "Not connected." }, 401);

  let body: { syncEnabled?: unknown; recentlyPlayedEnabled?: unknown; libraryEnabled?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return json({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const row = await env.DB.prepare(
    "SELECT * FROM spotify_connections WHERE session_id = ? AND token_id = ? LIMIT 1",
  )
    .bind(sid, access.token.id)
    .first<SpotifyConnectionRow>();
  if (!row) return json({ ok: false, error: "Not connected." }, 404);

  const syncEnabled = typeof body.syncEnabled === "boolean" ? (body.syncEnabled ? 1 : 0) : row.sync_enabled;
  const recentEnabled =
    typeof body.recentlyPlayedEnabled === "boolean"
      ? body.recentlyPlayedEnabled
        ? 1
        : 0
      : row.recently_played_enabled;
  const libraryEnabled =
    typeof body.libraryEnabled === "boolean"
      ? body.libraryEnabled
        ? 1
        : 0
      : row.library_enabled ?? 0;
  if (body.libraryEnabled === true && !hasLibraryScopes(row)) {
    return json({ ok: false, error: "This Spotify connection does not include library access." }, 400);
  }

  await env.DB.prepare(
    "UPDATE spotify_connections SET sync_enabled = ?, recently_played_enabled = ?, library_enabled = ?, updated_at = ? WHERE session_id = ?",
  )
    .bind(syncEnabled, recentEnabled, libraryEnabled, Date.now(), sid)
    .run();

  return json({
    ok: true,
    syncEnabled: Boolean(syncEnabled),
    recentlyPlayedEnabled: Boolean(recentEnabled),
    libraryEnabled: Boolean(libraryEnabled),
  });
}

interface LastTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  position: number;
  art: string | null;
  url: string | null;
  playedAt: string;
}

// ponytail: per-isolate cache, move to KV/D1 if idle polling still hits Spotify's quota.
// Keyed by the encrypted refresh token, which is unique to each link, so relinking never sees old data.
const lastTrackCache = new Map<string, { expires: number; track: LastTrack | null }>();

/** Most recently played track, or null. Never throws; failures are cached too so a 429 is not hammered. */
async function getLastTrack(row: SpotifyConnectionRow, accessToken: string): Promise<LastTrack | null> {
  const now = Date.now();
  const cached = lastTrackCache.get(row.refresh_token_enc);
  if (cached && cached.expires > now) return cached.track;

  let track: LastTrack | null = null;
  try {
    const res = await fetch(`${API_BASE}/me/player/recently-played?limit=1`, {
      headers: { authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      const data = (await res.json()) as {
        items?: {
          played_at: string;
          track?: {
            id?: string | null;
            name?: string;
            duration_ms?: number;
            artists?: { name: string }[] | null;
            album?: { name?: string; images?: { url: string }[] | null } | null;
            external_urls?: { spotify?: string };
          } | null;
        }[];
      };
      const first = data.items?.[0];
      if (first?.track) {
        track = {
          id: first.track.id ?? "",
          title: first.track.name ?? "",
          artist: (first.track.artists ?? []).map((a) => a.name).join(", "),
          album: first.track.album?.name ?? "",
          duration: (first.track.duration_ms ?? 0) / 1000,
          position: 0,
          art: first.track.album?.images?.[0]?.url ?? null,
          url: first.track.external_urls?.spotify ?? null,
          playedAt: first.played_at,
        };
      }
    }
  } catch (e) {
    console.error("spotify last track lookup failed", e);
  }

  for (const [key, entry] of lastTrackCache) if (entry.expires <= now) lastTrackCache.delete(key);
  lastTrackCache.set(row.refresh_token_enc, { expires: now + LAST_TRACK_TTL_MS, track });
  return track;
}

export async function handleSpotifyNowPlaying(req: Request, env: Env): Promise<Response> {
  const access = await requireActiveAccessToken(req, env);
  if (!access.ok) return json({ ok: false, error: access.error, code: access.code }, 403);

  const sid = readCookie(req, SESSION_COOKIE);
  if (!sid) return json({ ok: false, error: "Not connected." }, 401);

  const row = await env.DB.prepare(
    "SELECT * FROM spotify_connections WHERE session_id = ? AND token_id = ? LIMIT 1",
  )
    .bind(sid, access.token.id)
    .first<SpotifyConnectionRow>();
  if (!row) return json({ ok: false, error: "Not connected." }, 401);
  if (!row.sync_enabled) {
    return json({ ok: true, enabled: false, playing: false, track: null });
  }

  const accessToken = await getValidAccessToken(env, row);
  if (!accessToken) return json({ ok: false, error: "Spotify session expired. Reconnect to continue." }, 401);

  const spRes = await fetch(`${API_BASE}/me/player/currently-playing`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (spRes.status === 204 || spRes.status === 403) {
    // Nothing playing (204) or currently-playing refused (403): offer the last played track, kept apart
    // from `track` so clients never mistake it for live playback. Needs the recently-played opt-in.
    const lastTrack = row.recently_played_enabled ? await getLastTrack(row, accessToken) : null;
    if (spRes.status === 204 || lastTrack) {
      return json({ ok: true, enabled: true, playing: false, track: null, lastTrack, serverAt: Date.now() });
    }
  }
  if (!spRes.ok) {
    return spotifyApiError(spRes);
  }

  const data = (await spRes.json()) as {
    is_playing?: boolean;
    progress_ms?: number;
    item?: {
      id?: string;
      name?: string;
      duration_ms?: number;
      artists?: { name: string }[];
      album?: { name?: string; images?: { url: string; width: number }[] };
      external_urls?: { spotify?: string };
    } | null;
  };

  if (!data.item) {
    return json({ ok: true, enabled: true, playing: false, track: null, serverAt: Date.now() });
  }

  const images = data.item.album?.images ?? [];
  return json({
    ok: true,
    enabled: true,
    playing: Boolean(data.is_playing),
    serverAt: Date.now(),
    track: {
      id: data.item.id ?? "",
      title: data.item.name ?? "",
      artist: (data.item.artists ?? []).map((a) => a.name).join(", "),
      album: data.item.album?.name ?? "",
      duration: (data.item.duration_ms ?? 0) / 1000,
      position: (data.progress_ms ?? 0) / 1000,
      art: images[0]?.url ?? null,
      url: data.item.external_urls?.spotify ?? null,
    },
  });
}

export async function handleSpotifyRecentlyPlayed(req: Request, env: Env): Promise<Response> {
  const access = await requireActiveAccessToken(req, env);
  if (!access.ok) return json({ ok: false, error: access.error, code: access.code }, 403);

  const sid = readCookie(req, SESSION_COOKIE);
  if (!sid) return json({ ok: false, error: "Not connected." }, 401);

  const row = await env.DB.prepare(
    "SELECT * FROM spotify_connections WHERE session_id = ? AND token_id = ? LIMIT 1",
  )
    .bind(sid, access.token.id)
    .first<SpotifyConnectionRow>();
  if (!row) return json({ ok: false, error: "Not connected." }, 401);
  if (!row.recently_played_enabled) {
    return json({ ok: true, enabled: false, items: [] });
  }

  const accessToken = await getValidAccessToken(env, row);
  if (!accessToken) return json({ ok: false, error: "Spotify session expired. Reconnect to continue." }, 401);

  const spRes = await fetch(`${API_BASE}/me/player/recently-played?limit=10`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!spRes.ok) {
    return spotifyApiError(spRes);
  }

  const data = (await spRes.json()) as {
    items?: {
      played_at: string;
      track: {
        id: string;
        name: string;
        duration_ms: number;
        artists: { name: string }[];
        album: { name: string; images: { url: string }[] };
        external_urls?: { spotify?: string };
      };
    }[];
  };

  return json({
    ok: true,
    enabled: true,
    items: (data.items ?? []).map((item) => ({
      playedAt: item.played_at,
      id: item.track.id,
      title: item.track.name,
      artist: item.track.artists.map((a) => a.name).join(", "),
      album: item.track.album.name,
      duration: item.track.duration_ms / 1000,
      art: item.track.album.images[0]?.url ?? null,
      url: item.track.external_urls?.spotify ?? null,
    })),
  });
}

export async function handleSpotifyLikedTracks(req: Request, env: Env): Promise<Response> {
  const access = await requireActiveAccessToken(req, env);
  if (!access.ok) return json({ ok: false, error: access.error, code: access.code }, 403);
  const sid = readCookie(req, SESSION_COOKIE);
  if (!sid) return json({ ok: false, error: "Not connected." }, 401);
  const row = await env.DB.prepare(
    "SELECT * FROM spotify_connections WHERE session_id = ? AND token_id = ? LIMIT 1",
  )
    .bind(sid, access.token.id)
    .first<SpotifyConnectionRow>();
  if (!row) return json({ ok: false, error: "Not connected." }, 401);
  if (!row.library_enabled || !hasLibraryScopes(row)) return json({ ok: true, enabled: false, items: [] });

  const accessToken = await getValidAccessToken(env, row);
  if (!accessToken) return json({ ok: false, error: "Spotify session expired. Reconnect to continue." }, 401);
  const spRes = await fetch(`${API_BASE}/me/tracks?limit=20`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!spRes.ok) return spotifyApiError(spRes);
  const data = (await spRes.json()) as {
    items?: {
      added_at: string;
      track: {
        id: string;
        name: string;
        duration_ms: number;
        artists: { name: string }[];
        album: { name: string; images: { url: string }[] };
        external_urls?: { spotify?: string };
      };
    }[];
  };
  return json({
    ok: true,
    enabled: true,
    items: (data.items ?? []).map((item) => ({
      addedAt: item.added_at,
      id: item.track.id,
      title: item.track.name,
      artist: item.track.artists.map((a) => a.name).join(", "),
      album: item.track.album.name,
      duration: item.track.duration_ms / 1000,
      art: item.track.album.images[0]?.url ?? null,
      url: item.track.external_urls?.spotify ?? null,
    })),
  });
}

export async function handleSpotifyAlbums(req: Request, env: Env): Promise<Response> {
  const access = await requireActiveAccessToken(req, env);
  if (!access.ok) return json({ ok: false, error: access.error, code: access.code }, 403);
  const sid = readCookie(req, SESSION_COOKIE);
  if (!sid) return json({ ok: false, error: "Not connected." }, 401);
  const row = await env.DB.prepare(
    "SELECT * FROM spotify_connections WHERE session_id = ? AND token_id = ? LIMIT 1",
  )
    .bind(sid, access.token.id)
    .first<SpotifyConnectionRow>();
  if (!row) return json({ ok: false, error: "Not connected." }, 401);
  if (!row.library_enabled || !hasLibraryScopes(row)) return json({ ok: true, enabled: false, items: [] });

  const accessToken = await getValidAccessToken(env, row);
  if (!accessToken) return json({ ok: false, error: "Spotify session expired. Reconnect to continue." }, 401);
  const spRes = await fetch(`${API_BASE}/me/albums?limit=20`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!spRes.ok) return spotifyApiError(spRes);
  const data = (await spRes.json()) as {
    items?: {
      added_at: string;
      album: {
        id: string;
        name: string;
        total_tracks: number;
        artists: { name: string }[];
        images: { url: string }[];
        external_urls?: { spotify?: string };
      };
    }[];
  };
  return json({
    ok: true,
    enabled: true,
    items: (data.items ?? []).map((item) => ({
      addedAt: item.added_at,
      id: item.album.id,
      name: item.album.name,
      artist: item.album.artists.map((a) => a.name).join(", "),
      totalTracks: item.album.total_tracks,
      art: item.album.images[0]?.url ?? null,
      url: item.album.external_urls?.spotify ?? null,
    })),
  });
}

export async function handleSpotifyPlaylists(req: Request, env: Env): Promise<Response> {
  const access = await requireActiveAccessToken(req, env);
  if (!access.ok) return json({ ok: false, error: access.error, code: access.code }, 403);
  const sid = readCookie(req, SESSION_COOKIE);
  if (!sid) return json({ ok: false, error: "Not connected." }, 401);
  const row = await env.DB.prepare(
    "SELECT * FROM spotify_connections WHERE session_id = ? AND token_id = ? LIMIT 1",
  )
    .bind(sid, access.token.id)
    .first<SpotifyConnectionRow>();
  if (!row) return json({ ok: false, error: "Not connected." }, 401);
  if (!row.library_enabled || !hasLibraryScopes(row)) return json({ ok: true, enabled: false, items: [] });

  const accessToken = await getValidAccessToken(env, row);
  if (!accessToken) return json({ ok: false, error: "Spotify session expired. Reconnect to continue." }, 401);
  const spRes = await fetch(`${API_BASE}/me/playlists?limit=20`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!spRes.ok) return spotifyApiError(spRes);
  const data = (await spRes.json()) as {
    items?: {
      id: string;
      name: string;
      tracks?: { total?: number };
      images?: { url: string }[];
      external_urls?: { spotify?: string };
    }[];
  };
  return json({
    ok: true,
    enabled: true,
    items: (data.items ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      totalTracks: p.tracks?.total ?? 0,
      art: p.images?.[0]?.url ?? null,
      url: p.external_urls?.spotify ?? null,
    })),
  });
}

export async function handleSpotifyUnlink(req: Request, env: Env): Promise<Response> {
  const sid = readCookie(req, SESSION_COOKIE);
  if (sid) {
    await env.DB.prepare("DELETE FROM spotify_connections WHERE session_id = ?").bind(sid).run();
    await env.DB.prepare("DELETE FROM spotify_oauth_states WHERE session_id = ?").bind(sid).run();
  }
  const headers = new Headers();
  headers.append("set-cookie", cookieHeader(req, SESSION_COOKIE, "", 0));
  return json({ ok: true, connected: false }, 200, headers);
}
