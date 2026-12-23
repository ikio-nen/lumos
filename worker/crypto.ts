// Pure Web Crypto helpers for token hashing, generation, AES-256-GCM encryption
// (for Spotify refresh tokens in D1), HMAC-SHA256 signed R2 download URLs,
// and email-bound session cookie signing.
// Runs in Cloudflare Workers and Node.js 20+ (`node --test`).

const enc = new TextEncoder();
const dec = new TextDecoder();

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Generate a human-copyable token like `lms_<32 base64url chars>` (192 bits entropy). */
export function generateRawToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return `lms_${toBase64Url(bytes)}`;
}

/** Random URL-safe nonce for OAuth CSRF state or anonymous session cookies. */
export function generateNonce(byteLength = 24): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}

/** First 10 chars stored purely for UI identification in /admin. */
export function tokenPrefix(raw: string): string {
  return raw.trim().slice(0, 10);
}

/** Normalize an email address for case-insensitive matching. */
export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? "").trim().toLowerCase();
}

/** Basic email format check (permissive, avoids rejecting valid domains). */
export function isValidEmail(email: string): boolean {
  const e = normalizeEmail(email);
  return e.length >= 5 && e.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

/** Constant-time email comparison after normalization. */
export function emailsMatch(expected: string, provided: string): boolean {
  const a = normalizeEmail(expected);
  const b = normalizeEmail(provided);
  if (!a || !b) return false;
  return timingSafeEqual(a, b);
}

/** SHA-256 hex digest. Raw tokens are never stored in D1. */
export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(input));
  return toHex(digest);
}

/** Constant-time string comparison (avoids timing leaks on secret/signature checks). */
export function timingSafeEqual(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

/** Derive a 256-bit AES-GCM key from TOKEN_SECRET. */
async function importAesKey(secret: string): Promise<CryptoKey> {
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(`lumos-aes-v1:${secret}`));
  return crypto.subtle.importKey("raw", hash, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

/** Encrypt a sensitive string (e.g. Spotify refresh token) for storage in D1. */
export async function encryptSecret(secret: string, plaintext: string): Promise<string> {
  const key = await importAesKey(secret);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plaintext)),
  );
  const packed = new Uint8Array(iv.length + ciphertext.length);
  packed.set(iv, 0);
  packed.set(ciphertext, iv.length);
  return `v1.${toBase64Url(packed)}`;
}

/** Decrypt a value produced by `encryptSecret`. Throws if tampered or wrong secret. */
export async function decryptSecret(secret: string, packedValue: string): Promise<string> {
  if (!packedValue.startsWith("v1.")) throw new Error("Unsupported ciphertext format");
  const packed = fromBase64Url(packedValue.slice(3));
  if (packed.length < 28) throw new Error("Ciphertext too short");
  const iv = packed.slice(0, 12);
  const ciphertext = packed.slice(12);
  const key = await importAesKey(secret);
  const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  return dec.decode(plaintext);
}

/** Compute HMAC-SHA256 hex signature for a temporary download URL. */
export async function signDownloadPayload(
  secret: string,
  payload: { tokenId: string; r2Key: string; exp: number },
): Promise<string> {
  const key = await importHmacKey(secret);
  const msg = `${payload.tokenId}|${payload.r2Key}|${payload.exp}`;
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return toHex(sig);
}

/** Verify signature and expiration window (in unix seconds). */
export async function verifyDownloadPayload(
  secret: string,
  payload: { tokenId: string; r2Key: string; exp: number; sig: string },
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<{ ok: true } | { ok: false; reason: "expired" | "invalid_signature" }> {
  if (!Number.isFinite(payload.exp) || payload.exp < nowSeconds) {
    return { ok: false, reason: "expired" };
  }
  if (!payload.sig) return { ok: false, reason: "invalid_signature" };
  const expected = await signDownloadPayload(secret, {
    tokenId: payload.tokenId,
    r2Key: payload.r2Key,
    exp: payload.exp,
  });
  if (!timingSafeEqual(expected, payload.sig.toLowerCase())) {
    return { ok: false, reason: "invalid_signature" };
  }
  return { ok: true };
}

export interface AccessSession {
  tokenId: string;
  email: string;
  exp: number;
}

/** Sign an HttpOnly access cookie value proving this browser passed token + email verification. */
export async function signAccessSession(secret: string, session: AccessSession): Promise<string> {
  const body = toBase64Url(enc.encode(JSON.stringify(session)));
  const key = await importHmacKey(secret);
  const sig = toHex(await crypto.subtle.sign("HMAC", key, enc.encode(`access-v1:${body}`)));
  return `${body}.${sig}`;
}

/** Verify and decode an access session cookie. Returns null if invalid or expired. */
export async function verifyAccessSession(
  secret: string,
  cookieValue: string | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<AccessSession | null> {
  if (!cookieValue || !secret) return null;
  const dot = cookieValue.indexOf(".");
  if (dot <= 0) return null;
  const body = cookieValue.slice(0, dot);
  const sig = cookieValue.slice(dot + 1);
  const key = await importHmacKey(secret);
  const expected = toHex(await crypto.subtle.sign("HMAC", key, enc.encode(`access-v1:${body}`)));
  if (!timingSafeEqual(expected, sig.toLowerCase())) return null;
  try {
    const parsed = JSON.parse(dec.decode(fromBase64Url(body))) as AccessSession;
    if (!parsed.tokenId || typeof parsed.exp !== "number" || parsed.exp < nowSeconds) return null;
    return parsed;
  } catch {
    return null;
  }
}
