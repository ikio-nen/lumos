import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { signedVersion } from "../scripts/minisign.mjs";

// The same samples the app's own check is tested with, so both accept the same signatures.
const rust = readFileSync(new URL("../desktop/src-tauri/src/external.rs", import.meta.url), "utf8");
const sample = (name: string) => rust.match(new RegExp(`const ${name}: &str = "([^"]+)"`))![1];
const installer = Buffer.from("lumos test installer");

test("a release needs a signature the installed apps will accept", () => {
  assert.equal(signedVersion(sample("KEY"), installer, sample("SIG")), "0.4.0");
  assert.equal(signedVersion(sample("UNVERSIONED_KEY"), installer, sample("UNVERSIONED_SIG")), null);

  assert.throws(() => signedVersion(sample("KEY"), Buffer.from("tampered"), sample("SIG")), /does not match/);
  assert.throws(() => signedVersion(sample("UNVERSIONED_KEY"), installer, sample("SIG")), /different key/);
  assert.throws(() => signedVersion(sample("KEY"), installer, ""), /expected format/);

  const text = Buffer.from(sample("SIG"), "base64").toString();
  const relabelled = Buffer.from(text.replace("version:0.4.0", "version:9.9.9")).toString("base64");
  assert.throws(() => signedVersion(sample("KEY"), installer, relabelled), /does not match/);
});
