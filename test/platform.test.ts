import { test } from "node:test";
import assert from "node:assert/strict";
import { DOWNLOADS, defaultDownload, detectOs } from "../src/lib/platform.ts";
import { RELEASE_FILES } from "../worker/release.ts";

const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";

test("detects the visitor's OS", () => {
  const cases: [string, number, string][] = [
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0", 0, "windows"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140.0", 10, "windows"], // touch laptop
    [MAC, 0, "macos"],
    [MAC, 5, "mobile"], // iPad
    ["Mozilla/5.0 (X11; Linux x86_64) Chrome/140.0", 0, "linux"],
    ["Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:140.0) Firefox/140.0", 0, "linux"],
    ["Mozilla/5.0 (Linux; Android 16; Pixel 10) Chrome/140.0 Mobile", 5, "mobile"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) Mobile/15E148", 5, "mobile"],
    ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) Chrome/140.0", 0, "unknown"],
    ["", 0, "unknown"],
  ];
  for (const [ua, touch, os] of cases) assert.equal(detectOs(ua, touch), os, ua);
});

test("the site lists exactly the files a release publishes", () => {
  assert.deepEqual(DOWNLOADS.map((d) => d.name).sort(), [...RELEASE_FILES].sort());
  assert.equal(defaultDownload("linux").ext, ".deb");
});
