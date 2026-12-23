import { test } from "node:test";
import assert from "node:assert/strict";
import {
  decryptSecret,
  emailsMatch,
  encryptSecret,
  generateRawToken,
  isValidEmail,
  normalizeEmail,
  sha256Hex,
  signAccessSession,
  signDownloadPayload,
  timingSafeEqual,
  tokenPrefix,
  verifyAccessSession,
  verifyDownloadPayload,
} from "../worker/crypto.ts";

test("generateRawToken returns unique lms_ prefixed tokens", () => {
  const a = generateRawToken();
  const b = generateRawToken();
  assert.ok(a.startsWith("lms_"));
  assert.ok(a.length >= 32);
  assert.notEqual(a, b);
  assert.equal(tokenPrefix(a), a.slice(0, 10));
});

test("email normalization and matching", () => {
  assert.equal(normalizeEmail("  Friend@Example.COM "), "friend@example.com");
  assert.equal(isValidEmail("friend@example.com"), true);
  assert.equal(isValidEmail("not-an-email"), false);
  assert.equal(emailsMatch("Friend@Example.com", "friend@example.com "), true);
  assert.equal(emailsMatch("friend@example.com", "other@example.com"), false);
});

test("sha256Hex matches known digest length and determinism", async () => {
  const h1 = await sha256Hex("lms_test");
  const h2 = await sha256Hex("lms_test");
  const h3 = await sha256Hex("lms_other");
  assert.equal(h1.length, 64);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test("timingSafeEqual compares strings accurately", () => {
  assert.equal(timingSafeEqual("abc123", "abc123"), true);
  assert.equal(timingSafeEqual("abc123", "abc124"), false);
  assert.equal(timingSafeEqual("abc", "abcd"), false);
});

test("signed download payload verifies and rejects tampering or expiry", async () => {
  const secret = "test-signing-secret";
  const payload = { tokenId: "tok-1", r2Key: "releases/app.exe", exp: 2000 };
  const sig = await signDownloadPayload(secret, payload);

  const ok = await verifyDownloadPayload(secret, { ...payload, sig }, 1500);
  assert.deepEqual(ok, { ok: true });

  const expired = await verifyDownloadPayload(secret, { ...payload, sig }, 2500);
  assert.deepEqual(expired, { ok: false, reason: "expired" });

  const wrongKey = await verifyDownloadPayload(
    secret,
    { ...payload, r2Key: "releases/other.exe", sig },
    1500,
  );
  assert.deepEqual(wrongKey, { ok: false, reason: "invalid_signature" });

  const wrongSecret = await verifyDownloadPayload("other-secret", { ...payload, sig }, 1500);
  assert.deepEqual(wrongSecret, { ok: false, reason: "invalid_signature" });
});

test("AES-256-GCM encryptSecret/decryptSecret round-trips and rejects tampering", async () => {
  const master = "super-secret-master-key";
  const refresh = "AQD_example_spotify_refresh_token_123";
  const c1 = await encryptSecret(master, refresh);
  const c2 = await encryptSecret(master, refresh);
  assert.ok(c1.startsWith("v1."));
  assert.notEqual(c1, c2, "random IV produces unique ciphertexts");
  assert.equal(await decryptSecret(master, c1), refresh);
  await assert.rejects(() => decryptSecret("wrong-master", c1));
  await assert.rejects(() => decryptSecret(master, c1.slice(0, -2) + "AA"));
});

test("signed access session cookie verifies, expires, and rejects tampering", async () => {
  const secret = "session-secret";
  const cookie = await signAccessSession(secret, {
    tokenId: "tok-abc",
    email: "friend@example.com",
    exp: 5000,
  });
  const ok = await verifyAccessSession(secret, cookie, 4000);
  assert.deepEqual(ok, { tokenId: "tok-abc", email: "friend@example.com", exp: 5000 });
  assert.equal(await verifyAccessSession(secret, cookie, 6000), null);
  assert.equal(await verifyAccessSession("wrong-secret", cookie, 4000), null);
  assert.equal(await verifyAccessSession(secret, cookie + "x", 4000), null);
});
