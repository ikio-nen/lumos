import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import postcss from "postcss"; // comes with Vite

const dir = new URL("../desktop/src/", import.meta.url);

// An unclosed block breaks the build. Closing it in the wrong place builds, but switches off every rule inside.
for (const file of readdirSync(dir).filter((name) => name.endsWith(".css"))) {
  test(`${file} has no rule stuck inside another`, () => {
    const stuck: string[] = [];
    postcss.parse(readFileSync(new URL(file, dir), "utf8"), { from: file }).walkRules((rule) => {
      const parent = rule.parent;
      if (parent?.type === "rule") stuck.push(`line ${rule.source?.start?.line}: ${rule.selector}`);
    });
    assert.deepEqual(stuck, []);
  });
}
