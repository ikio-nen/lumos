import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_APP_CONFIG } from "../worker/types.ts";

const read = (path: string) => readFileSync(new URL(`../desktop/${path}`, import.meta.url), "utf8");

// `npm run bump` keeps these in step.
test("every desktop file has the tauri.conf.json version", () => {
  const { latestVersion } = DEFAULT_APP_CONFIG;
  assert.match(latestVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read("package.json")).version, latestVersion);
  const lock = JSON.parse(read("package-lock.json"));
  assert.deepEqual([lock.version, lock.packages[""].version], [latestVersion, latestVersion]);
  assert.equal(read("src-tauri/Cargo.toml").match(/^version = "(.+)"/m)?.[1], latestVersion);
  assert.equal(read("src-tauri/Cargo.lock").match(/name = "lumos-windows"\r?\nversion = "(.+)"/)?.[1], latestVersion);
});
