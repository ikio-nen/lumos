import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SETTINGS, legacyPrefs, migrateSettings } from "../desktop/src/types.ts";
import { glowFor } from "../desktop/src/lib/colors.ts";

test("carries choices over from older versions", () => {
  const stored: Record<string, string> = { "lumos:rotateGlow": "0", "lumos:lyricColorMode": "prism" };
  assert.deepEqual(legacyPrefs((k) => stored[k] ?? null), { rotateGlow: false, lyricColorMode: "prism" });
  assert.deepEqual(legacyPrefs(() => null), {});
  assert.deepEqual(legacyPrefs(() => "nonsense"), {});
});

test("fills in settings that an older file does not have", () => {
  const { rotateGlow, customRim, lyricColorMode, ...older } = { ...DEFAULT_SETTINGS, opacity: 0.4 };
  const migrated = migrateSettings(older);
  assert.equal(migrated.opacity, 0.4);
  assert.equal(migrated.rotateGlow, true);
  assert.equal(migrated.customRim, false);
  assert.equal(migrated.lyricColorMode, "tint");
});

test("always gives the interface three colours", () => {
  const art = { ...DEFAULT_SETTINGS, palette: "from the art" as const };
  const cases = [
    glowFor(art, null, null), // cover not read yet
    glowFor(art, [], null),
    glowFor(art, ["#ffffff"], null), // plain cover
    glowFor({ ...art, palette: "glacier" }, null, null),
    glowFor({ ...art, customRim: true }, null, null),
  ];
  for (const { glowColors } of cases) {
    assert.equal(glowColors.length, 3);
    assert.ok(glowColors.every((c) => /^#[0-9a-f]{6}$/i.test(c)), String(glowColors));
  }
});
