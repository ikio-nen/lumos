// Simple, secure email + password authentication for Lumos open-source downloads.
// Passwords are hashed with PBKDF2-SHA256 (100k iterations, random 16-byte salt).
// Sessions use an HMAC-SHA256 signed HttpOnly cookie. Zero external dependencies.
import { normalizeEmail, timingSafeEqual } from "./crypto";
import type { Env } from "./types";

const USER_COOKIE = "lumos_user";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERS = 100_000;

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string | null;
  created_at: number;
  last_login_at: number | null;
}

function json(data: unknown, status = 200, extra?: Headers): Response {
  const h = new Headers(extra);
  h.set("content-type", "application/json; charset=utf-8");
  h.set("cache-control", "no-store");
  h.set("x-content-type-options", "nosniff");
  return new Response(JSON.stringify(data), { status, headers: h });
}

function secret(env: Env): string {
  return (env.TOKEN_SECRET || env.DOWNLOAD_SIGNING_SECRET || "").trim();
}

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.length % 2 === 0 ? hex : "";
  const buf = new ArrayBuffer(clean.length / 2);
  const out = new Uint8Array(buf);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERS, hash: "SHA-256" },
    key,
    256,
  );
  return `pbkdf2$${toHex(salt)}$${toHex(bits)}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "pbkdf2") return false;
  const salt = fromHex(parts[1]);
  const expected = parts[2];
  if (salt.length !== 16 || expected.length !== 64) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERS, hash: "SHA-256" },
    key,
    256,
  );
  return timingSafeEqual(toHex(bits), expected);
}

async function hmacHex(keyStr: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(keyStr),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return toHex(sig);
}

function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

function userCookie(req: Request, value: string, maxAgeSec: number): string {
  const fwdProto = (req.headers.get("x-forwarded-proto") ?? "").split(",")[0].trim().toLowerCase();
  const secure = fwdProto ? fwdProto === "https" : new URL(req.url).protocol === "https:";
  const attrs = [
    `${USER_COOKIE}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
}

async function makeSessionToken(env: Env, userId: string): Promise<string> {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `${userId}.${exp}`;
  const sig = await hmacHex(secret(env), `user:${payload}`);
  return `${payload}.${sig}`;
}

export async function currentUser(req: Request, env: Env): Promise<{ id: string; email: string; displayName: string | null } | null> {
  const sec = secret(env);
  const raw = readCookie(req, USER_COOKIE);
  if (!sec || !raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [id, expStr, sig] = parts;
  const exp = Number(expStr);
  if (!id || !Number.isFinite(exp) || Date.now() > exp) return null;
  const expected = await hmacHex(sec, `user:${id}.${expStr}`);
  if (!timingSafeEqual(sig, expected)) return null;
  const row = await env.DB.prepare("SELECT id, email, display_name FROM users WHERE id = ? LIMIT 1")
    .bind(id)
    .first<{ id: string; email: string; display_name: string | null }>();
  return row ? { id: row.id, email: row.email, displayName: row.display_name } : null;
}

async function readJson<T>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export async function handleAuthMe(req: Request, env: Env): Promise<Response> {
  const user = await currentUser(req, env);
  return json({ ok: true, user });
}

export async function handleAuthSignup(req: Request, env: Env): Promise<Response> {
  if (!secret(env)) return json({ ok: false, error: "Server auth secret is not configured." }, 500);
  const body = await readJson<{ email?: unknown; password?: unknown; name?: unknown }>(req);
  const email = normalizeEmail(typeof body?.email === "string" ? body.email : "");
  const password = typeof body?.password === "string" ? body.password : "";
  const displayName = typeof body?.name === "string" ? body.name.trim().slice(0, 60) || null : null;

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, error: "Enter a valid email address." }, 400);
  }
  if (password.length < 8 || password.length > 128) {
    return json({ ok: false, error: "Password must be at least 8 characters." }, 400);
  }

  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").bind(email).first();
  if (existing) {
    return json({ ok: false, error: "An account with this email already exists. Try signing in." }, 409);
  }

  const id = crypto.randomUUID();
  const hash = await hashPassword(password);
  const now = Date.now();
  await env.DB.prepare(
    "INSERT INTO users (id, email, password_hash, display_name, created_at, last_login_at) VALUES (?, ?, ?, ?, ?, ?)",
  )
    .bind(id, email, hash, displayName, now, now)
    .run();

  const token = await makeSessionToken(env, id);
  const h = new Headers();
  h.append("set-cookie", userCookie(req, token, Math.floor(SESSION_TTL_MS / 1000)));
  return json({ ok: true, user: { id, email, displayName } }, 201, h);
}

export async function handleAuthLogin(req: Request, env: Env): Promise<Response> {
  if (!secret(env)) return json({ ok: false, error: "Server auth secret is not configured." }, 500);
  const body = await readJson<{ email?: unknown; password?: unknown }>(req);
  const email = normalizeEmail(typeof body?.email === "string" ? body.email : "");
  const password = typeof body?.password === "string" ? body.password : "";
  if (!email || !password) {
    return json({ ok: false, error: "Enter your email and password." }, 400);
  }

  const row = await env.DB.prepare("SELECT * FROM users WHERE email = ? LIMIT 1")
    .bind(email)
    .first<UserRow>();
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return json({ ok: false, error: "Wrong email or password." }, 401);
  }

  await env.DB.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").bind(Date.now(), row.id).run();
  const token = await makeSessionToken(env, row.id);
  const h = new Headers();
  h.append("set-cookie", userCookie(req, token, Math.floor(SESSION_TTL_MS / 1000)));
  return json({ ok: true, user: { id: row.id, email: row.email, displayName: row.display_name } }, 200, h);
}

export function handleAuthLogout(req: Request): Response {
  const h = new Headers();
  h.append("set-cookie", userCookie(req, "", 0));
  return json({ ok: true }, 200, h);
}
