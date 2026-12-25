// Writes <dir>/latest.json, which the Worker reads to list downloads. Fails if a file is missing.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { RELEASE_FILES } from "../worker/release.ts";

const dir = process.argv[2];
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const files = RELEASE_FILES.map((name) => {
  const bytes = readFileSync(`${dir}/${name}`);
  return { name, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
});
const manifest = {
  version: JSON.parse(read("desktop/src-tauri/tauri.conf.json")).version,
  notes: read("desktop/RELEASE_NOTES.md").trim(),
  files,
};
writeFileSync(`${dir}/latest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(manifest);
