# lumos.

Minimal dark screen-edge glow and word-by-word synced lyrics — rebuilt into:

1. **Cloudflare Workers + Static Assets + D1 + R2 + KV** (repo root, **free tier**):
   - Minimal dark landing & portal (`/`, `/download`, `/listen`, `/docs`, `/admin`)
   - **Email-bound token gate**: nobody can download the installer or link Spotify until they enter the exact token you issued to their email address (`POST /api/token/verify` checks SHA-256 hash + normalized email in D1, issues HMAC-signed temporary R2 `/api/dl` URL + `HttpOnly` `lumos_access` session cookie)
   - Admin console (`ADMIN_TOKEN` Bearer auth): create email-bound tokens with **Copy email invite**, control `spotifyAllowed`, revoke/delete tokens (immediately purges Spotify connections), view download logs, manage KV release config
   - Optional **Spotify OAuth Authorization Code** flow in Worker (`user-read-currently-playing` & `user-read-recently-played` only, AES-256-GCM encrypted refresh token in D1, privacy toggles default **OFF**, unlink deletes rows immediately, Dev Mode 5-user limit, manual fallback)
   - Local media player (`/listen`): MP3 / M4A / FLAC / WAV / OGG / MP4 + `.lrc`, 100% free & zero upload
2. **Lumos Windows Desktop App (`desktop/`)**:
   - **Tauri 2 + React + TypeScript + Rust**
   - Transparent, fullscreen, always-on-top, click-through overlay (no video)
   - **SMTC** (`GlobalSystemMediaTransportControls`) now-playing detection for Spotify, Chrome/YouTube, Edge, VLC, Apple Music
   - **WASAPI loopback** audio-reactive edge glow pulse (RMS in memory only; zero audio saved)
   - **LRCLIB** word-by-word lyrics (`karaoke`, `big`, `bubbles`, `off`) + local `.lrc` / audio drag-drop
   - System tray icon, hotkeys (`Ctrl+Shift+B` show/hide, `Ctrl+Shift+L` click-through, `Esc` hide), multi-monitor picker, game mode (low GPU), reduce motion, autostart, offline cache
   - **NSIS `.exe` installer**

## Commands

```bash
# Site + Worker API
npm install
npm test
npm run typecheck
npm run build
npx wrangler login
npx wrangler dev          # local Worker + static assets

# Desktop (Tauri 2 Windows)
cd desktop
npm install
npm run tauri:dev
npm run tauri:build       # builds NSIS installer (.exe)

# Bundle the built NSIS installer into dist/_private/releases/ (Option A gated static asset, no R2)
cd ..
npm run build
npm run bundle:installer  # fails if the NSIS .exe is missing so a clean deploy cannot ship without it
```

Direct HTTP requests to `/_private/*` return `404` via `run_worker_first` in `wrangler.toml`; `/api/dl` serves the installer only after email-bound token + HMAC verification with `Cache-Control: private, no-store`.

## Secrets & Environment

Copy `.env.local.example` → `.env.local` (or `.dev.vars.example` → `.dev.vars` for local `wrangler dev`). Never commit secrets. For Cloudflare production, set secrets via `wrangler secret put`:
- `ADMIN_TOKEN`
- `TOKEN_SECRET`
- `DOWNLOAD_SIGNING_SECRET`
- `SPOTIFY_CLIENT_ID`
- `SPOTIFY_CLIENT_SECRET`


live site:-https://lumos-windows.falacylabs.workers.dev/download
