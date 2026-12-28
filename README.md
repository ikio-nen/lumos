# lumos.

Ambient screen-edge lighting and word-by-word synced lyrics for Windows, macOS, Linux, and the web.

Live site: [https://lumos.745482.xyz](https://lumos.745482.xyz)

## Features

- **Transparent desktop overlay**: Always-on-top, click-through screen-edge glow and synced lyrics that follow Spotify, Chrome, Edge, VLC, and MPRIS players automatically.
- **Live 3-band audio reactivity**: In-memory bass, mid, treble, and beat-onset analysis drives lighting in real time. Zero audio is ever recorded, saved, or uploaded.
- **7 lighting modes**: `Backlit` (3-layer spinning ring), `Aurora`, `Orbit`, `Pulse`, `Edges`, `Prism`, and `Halo`, with a clean primary view plus a collapsible fine-tune drawer and Low memory mode.
- **7 lyric styles & 16 offline fonts**: `Sing`, `Thread`, `Poster`, `Monolith`, `Stars`, `Stack`, and `Convo` with 9-point placement and zero external font CDN calls. With Font on Auto, Lumos sends the song's title and artist to Apple's iTunes search to pick a font that fits its genre.
- **Full-screen stage mode (`F11`)**: Clears the screen for lyrics, frosted glass / mirror / halftone / ASCII album art backdrops, guitar chord diagrams, and 10 ambient effects (`Rain`, `Dust`, `Fireflies`, `Snow`, `Starfield`, `Vinyl`, `Film grain`, `Aurora`, `Scan lines`).
- **First-launch interactive guide**: Walks new users live through Lyrics, Glow, Full screen, and shortcuts (replay anytime via **Quick guide**).
- **Web portal**: One-click downloads (`/download`, no account needed), plus a zero-upload local media player (`/listen`) with optional Spotify sync.

## Supported platforms

| | Windows | macOS | Linux |
|---|---|---|---|
| Requires | 10 / 11 x64 | 14.6+, Apple Silicon or Intel | x64, WebKitGTK 4.1 |
| Packages | `.exe` (NSIS) | `.dmg` (universal) | `.deb`, `.rpm`, `.AppImage`, `.tar.gz` |
| Now playing | SMTC | mediaremote-adapter (BSD-3) | MPRIS |
| System audio | WASAPI loopback | Core Audio process tap | PulseAudio / PipeWire |

**Shortcuts**
- `F11` (macOS `Cmd+Enter`) — Full-screen stage mode
- `Ctrl+Shift+B` — Show or hide overlay
- `Ctrl+Shift+L` — Toggle click-through
- `Ctrl+Shift+Q` — Quit

**Known limits**
- **macOS:** Ad-hoc signed, not notarized. First launch requires System Settings → Privacy & Security → **Open Anyway**.
- **Linux:** On Wayland, Lumos runs via XWayland; GNOME needs the AppIndicator extension for the tray icon. Blank or glitchy windows: start it with `WEBKIT_DISABLE_DMABUF_RENDERER=1`. Slow on NVIDIA: try `WEBKIT_DISABLE_DMABUF_RENDERER=0`.
- **Spotify OAuth:** Spotify enforces Development Mode allowlists unless Extended Quota Mode is approved. Desktop lyrics and lighting work natively without Spotify OAuth.

## Local development

```bash
npm install
npm test
npm run typecheck
npm run build

# Desktop app
cd desktop
npm install
npm run tauri:dev
npm run tauri:build
```

## License

Copyright (c) 2026 ikio-nen (Lumos). Licensed under the MIT License. See [LICENSE](./LICENSE) for full copyright and third-party notices.

Not affiliated with Lumn, Verci, or Spotify.
