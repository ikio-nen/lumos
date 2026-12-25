import {
  handleAuthLogin,
  handleAuthLogout,
  handleAuthMe,
  handleAuthSignup,
} from "./auth";
import {
  emailsMatch,
  generateRawToken,
  isValidEmail,
  normalizeEmail,
  sha256Hex,
  signAccessSession,
  signDownloadPayload,
  timingSafeEqual,
  tokenPrefix,
  verifyDownloadPayload,
} from "./crypto";
import { latestRelease, openReleaseFile, WINDOWS_INSTALLER, type Release } from "./release";
import {
  ACCESS_COOKIE,
  handleSpotifyAlbums,
  handleSpotifyCallback,
  handleSpotifyConnect,
  handleSpotifyLikedTracks,
  handleSpotifyNowPlaying,
  handleSpotifyPlaylists,
  handleSpotifyRecentlyPlayed,
  handleSpotifySettings,
  handleSpotifyStatus,
  handleSpotifyUnlink,
} from "./spotify";
import {
  DEFAULT_APP_CONFIG,
  type AppConfig,
  type BuildConfig,
  type DownloadRow,
  type Env,
  type TokenRow,
  type TokenTier,
} from "./types";

const CONFIG_KV_KEY = "app:config";
const MAX_JSON_BYTES = 16_384;
const VALID_TIERS: readonly TokenTier[] = ["beta", "supporter", "team", "dev"];

function json(data: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("x-content-type-options", "nosniff");
  return new Response(JSON.stringify(data), { status, headers });
}

function err(message: string, status: number, code?: string): Response {
  return json({ ok: false, error: message, ...(code ? { code } : {}) }, status);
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

function accessCookieHeader(req: Request, value: string, maxAge = 60 * 60 * 24 * 30): string {
  const fwdProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const secure = fwdProto ? fwdProto === "https" : new URL(req.url).protocol === "https:";
  const attrs = [
    `${ACCESS_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

async function readJson<T>(req: Request): Promise<T | null> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > MAX_JSON_BYTES) return null;
  try {
    const text = await req.text();
    if (text.length > MAX_JSON_BYTES) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

async function getAppConfig(env: Env): Promise<AppConfig> {
  try {
    const stored = await env.CONFIG.get<Partial<AppConfig>>(CONFIG_KV_KEY, "json");
    if (!stored) return DEFAULT_APP_CONFIG;
    return { ...DEFAULT_APP_CONFIG, ...stored };
  } catch {
    return DEFAULT_APP_CONFIG;
  }
}

/** The published release wins over the stored config for everything it describes. */
function withRelease(cfg: AppConfig, release: Release | null | undefined): AppConfig {
  const installer = release?.files.find((f) => f.name === WINDOWS_INSTALLER);
  if (!release || !installer) return cfg;
  return {
    ...cfg,
    latestVersion: release.version,
    installerFilename: installer.name,
    installerSha256: installer.sha256,
    installerSizeBytes: installer.size,
    releaseNotes: release.notes,
  };
}

function parseBuildConfig(raw: string | null | undefined): BuildConfig {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as BuildConfig;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function sanitizeBuildConfig(input: unknown): BuildConfig {
  if (!input || typeof input !== "object") return {};
  const src = input as Record<string, unknown>;
  const out: BuildConfig = {};
  if (typeof src.name === "string" && src.name.trim()) out.name = src.name.trim().slice(0, 64);
  if (Array.isArray(src.colors)) {
    const valid = src.colors
      .filter((c): c is string => typeof c === "string" && /^#[0-9a-fA-F]{6}$/.test(c.trim()))
      .slice(0, 5);
    if (valid.length) out.colors = valid;
  }
  if (typeof src.glowSize === "number" && Number.isFinite(src.glowSize)) {
    out.glowSize = Math.max(6, Math.min(48, Math.round(src.glowSize)));
  }
  if (
    src.lyricStyle === "bubbles" ||
    src.lyricStyle === "big" ||
    src.lyricStyle === "karaoke" ||
    src.lyricStyle === "off"
  ) {
    out.lyricStyle = src.lyricStyle;
  }
  if (typeof src.releaseKey === "string" && /^[a-zA-Z0-9._\-\/]+$/.test(src.releaseKey.trim())) {
    out.releaseKey = src.releaseKey.trim().slice(0, 160);
  }
  if (typeof src.notes === "string" && src.notes.trim()) out.notes = src.notes.trim().slice(0, 240);
  return out;
}

function tokenState(row: TokenRow, now = Date.now()): "active" | "disabled" | "expired" | "exhausted" {
  if (row.disabled) return "disabled";
  if (row.expires_at !== null && row.expires_at <= now) return "expired";
  if (row.max_downloads !== null && row.download_count >= row.max_downloads) return "exhausted";
  return "active";
}

function masterSecret(env: Env): string {
  return (env.TOKEN_SECRET || env.DOWNLOAD_SIGNING_SECRET || "").trim();
}

function signingSecret(env: Env): string {
  return (env.DOWNLOAD_SIGNING_SECRET || env.TOKEN_SECRET || "").trim();
}

function checkAdmin(req: Request, env: Env): boolean {
  const secret = (env.ADMIN_TOKEN || env.ADMIN_SECRET || "").trim();
  if (!secret) return false;
  const auth = req.headers.get("authorization") ?? "";
  const match = auth.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  return timingSafeEqual(match[1].trim(), secret);
}

async function ipHash(req: Request): Promise<string | null> {
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for") ?? "";
  if (!ip) return null;
  const hex = await sha256Hex(`lumos-ip:${ip.split(",")[0].trim()}`);
  return hex.slice(0, 16);
}

function ttlSeconds(env: Env): number {
  const parsed = Number(env.SIGNED_URL_TTL_SECONDS ?? "300");
  return Number.isFinite(parsed) && parsed >= 30 && parsed <= 3600 ? Math.round(parsed) : 300;
}

async function logDownload(
  env: Env,
  entry: {
    tokenId: string;
    version: string;
    r2Key: string;
    status: "signed" | "completed" | "denied";
    bytes?: number | null;
    req: Request;
  },
): Promise<void> {
  const id = crypto.randomUUID();
  const country = (entry.req.headers.get("cf-ipcountry") ?? "").slice(0, 8) || null;
  const ua = (entry.req.headers.get("user-agent") ?? "").slice(0, 240) || null;
  await env.DB.prepare(
    `INSERT INTO downloads (id, token_id, version, r2_key, status, ip_hash, country, user_agent, bytes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      entry.tokenId,
      entry.version,
      entry.r2Key,
      entry.status,
      await ipHash(entry.req),
      country,
      ua,
      entry.bytes ?? null,
      Date.now(),
    )
    .run();
}

function serializeToken(row: TokenRow) {
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label,
    tier: row.tier || "beta",
    allowedEmail: row.allowed_email,
    spotifyAllowed: Boolean(row.spotify_allowed),
    prefix: row.token_prefix,
    buildConfig: parseBuildConfig(row.build_config_json),
    maxDownloads: row.max_downloads,
    downloadCount: row.download_count,
    expiresAt: row.expires_at,
    disabled: Boolean(row.disabled),
    status: tokenState(row),
    createdAt: row.created_at,
    revokedAt: row.revoked_at,
    lastUsedAt: row.last_used_at,
  };
}

// ---------- Route handlers ----------

async function handlePublicConfig(env: Env): Promise<Response> {
  const [stored, release] = await Promise.all([getAppConfig(env), latestRelease()]);
  const cfg = withRelease(stored, release);
  return json({
    ok: true,
    latestVersion: cfg.latestVersion,
    installerFilename: cfg.installerFilename,
    installerSha256: cfg.installerSha256,
    installerSizeBytes: cfg.installerSizeBytes,
    releaseNotes: cfg.releaseNotes,
    maintenanceMode: cfg.maintenanceMode,
    // null: GitHub could not be read, so the site keeps its direct links. []: nothing is published.
    downloads: release === undefined ? null : (release?.files ?? []),
    lrclibBase: env.LRCLIB_BASE || "https://lrclib.net",
  });
}

async function handleVerifyToken(req: Request, env: Env): Promise<Response> {
  const dlSecret = signingSecret(env);
  const sessSecret = masterSecret(env);
  if (!dlSecret || !sessSecret) {
    return err("Download signing is not configured on this server.", 500, "missing_secret");
  }
  const body = await readJson<{ token?: unknown; email?: unknown }>(req);
  const rawToken = typeof body?.token === "string" ? body.token.trim() : "";
  const providedEmail = normalizeEmail(typeof body?.email === "string" ? body.email : "");
  if (rawToken.length < 8 || rawToken.length > 256) {
    return err("Enter a valid access token.", 400, "invalid_input");
  }

  const cfg = withRelease(await getAppConfig(env), await latestRelease());
  if (cfg.maintenanceMode) {
    return err("Downloads are temporarily paused for maintenance.", 503, "maintenance");
  }

  const hash = await sha256Hex(rawToken);
  const row = await env.DB.prepare("SELECT * FROM tokens WHERE token_hash = ? LIMIT 1")
    .bind(hash)
    .first<TokenRow>();
  if (!row) {
    return err("Token not found. Check it and try again.", 403, "invalid_token");
  }

  // Enforce email binding when the token was assigned to a specific email address.
  if (row.allowed_email) {
    if (!providedEmail) {
      return err(
        "Enter the email address this token was sent to.",
        403,
        "email_required",
      );
    }
    if (!emailsMatch(row.allowed_email, providedEmail)) {
      await logDownload(env, {
        tokenId: row.id,
        version: cfg.latestVersion,
        r2Key: cfg.installerKey,
        status: "denied",
        req,
      });
      return err("This token is bound to a different email address.", 403, "email_mismatch");
    }
  }

  const buildConfig = parseBuildConfig(row.build_config_json);
  const r2Key = buildConfig.releaseKey || cfg.installerKey;
  const state = tokenState(row);

  if (state !== "active") {
    await logDownload(env, { tokenId: row.id, version: cfg.latestVersion, r2Key, status: "denied", req });
    const msg =
      state === "disabled"
        ? "This token has been revoked."
        : state === "expired"
          ? "This token has expired."
          : "This token has reached its download limit.";
    return err(msg, 403, state);
  }

  const exp = Math.floor(Date.now() / 1000) + ttlSeconds(env);
  const sig = await signDownloadPayload(dlSecret, {
    tokenId: row.id,
    r2Key,
    exp,
  });

  // Set signed HttpOnly session cookie so this browser can unlock Spotify linking too.
  const sessionCookieValue = await signAccessSession(sessSecret, {
    tokenId: row.id,
    email: row.allowed_email || providedEmail,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
  });

  await logDownload(env, { tokenId: row.id, version: cfg.latestVersion, r2Key, status: "signed", req });

  const headers = new Headers();
  headers.append("set-cookie", accessCookieHeader(req, sessionCookieValue));

  const url = `/api/dl?t=${encodeURIComponent(row.id)}&exp=${exp}&sig=${sig}`;
  return json(
    {
      ok: true,
      token: {
        label: row.label,
        tier: row.tier || "beta",
        prefix: row.token_prefix,
        emailBound: Boolean(row.allowed_email),
        linkedEmail: row.allowed_email || providedEmail || null,
        spotifyAllowed: Boolean(row.spotify_allowed),
        downloadCount: row.download_count,
        maxDownloads: row.max_downloads,
        remainingDownloads:
          row.max_downloads === null ? null : Math.max(0, row.max_downloads - row.download_count),
        expiresAt: row.expires_at,
      },
      buildConfig,
      release: {
        version: cfg.latestVersion,
        filename: cfg.installerFilename,
        sha256: cfg.installerSha256,
        signature: cfg.installerSignature,
        sizeBytes: cfg.installerSizeBytes,
        releaseNotes: cfg.releaseNotes,
      },
      downloadUrl: url,
      expiresAt: exp * 1000,
    },
    200,
    headers,
  );
}

async function handleAccessLogout(req: Request): Promise<Response> {
  const headers = new Headers();
  headers.append("set-cookie", accessCookieHeader(req, "", 0));
  return json({ ok: true }, 200, headers);
}

function isAllowedInstallerUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && parsed.hostname === "api.github.com";
  } catch {
    return false;
  }
}

async function fetchGitHubReleaseAsset(urlStr: string, githubToken?: string): Promise<Response> {
  if (!isAllowedInstallerUrl(urlStr)) {
    return err("Installer URL host is not allowed (must be https://api.github.com/...).", 400, "invalid_installer_url");
  }
  const apiHeaders = new Headers({
    accept: "application/octet-stream",
    "user-agent": "lumos-worker",
  });
  if (githubToken?.trim()) {
    apiHeaders.set("authorization", `Bearer ${githubToken.trim()}`);
  }
  const first = await fetch(urlStr, {
    headers: apiHeaders,
    redirect: "manual",
  });
  if (first.status >= 300 && first.status < 400) {
    const loc = first.headers.get("location");
    if (!loc || !loc.startsWith("https://")) {
      return err("Upstream redirect missing HTTPS location.", 502, "installer_upstream_error");
    }
    // Never forward Authorization to the redirected storage host (e.g. S3/GitHub objects).
    return fetch(loc, {
      headers: { "user-agent": "lumos-worker" },
      redirect: "follow",
    });
  }
  return first;
}

async function handleSignedDownload(req: Request, env: Env, url: URL): Promise<Response> {
  const secret = signingSecret(env);
  if (!secret) {
    return err("Download signing is not configured.", 500, "missing_secret");
  }
  const tokenId = url.searchParams.get("t") ?? "";
  const exp = Number(url.searchParams.get("exp") ?? "0");
  const sig = url.searchParams.get("sig") ?? "";
  if (!tokenId || !Number.isFinite(exp) || !sig) {
    return err("Missing download signature.", 400, "bad_request");
  }

  const release = await latestRelease();
  // Describes the configured installer, until the published one turns out to be what we serve.
  let cfg = await getAppConfig(env);
  const row = await env.DB.prepare("SELECT * FROM tokens WHERE id = ? LIMIT 1")
    .bind(tokenId)
    .first<TokenRow>();
  if (!row) return err("Download link is invalid.", 403, "invalid_token");

  const buildConfig = parseBuildConfig(row.build_config_json);
  const r2Key = buildConfig.releaseKey || cfg.installerKey;

  const check = await verifyDownloadPayload(secret, {
    tokenId: row.id,
    r2Key,
    exp,
    sig,
  });
  if (!check.ok) {
    await logDownload(env, { tokenId: row.id, version: cfg.latestVersion, r2Key, status: "denied", req });
    return err(
      check.reason === "expired"
        ? "Download link expired. Re-verify your token for a fresh link."
        : "Invalid download signature.",
      403,
      check.reason,
    );
  }

  const state = tokenState(row);
  if (state !== "active") {
    await logDownload(env, { tokenId: row.id, version: cfg.latestVersion, r2Key, status: "denied", req });
    return err("Token is no longer active.", 403, state);
  }

  const headers = new Headers();
  let streamBody: ReadableStream | null = null;
  let sizeBytes: number | null = null;

  // The published Windows installer, unless this token has its own custom build.
  // Lumos 0.2.0 updates itself through this route, so it must keep working.
  const installer = release?.files.find((f) => f.name === WINDOWS_INSTALLER);
  if (installer && !buildConfig.releaseKey) {
    streamBody = await openReleaseFile(installer.url);
    if (streamBody) {
      sizeBytes = installer.size;
      cfg = withRelease(cfg, release);
    }
  }

  // Without a release, or when GitHub fails: serve the gated Workers Static Asset from /_private/.
  // Direct HTTP requests to /_private/* are blocked with 404 in fetch().
  const cleanKey = r2Key.replace(/^\/+/, "");
  if (!streamBody && !cleanKey.includes("..")) {
    const assetUrl = new URL(`/_private/${cleanKey}`, req.url);
    const assetRes = await env.ASSETS.fetch(new Request(assetUrl.toString()));
    // SPA not_found_handling answers a missing file with index.html (200), so HTML means "not bundled".
    const isSpaFallback = (assetRes.headers.get("content-type") ?? "").startsWith("text/html");
    if (assetRes.ok && assetRes.body && !isSpaFallback) {
      streamBody = assetRes.body;
      const lenHeader = Number(assetRes.headers.get("content-length") ?? "");
      sizeBytes = Number.isFinite(lenHeader) && lenHeader > 0 ? lenHeader : cfg.installerSizeBytes;
    }
  }

  // Optional R2 binding (kept disabled by default).
  if (!streamBody && env.INSTALLERS) {
    const obj = await env.INSTALLERS.get(r2Key);
    if (obj) {
      obj.writeHttpMetadata(headers);
      streamBody = obj.body;
      sizeBytes = obj.size;
    }
  }

  // Hardened fallback: proxy-stream from an allowlisted api.github.com release asset URL
  // stored in KV, using manual redirect so GITHUB_TOKEN never leaves api.github.com.
  if (!streamBody && cfg.installerUrl) {
    const upstream = await fetchGitHubReleaseAsset(cfg.installerUrl, env.GITHUB_TOKEN);
    if (!upstream.ok || !upstream.body) {
      if (upstream.headers.get("content-type")?.includes("application/json")) return upstream;
      return err(
        `Upstream installer download failed (${upstream.status}).`,
        502,
        "installer_upstream_error",
      );
    }
    streamBody = upstream.body;
    const lenHeader = Number(upstream.headers.get("content-length") ?? "");
    sizeBytes = Number.isFinite(lenHeader) && lenHeader > 0 ? lenHeader : cfg.installerSizeBytes;
  }

  if (!streamBody) {
    return err(
      "Installer binary is not configured yet. Set an Installer URL in /admin.",
      404,
      "installer_missing",
    );
  }

  const now = Date.now();
  await env.DB.prepare(
    "UPDATE tokens SET download_count = download_count + 1, last_used_at = ? WHERE id = ?",
  )
    .bind(now, row.id)
    .run();
  await logDownload(env, {
    tokenId: row.id,
    version: cfg.latestVersion,
    r2Key,
    status: "completed",
    bytes: sizeBytes,
    req,
  });

  const safeFilename = cfg.installerFilename.replace(/[^a-zA-Z0-9._-]/g, "_") || "Lumos-Setup.exe";
  headers.set("content-type", "application/octet-stream");
  headers.set("content-disposition", `attachment; filename="${safeFilename}"`);
  if (sizeBytes !== null) headers.set("content-length", String(sizeBytes));
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  if (cfg.installerSha256) headers.set("x-lumos-sha256", cfg.installerSha256);

  return new Response(streamBody, { status: 200, headers });
}

// ---------- Admin API ----------

async function handleAdminCreateToken(req: Request, env: Env): Promise<Response> {
  const body = await readJson<{
    label?: unknown;
    tier?: unknown;
    allowedEmail?: unknown;
    spotifyAllowed?: unknown;
    userName?: unknown;
    userEmail?: unknown;
    maxDownloads?: unknown;
    expiresInDays?: unknown;
    buildConfig?: unknown;
  }>(req);
  if (!body) return err("Invalid JSON body.", 400);

  const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";
  if (!label) return err("A token label is required.", 400);

  const rawEmail = typeof body.allowedEmail === "string" ? body.allowedEmail : typeof body.userEmail === "string" ? body.userEmail : "";
  const allowedEmail = rawEmail.trim() ? normalizeEmail(rawEmail) : null;
  if (allowedEmail && !isValidEmail(allowedEmail)) {
    return err("Enter a valid email address to bind this token to.", 400, "invalid_email");
  }
  const spotifyAllowed = body.spotifyAllowed === false ? 0 : 1;

  const tier: TokenTier =
    typeof body.tier === "string" && (VALID_TIERS as readonly string[]).includes(body.tier)
      ? (body.tier as TokenTier)
      : "beta";

  const now = Date.now();
  let userId: string | null = null;
  if ((typeof body.userName === "string" && body.userName.trim()) || allowedEmail) {
    userId = crypto.randomUUID();
    const uName = (typeof body.userName === "string" && body.userName.trim()) || label;
    await env.DB.prepare("INSERT INTO users (id, name, email, notes, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(userId, uName.slice(0, 80), allowedEmail, null, now)
      .run();
  }

  const maxDownloads =
    typeof body.maxDownloads === "number" && Number.isFinite(body.maxDownloads) && body.maxDownloads > 0
      ? Math.floor(body.maxDownloads)
      : null;
  const expiresAt =
    typeof body.expiresInDays === "number" && Number.isFinite(body.expiresInDays) && body.expiresInDays > 0
      ? now + Math.floor(body.expiresInDays * 86_400_000)
      : null;

  const buildConfig = sanitizeBuildConfig(body.buildConfig);
  const rawToken = generateRawToken();
  const hash = await sha256Hex(rawToken);
  const prefix = tokenPrefix(rawToken);
  const id = crypto.randomUUID();

  await env.DB.prepare(
    `INSERT INTO tokens (id, user_id, label, tier, allowed_email, spotify_allowed, token_prefix, token_hash, build_config_json, max_downloads, download_count, expires_at, disabled, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?)`,
  )
    .bind(
      id,
      userId,
      label,
      tier,
      allowedEmail,
      spotifyAllowed,
      prefix,
      hash,
      JSON.stringify(buildConfig),
      maxDownloads,
      expiresAt,
      now,
    )
    .run();

  const row = await env.DB.prepare("SELECT * FROM tokens WHERE id = ?").bind(id).first<TokenRow>();
  return json(
    {
      ok: true,
      rawToken, // shown ONCE only; only SHA-256 hash is stored in D1
      token: row ? serializeToken(row) : null,
    },
    201,
  );
}

async function handleAdminListTokens(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    "SELECT * FROM tokens ORDER BY created_at DESC LIMIT 500",
  ).all<TokenRow>();
  return json({ ok: true, tokens: (results ?? []).map(serializeToken) });
}

async function handleAdminPatchToken(req: Request, env: Env, id: string): Promise<Response> {
  const body = await readJson<{
    disabled?: unknown;
    label?: unknown;
    tier?: unknown;
    allowedEmail?: unknown;
    spotifyAllowed?: unknown;
    maxDownloads?: unknown;
    buildConfig?: unknown;
  }>(req);
  if (!body) return err("Invalid JSON body.", 400);

  const existing = await env.DB.prepare("SELECT * FROM tokens WHERE id = ? LIMIT 1")
    .bind(id)
    .first<TokenRow>();
  if (!existing) return err("Token not found.", 404);

  const disabled = typeof body.disabled === "boolean" ? (body.disabled ? 1 : 0) : existing.disabled;
  const revokedAt =
    typeof body.disabled === "boolean" ? (body.disabled ? Date.now() : null) : existing.revoked_at;
  const label =
    typeof body.label === "string" && body.label.trim() ? body.label.trim().slice(0, 80) : existing.label;
  const tier: TokenTier =
    typeof body.tier === "string" && (VALID_TIERS as readonly string[]).includes(body.tier)
      ? (body.tier as TokenTier)
      : existing.tier || "beta";
  let allowedEmail = existing.allowed_email;
  if (body.allowedEmail === null || body.allowedEmail === "") {
    allowedEmail = null;
  } else if (typeof body.allowedEmail === "string") {
    if (!isValidEmail(body.allowedEmail)) return err("Invalid email format.", 400);
    allowedEmail = normalizeEmail(body.allowedEmail);
  }
  const spotifyAllowed =
    typeof body.spotifyAllowed === "boolean" ? (body.spotifyAllowed ? 1 : 0) : existing.spotify_allowed;
  const maxDownloads =
    body.maxDownloads === null
      ? null
      : typeof body.maxDownloads === "number" && Number.isFinite(body.maxDownloads) && body.maxDownloads >= 0
        ? Math.floor(body.maxDownloads)
        : existing.max_downloads;
  const buildConfigJson =
    body.buildConfig !== undefined
      ? JSON.stringify(sanitizeBuildConfig(body.buildConfig))
      : existing.build_config_json;

  await env.DB.prepare(
    `UPDATE tokens SET disabled = ?, revoked_at = ?, label = ?, tier = ?, allowed_email = ?, spotify_allowed = ?, max_downloads = ?, build_config_json = ? WHERE id = ?`,
  )
    .bind(disabled, revokedAt, label, tier, allowedEmail, spotifyAllowed, maxDownloads, buildConfigJson, id)
    .run();

  // If token was revoked or Spotify access was removed, immediately purge its Spotify session.
  if (disabled === 1 || spotifyAllowed === 0) {
    await env.DB.prepare("DELETE FROM spotify_connections WHERE token_id = ?").bind(id).run();
    await env.DB.prepare("DELETE FROM spotify_oauth_states WHERE token_id = ?").bind(id).run();
  }

  const updated = await env.DB.prepare("SELECT * FROM tokens WHERE id = ?").bind(id).first<TokenRow>();
  return json({ ok: true, token: updated ? serializeToken(updated) : null });
}

async function handleAdminDeleteToken(env: Env, id: string): Promise<Response> {
  await env.DB.prepare("DELETE FROM spotify_connections WHERE token_id = ?").bind(id).run();
  const res = await env.DB.prepare("DELETE FROM tokens WHERE id = ?").bind(id).run();
  if (!res.meta?.changes) return err("Token not found.", 404);
  return json({ ok: true });
}

async function handleAdminListDownloads(env: Env): Promise<Response> {
  const { results } = await env.DB.prepare(
    `SELECT d.*, t.label AS token_label, t.token_prefix AS token_prefix
     FROM downloads d
     LEFT JOIN tokens t ON t.id = d.token_id
     ORDER BY d.created_at DESC
     LIMIT 200`,
  ).all<DownloadRow>();
  return json({ ok: true, downloads: results ?? [] });
}

async function handleAdminPutConfig(req: Request, env: Env): Promise<Response> {
  const body = await readJson<Partial<AppConfig>>(req);
  if (!body) return err("Invalid JSON body.", 400);
  const current = await getAppConfig(env);
  let nextInstallerUrl = current.installerUrl;
  if (typeof body.installerUrl === "string") {
    const trimmed = body.installerUrl.trim();
    if (trimmed === "") {
      nextInstallerUrl = "";
    } else if (isAllowedInstallerUrl(trimmed)) {
      nextInstallerUrl = trimmed.slice(0, 500);
    } else {
      return err(
        "Installer URL must be empty or an https://api.github.com/repos/.../releases/assets/<id> URL.",
        400,
        "invalid_installer_url",
      );
    }
  }
  const next: AppConfig = {
    latestVersion:
      typeof body.latestVersion === "string" && body.latestVersion.trim()
        ? body.latestVersion.trim().slice(0, 32)
        : current.latestVersion,
    installerKey:
      typeof body.installerKey === "string" && /^[a-zA-Z0-9._\-\/]+$/.test(body.installerKey.trim())
        ? body.installerKey.trim().slice(0, 160)
        : current.installerKey,
    installerUrl: nextInstallerUrl,
    installerFilename:
      typeof body.installerFilename === "string" && body.installerFilename.trim()
        ? body.installerFilename.trim().slice(0, 120)
        : current.installerFilename,
    installerSha256:
      typeof body.installerSha256 === "string"
        ? body.installerSha256.trim().toLowerCase().slice(0, 64)
        : current.installerSha256,
    installerSignature:
      typeof body.installerSignature === "string" && /^[A-Za-z0-9+/=]{0,2000}$/.test(body.installerSignature.trim())
        ? body.installerSignature.trim()
        : current.installerSignature,
    installerSizeBytes:
      body.installerSizeBytes === null
        ? null
        : typeof body.installerSizeBytes === "number" && Number.isFinite(body.installerSizeBytes)
          ? Math.max(0, Math.round(body.installerSizeBytes))
          : current.installerSizeBytes,
    releaseNotes:
      typeof body.releaseNotes === "string"
        ? body.releaseNotes.trim().slice(0, 1000)
        : current.releaseNotes,
    maintenanceMode:
      typeof body.maintenanceMode === "boolean" ? body.maintenanceMode : current.maintenanceMode,
    updatedAt: Date.now(),
  };
  await env.CONFIG.put(CONFIG_KV_KEY, JSON.stringify(next));
  return json({ ok: true, config: next });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    if (path === "/auth/spotify/callback" && req.method === "GET") {
      try {
        return await handleSpotifyCallback(req, env, url);
      } catch (e) {
        console.error("spotify callback error", e);
        return Response.redirect(`${requestOrigin(req)}/listen?spotify_error=server_error`, 302);
      }
    }

    // Block direct access to gated installer assets (served only via /api/dl after token verify).
    if (path.startsWith("/_private/")) {
      return err("Not found.", 404, "not_found");
    }

    if (!path.startsWith("/api/")) {
      return env.ASSETS.fetch(req);
    }

    try {
      if (path === "/api/health" && req.method === "GET") {
        return json({ ok: true, service: "lumos-windows", timestamp: Date.now() });
      }
      if (path === "/api/config" && req.method === "GET") {
        return await handlePublicConfig(env);
      }
      if (path === "/api/auth/me" && req.method === "GET") {
        return await handleAuthMe(req, env);
      }
      if (path === "/api/auth/signup" && req.method === "POST") {
        return await handleAuthSignup(req, env);
      }
      if (path === "/api/auth/login" && req.method === "POST") {
        return await handleAuthLogin(req, env);
      }
      if (path === "/api/auth/logout" && req.method === "POST") {
        return await handleAuthLogout(req);
      }
      if (path === "/api/token/verify" && req.method === "POST") {
        return await handleVerifyToken(req, env);
      }
      if (path === "/api/access/logout" && req.method === "POST") {
        return await handleAccessLogout(req);
      }
      if (path === "/api/dl" && req.method === "GET") {
        return await handleSignedDownload(req, env, url);
      }

      // Spotify OAuth (strictly gated behind email-bound active access token)
      if (path === "/api/spotify/status" && req.method === "GET") {
        return await handleSpotifyStatus(req, env);
      }
      if (path === "/api/spotify/connect" && req.method === "GET") {
        return await handleSpotifyConnect(req, env, url);
      }
      if (path === "/api/spotify/settings" && req.method === "PATCH") {
        return await handleSpotifySettings(req, env);
      }
      if (path === "/api/spotify/now-playing" && req.method === "GET") {
        return await handleSpotifyNowPlaying(req, env);
      }
      if (path === "/api/spotify/recently-played" && req.method === "GET") {
        return await handleSpotifyRecentlyPlayed(req, env);
      }
      if (path === "/api/spotify/liked-tracks" && req.method === "GET") {
        return await handleSpotifyLikedTracks(req, env);
      }
      if (path === "/api/spotify/albums" && req.method === "GET") {
        return await handleSpotifyAlbums(req, env);
      }
      if (path === "/api/spotify/playlists" && req.method === "GET") {
        return await handleSpotifyPlaylists(req, env);
      }
      if (path === "/api/spotify/unlink" && (req.method === "POST" || req.method === "DELETE")) {
        return await handleSpotifyUnlink(req, env);
      }

      if (path.startsWith("/api/admin/")) {
        if (!checkAdmin(req, env)) {
          return err("Unauthorized. Provide a valid ADMIN_TOKEN Bearer header.", 401, "unauthorized");
        }
        if (path === "/api/admin/tokens" && req.method === "GET") {
          return await handleAdminListTokens(env);
        }
        if (path === "/api/admin/tokens" && req.method === "POST") {
          return await handleAdminCreateToken(req, env);
        }
        const tokenMatch = path.match(/^\/api\/admin\/tokens\/([a-zA-Z0-9-]+)$/);
        if (tokenMatch) {
          if (req.method === "PATCH") return await handleAdminPatchToken(req, env, tokenMatch[1]);
          if (req.method === "DELETE") return await handleAdminDeleteToken(env, tokenMatch[1]);
        }
        if (path === "/api/admin/downloads" && req.method === "GET") {
          return await handleAdminListDownloads(env);
        }
        if (path === "/api/admin/config" && req.method === "GET") {
          return json({ ok: true, config: await getAppConfig(env) });
        }
        if (path === "/api/admin/config" && req.method === "PUT") {
          return await handleAdminPutConfig(req, env);
        }
      }

      return err("Not found.", 404, "not_found");
    } catch (e) {
      console.error("worker error", path, e);
      return err("Internal server error.", 500, "internal_error");
    }
  },
};
