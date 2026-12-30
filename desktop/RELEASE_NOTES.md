## Lumos 0.3.8

### Highlights
- **Player-first desktop redesign**: Full-bleed album art backdrop, huge centered lyrics, minimal top glass pills, sleek pill-shaped bottom control dock, and a floating glass Settings sheet (`Lyrics`, `Glow`, `Song`, `Settings`) replacing the old sidebar dashboard.
- **Shared-context WebGL2 Liquid Glass system**: Optical SDF rounded-rect bevels, refraction, chromatic aberration, Fresnel highlights, and CSS `backdrop-filter` fallback with `clear`, `frosted`, `dark`, `button`, and `dome` presets, DPR cap 2, and zero idle rAF ticks.
- **Smooth feathered edge gradients everywhere**: Replaced sharp border bars across Backlit, rim, pulse, orbit, onboarding guide previews, and Glow settings cards with seamless atmospheric gradients.
- **6 new expressive lyric styles & word icons**: Added **Visual** (fisheye active pill + inline local SVG icons), **Rose** (swaying dot-matrix rose parting from pointer), **Record** (spinning dotted vinyl), **Wall** (rising song wall), **Butter** (gliding sheen & icons), and **Code** (syntax-tinted monospace with blinking red cursor), all with bespoke `StyleDrawer` thumbnails.
- **Interactive Codestyle & cached cover styles**: Per-track LRU caching for **Original**, **Microdots**, **Codestyle**, **Headliner**, and **Stitch**, draggable two-style comparison split, and live cursor ripple/glyph scrambling on **Codestyle**.
- **Built-in Sample Play, Lock Player & All Lines drawer**: Click **Try sample** on the idle screen to preview `Midnight Glass` instantly (synced bullets `•`, word icons, instrumental breaks `♪`), switch to **Lock** player (large bold clock, circular glass controls, vertical slider), or press **`A`** for the timestamped **All lines** slide-over drawer.
- **Backlit bullet sync & rendering fixes**: Beat/word-timed pulse glow on `•` bullets, pause/resume drift fixes, RTL (`dir="auto"`) handling, long-line wrap clamps, and MIT `VedSoni-dev/backlit` attribution preserved.
- **Bold & minimal web portal polish**: Segmented hairline header, giant `Lumos` wordmark, rounded hero media with `Play preview` overlay, Dark/Light 600ms theme wipe, staggered feature cards, WAI-ARIA OS install tabs, single-open FAQ accordion, and WCAG 2.2 AA contrast fixes.

### Downloads
- **Windows (10/11, 64-bit)**: `Lumos-Windows-Setup.exe` (signed in-app updates supported)
- **macOS (14.6+, Apple Silicon & Intel universal)**: `Lumos-macOS.dmg`
- **Linux (x64)**: `Lumos-Linux.deb`, `Lumos-Linux.rpm`, `Lumos-Linux.AppImage`, `Lumos-Linux.tar.gz`

*Note: Lumos is free and MIT-licensed. Not affiliated with Lumn, Verci, or Spotify.*
