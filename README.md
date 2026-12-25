# lumos.

Ambient screen-edge lighting and word-by-word synced lyrics for desktop and web.

Live site: [https://lumos.745482.xyz](https://lumos.745482.xyz) (direct Worker: [https://lumos-windows.falacylabs.workers.dev](https://lumos-windows.falacylabs.workers.dev))

## Features

1. **Web app & API** (Cloudflare Worker + Static Assets + D1 + KV, free tier):
   - Landing page, `/download`, `/login`, `/listen`, `/docs`, `/admin`
   - **Open-source accounts (`/login`)**: Email + password sign-up/sign-in (PBKDF2-SHA256 salted hashes, HMAC-signed HttpOnly session cookie). No manual invite token required to download.
   - **Downloads (`/download`)**: Detects the visitor's OS and lists Windows, macOS, and Linux packages with sizes and SHA-256 checksums pulled from [GitHub Releases](https://github.com/ikio-nen/lumos/releases) (`latest.json`).
   - **Web player (`/listen`)**: Local audio/MP4 + `.lrc` playback with zero upload, plus optional Spotify OAuth (encrypted refresh token in D1, 2-scope flow with `recently-played` fallback).
   - **Admin console (`/admin`)**: Bearer-authenticated (`ADMIN_TOKEN`) fallback config and management.

2. **Desktop app (`desktop/`)** for Windows, macOS, and Linux (Tauri 2 + React + TypeScript + Rust):
   - Transparent, fullscreen, always-on-top, click-through overlay (plus dedicated **F11** full-screen stage mode).
   - **Real-time 3-band audio reactivity**: In-memory low/mid/high crossover + beat-onset detector (`--bass`, `--mid`, `--treble`, `--beat`). Zero audio is ever recorded, saved, or uploaded.
   - **6 living glow modes**: `Aurora` (flowing waves), `Orbit` (moving conic rim), `Pulse` (beat-reactive dual ring), `Edges` (bass/mid/treble spectrum bars), `Prism` (iridescent counter-rotating sheen), and `Halo` (wide soft backlight), with **Edge reach**, **Motion speed**, **Beat reactivity**, **Corner pools**, and custom 3-color overrides.
   - **10 ambient stage effects**: `None`, `Rain`, `Dust`, `Fireflies`, `Snow`, `Starfield` (shooting stars on strong beats), `Vinyl`, `Film grain`, `Aurora`, and `Scan lines`.
   - **7 lyric styles**: `Sing`, `Thread`, `Poster`, `Monolith`, `Stars` (randomized per line), `Stack` (randomized cutout cards), and `Convo` (spacious DM bubbles), with 5 offline OFL font packs and 9-point screen positioning.
   - **Widescreen responsive Controls UI**: Expands cleanly across wide/horizontal monitors with a 2-column Bento grid and live animated lighting preview.
   - **LRCLIB** word-by-word lyrics, guitar chord diagrams, local `.lrc` / audio drag-drop, offline cache, tray icon, and hotkeys (`F11` stage, `Ctrl+Shift+B` overlay, `Ctrl+Shift+L` click-through, `Ctrl+Shift+Q` quit).

| | Windows | macOS | Linux |
|---|---|---|---|
| Requires | 10 / 11 x64 | 14.6+, Apple Silicon or Intel | x64, WebKitGTK 4.1 |
| Packages | `.exe` (NSIS) | `.dmg` (universal) | `.deb`, `.rpm`, `.AppImage`, `.tar.gz` |
| Now playing | SMTC | [mediaremote-adapter](https://github.com/ungive/mediaremote-adapter) (bundled, BSD-3) | MPRIS |
| System audio | WASAPI loopback | Core Audio process tap | `parec` (PulseAudio / PipeWire) |

**Known limits**

- **macOS:** Ad-hoc signed, not notarized. First launch requires System Settings → Privacy & Security → **Open Anyway**.
- **Linux:** On Wayland, Lumos runs via XWayland; GNOME needs the AppIndicator extension for the tray icon.
- **Spotify OAuth:** Spotify enforces Development Mode allowlists on every app unless Extended Quota Mode is approved. Desktop lyrics, glow, and playback controls work natively on Spotify Free & Premium without Spotify OAuth.

## Commands

```bash
# Site + Worker API
npm install
npm test
npm run typecheck
npm run build
npx wrangler dev          # local Worker + static assets
npm run deploy            # build + wrangler deploy

# Desktop
cd desktop
npm install
npm run tauri:dev
npm run tauri:build       # builds installers for your OS
```

## Releasing

1. Update the version in `desktop/src-tauri/tauri.conf.json`, `desktop/src-tauri/Cargo.toml`, and `desktop/package.json` (verified by `test/version.test.ts`), plus `desktop/RELEASE_NOTES.md`.
2. Push a matching tag (e.g. `v0.3.0`). GitHub Actions builds every OS package and opens a **draft** GitHub Release.
3. Verify the draft builds, sign the Windows installer if using in-app updates, and click **Publish release**.

### Signing Windows updates

1. Once: run `npx tauri signer generate -w ~/.tauri/lumos.key` in `desktop/`. Keep the private key offline and never commit it.
2. Once: copy `~/.tauri/lumos.key.pub` into `desktop/src-tauri/update-key.pub` and commit it.
3. Per release: download `Lumos-Windows-Setup.exe` from the draft, run `npx tauri signer sign -f ~/.tauri/lumos.key Lumos-Windows-Setup.exe`, and upload `Lumos-Windows-Setup.exe.sig` to the same draft.

## Secrets & Environment

Copy `.env.local.example` → `.env.local` (or `.dev.vars.example` → `.dev.vars`). Never commit secrets. Configure production secrets via `wrangler secret put`:
- `ADMIN_TOKEN`
- `TOKEN_SECRET`
- `DOWNLOAD_SIGNING_SECRET`
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`

## Copyright & License

- **Lumos** original code, branding, design, and additions: Copyright (c) 2026 ikio-nen (Lumos).
- Portions of this software are derived from [VedSoni-dev/backlit](https://github.com/VedSoni-dev/backlit), Copyright (c) 2026 backlit contributors, licensed under the **MIT License**. See [LICENSE](./LICENSE).
- Bundled macOS adapter: `ungive/mediaremote-adapter` (BSD-3-Clause).
- Bundled fonts: Google Fonts under the SIL Open Font License 1.1 (`OFL-NOTICE.txt`).
- Not affiliated with Lumn, Verci, or Spotify.

This repository is licensed under the MIT License. Anyone redistributing or modifying it must retain the copyright and permission notices in [LICENSE](./LICENSE).
