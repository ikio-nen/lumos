// npm run bump [patch|minor|major|x.y.z]   (patch when left out)
// Sets the desktop app's version everywhere and drafts its release notes. Pushing the result to main releases it.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const desktop = fileURLToPath(new URL("../desktop/", import.meta.url));
const run = (cmd, ...args) =>
  execFileSync(cmd, args, { cwd: desktop, encoding: "utf8", shell: process.platform === "win32" && cmd === "npm" });

const old = JSON.parse(readFileSync(`${desktop}package.json`, "utf8")).version;
const [major, minor, patch] = old.split(".").map(Number);
const wanted = process.argv[2] ?? "patch";
const next =
  { major: `${major + 1}.0.0`, minor: `${major}.${minor + 1}.0`, patch: `${major}.${minor}.${patch + 1}` }[wanted] ??
  wanted.replace(/^v/, "");

const fail = (message) => {
  console.error(message);
  process.exit(1);
};
if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(next)) fail(`"${wanted}" won't work. Use patch, minor, major, or three numbers like 0.8.3.`);
if (next.localeCompare(old, "en", { numeric: true }) <= 0) fail(`${next} is not higher than the current version, ${old}.`);

// Work out every edit before writing any, so a surprise leaves the files alone.
const edits = [
  ["src-tauri/tauri.conf.json", /("version": ")[^"]+/],
  ["src-tauri/Cargo.toml", /(^version = ")[^"]+/m],
  ["src-tauri/Cargo.lock", /(name = "lumos-windows"\r?\nversion = ")[^"]+/],
].map(([file, version]) => {
  const text = readFileSync(desktop + file, "utf8");
  if (!version.test(text)) fail(`No version found in desktop/${file}.`);
  return [file, text.replace(version, `$1${next}`)];
});

try {
  run("git", "fetch", "--quiet", "--tags"); // GitHub makes the release tags
} catch {
  console.warn("Could not fetch tags, so check that the notes below only cover new changes.");
}
let range = "HEAD";
try {
  range = `${run("git", "describe", "--tags", "--abbrev=0", "--match", "v*").trim()}..HEAD`;
} catch {
  // No release yet: use the whole history.
}
const changes = run("git", "log", "--format=%s", range)
  .split("\n")
  .map((subject) => subject.match(/^(?:feat|fix)(?:\([^)]*\))?!?: (.+)/)?.[1])
  .filter(Boolean)
  .map((text) => `${text[0].toUpperCase()}${text.slice(1).replace(/\.$/, "")}.`);
const notes = [...new Set(changes)].join("\n") || "Small fixes and improvements.";

run("npm", "version", next, "--no-git-tag-version");
for (const [file, text] of edits) writeFileSync(desktop + file, text);
writeFileSync(`${desktop}RELEASE_NOTES.md`, `${notes}\n`);

console.log(`${old} -> ${next}

desktop/RELEASE_NOTES.md, shown to users (edit it if you like):
${notes}

Commit and push to main to release it.`);
