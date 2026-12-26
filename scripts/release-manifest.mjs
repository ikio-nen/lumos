// Writes <dir>/latest.json, which the Worker reads to list downloads. Fails if a file is missing,
// or if installed apps would refuse the Windows installer's signature.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { RELEASE_FILES, WINDOWS_INSTALLER } from "../worker/release.ts";
import { signedVersion } from "./minisign.mjs";

const dir = process.argv[2];
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { version } = JSON.parse(read("desktop/src-tauri/tauri.conf.json"));

const installer = `${dir}/${WINDOWS_INSTALLER}`;
const signedAs = signedVersion(
  read("desktop/src-tauri/update-key.pub"),
  readFileSync(installer),
  readFileSync(`${installer}.sig`, "utf8"),
);
if (signedAs !== version) throw new Error(`The installer is signed as ${signedAs}, not ${version}`);

const files = RELEASE_FILES.map((name) => {
  const bytes = readFileSync(`${dir}/${name}`);
  return { name, size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
});
const manifest = { version, notes: "", files };
writeFileSync(`${dir}/latest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Wrote latest.json for ${version} (${files.length} files).`);
