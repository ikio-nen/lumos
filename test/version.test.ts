import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_APP_CONFIG } from "../worker/types.ts";

const read = (path: string) => readFileSync(new URL(`../desktop/${path}`, import.meta.url), "utf8");

test("desktop package.json and Cargo.toml match the tauri.conf.json version", () => {
  assert.equal(JSON.parse(read("package.json")).version, DEFAULT_APP_CONFIG.latestVersion);
  assert.equal(read("src-tauri/Cargo.toml").match(/^version = "(.+)"/m)?.[1], DEFAULT_APP_CONFIG.latestVersion);
});
