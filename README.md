# lumos.

Minimal dark screen-edge glow and word-by-word synced lyrics — rebuilt into:

1. **Cloudflare Worker + Static Assets + D1 + KV** (repo root, **free tier**):
   - Landing page, `/download`, `/listen`, `/docs`, `/admin`
   - `/download` picks the right file for the visitor's OS and lists every other one with its size and SHA-256. Files come from [GitHub Releases](https://github.com/ikio-nen/lumos/releases); no token needed.
   - Admin console (`ADMIN_TOKEN` Bearer auth): email-bound tokens for Spotify linking, download logs, fallback release config in KV
   - Optional **Spotify OAuth Authorization Code** flow (AES-256-GCM encrypted refresh token in D1, privacy toggles default **OFF**, unlink deletes rows immediately, Dev Mode 5-user limit, manual fallback), unlocked by an email-bound token
   - Local media player (`/listen`): MP3 / M4A / FLAC / WAV / OGG / MP4 + `.lrc`, 100% free & zero upload
2. **Desktop app (`desktop/`)** for Windows, macOS and Linux: Tauri 2 + React + TypeScript + Rust
   - Transparent, fullscreen, always-on-top, click-through overlay (no video)
   - Follows your player, with play/pause/next/previous
   - Edge glow that pulses with system audio (loudness in memory only; nothing is recorded)
   - **LRCLIB** word-by-word lyrics + local `.lrc` / audio drag-drop, offline cache
   - Tray icon, hotkeys (`Ctrl+Shift+B` show/hide, `Ctrl+Shift+L` click-through, `Ctrl+Shift+Q` quit), monitor picker, game mode (low GPU), reduce motion, autostart

| | Windows | macOS | Linux |
|---|---|---|---|
| Requires | 10 / 11 x64 | 14.6+, Apple Silicon or Intel | x64, WebKitGTK 4.1 |
| Packages | `.exe` (NSIS) | `.dmg` (universal) | `.deb`, `.rpm`, `.AppImage`, `.tar.gz` |
| Now playing | SMTC | [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) (bundled, BSD-3) | MPRIS |
| System audio | WASAPI loopback | Core Audio process tap | `parec` (PulseAudio / PipeWire) |

**Known limits**

- **macOS:** the app is ad-hoc signed, not notarized, so the first launch needs System Settings → Privacy & Security → **Open Anyway**. The system audio permission may be asked again after an update. Apple has no public API for now playing; a macOS update could break the adapter.
- **Linux:** on Wayland the app runs through XWayland, and hotkeys may only work while an X11 app is focused. GNOME needs the AppIndicator extension for the tray icon.

## Commands

```bash
# Site + Worker API
npm install
npm test
npm run typecheck
npm run build
npx wrangler login
npx wrangler dev          # local Worker + static assets
npm run deploy            # build + wrangler deploy

# Desktop
cd desktop
npm install
npm run tauri:dev
npm run tauri:build       # builds the packages for the OS you are on
```

Desktop build requirements, besides Node and Rust:

- **macOS:** Xcode command line tools. For a universal build, `rustup target add x86_64-apple-darwin` and `npm run tauri:build -- --target universal-apple-darwin`.
- **Debian / Ubuntu:** `sudo apt install build-essential libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev patchelf rpm xdg-utils`

## Releasing

1. Set the version in `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/Cargo.toml` and `desktop/package.json` (a test checks that they match), and update `desktop/RELEASE_NOTES.md`.
2. Push a matching tag, such as `v0.3.0`. GitHub Actions builds every package and creates a **draft** release. Nothing is public yet.
3. Download the draft's files and try them. To allow in-app updates on Windows, add the signature described below.
4. Publish the release. The site picks it up within five minutes. For the first release, run `npm run deploy` only after this step.

macOS and Linux users update from the download page.

### Signing Windows updates

The Windows app installs an in-app update only if it is signed with your key. Until this is set up, in-app updates are refused and users download from the website.

1. Once: run `npx tauri signer generate -w ~/.tauri/lumos.key` in `desktop/`. Keep the private key and its password offline and backed up; never put them in the repo, in GitHub secrets or on Cloudflare.
2. Once: copy the contents of `~/.tauri/lumos.key.pub` into `desktop/src-tauri/update-key.pub` and commit it. Builds made before this cannot update in-app.
3. Every release, before publishing: download `Lumos-Windows-Setup.exe` from the draft, run `npx tauri signer sign -f ~/.tauri/lumos.key Lumos-Windows-Setup.exe`, and upload the resulting `Lumos-Windows-Setup.exe.sig` to the same draft.

Version 0.2.0 has the older updater, which uses `/api/token/verify` and `/api/dl`. Keep both routes until those installs are gone.

## Secrets & Environment

Copy `.env.local.example` → `.env.local` (or `.dev.vars.example` → `.dev.vars` for local `wrangler dev`). Never commit secrets. For Cloudflare production, set secrets via `wrangler secret put`:
- `ADMIN_TOKEN`
- `TOKEN_SECRET`
- `DOWNLOAD_SIGNING_SECRET`
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`


live site:-https://lumos-windows.falacylabs.workers.dev/download
