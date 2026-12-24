import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_APP_CONFIG } from "../worker/types.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const srcExe = resolve(root, `desktop/src-tauri/target/release/bundle/nsis/Lumos_${DEFAULT_APP_CONFIG.latestVersion}_x64-setup.exe`);
const destExe = resolve(root, `dist/_private/${DEFAULT_APP_CONFIG.installerKey}`);

if (!existsSync(srcExe)) {
  console.error(
    `[bundle:installer] Missing NSIS installer at:\n  ${srcExe}\n` +
      `Build it first with: cd desktop && npm run tauri:build`,
  );
  process.exit(1);
}

mkdirSync(dirname(destExe), { recursive: true });
copyFileSync(srcExe, destExe);

const bytes = statSync(destExe).size;
const sha256 = createHash("sha256").update(readFileSync(destExe)).digest("hex");
console.log(
  `[bundle:installer] Copied ${srcExe} -> ${destExe}\n` +
    `  Size: ${bytes} bytes (${(bytes / (1024 * 1024)).toFixed(2)} MiB)\n` +
    `  SHA-256: ${sha256}`,
);

const sigPath = `${srcExe}.sig`;
if (existsSync(sigPath)) {
  console.log(`  Update signature (paste into /admin):\n${readFileSync(sigPath, "utf8").trim()}`);
} else {
  console.warn("[bundle:installer] No .sig file: in-app updates will refuse this installer. See README, Signing updates.");
}
