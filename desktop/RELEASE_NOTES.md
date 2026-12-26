## Lumos 0.3.5

### Highlights
- **Pure obsidian 3-layer backlit glow**: Refined the flagship `Backlit` edge glow to match `VedSoni-dev/backlit`'s clean `#050506` deep-black backdrop and pure saturated conic ring (`bloom`, `soft`, `edge`) — eliminating inner seam boxes, washed-out pastel wedges, and animated-padding CPU overhead.
- **New Lumos logo & icon set**: Fresh original obsidian squircle icon with violet-to-amber edge rim and 4-point light spark across the website favicon, web header, desktop sidebar, Windows `.ico`, and multi-size PNG app icons.
- **All 10 lyric styles on the web `/listen` player**: `Thread`, `Sing`, `Poster`, `Flash`, `Neon`, `Vinyl`, `Scroll`, `Cutout`, `Film`, and `Drop` now run directly on the web stage with keyboard shortcuts (`1`–`9`, `0`), Mix mode, and a 5×2 visual style drawer.
- **Consistent `Flash` effect across laptops & DPIs**: Fixed the `.fl-line` overlap inside the transparent overlay, added dark-color luminance lifting, kept uppercase typography across non-script genre fonts, removed blur flicker on entrance, and added a clean `prefers-reduced-motion` fallback.
- **Reliable WASAPI beat sync on Windows**: Proper `WAVEFORMATEXTENSIBLE` subformat detection (`f32`, `i16`, packed `i24`, 24-in-32, `i32`), `AUDCLNT_BUFFERFLAGS_SILENT` handling, DC blocker before the 145 Hz Butterworth low-pass, device-change recovery, and lower adaptive floor so quiet laptop speakers track beats accurately.
- **Site UI/UX polish**: Compact 6-font hero picker with `+10 fonts` expander (so the live demo stays visible above the fold on 390px mobile), frosted obsidian sticky header, one-click SHA-256 copy on `/download`, and updated desktop sidebar and Spotify wording.
- **Glyph fixes**: Replaced subset-missing `⅓` and `—` characters in `Vinyl` and `Film` mono badges so metadata renders cleanly across all platforms.

### Downloads
- **Windows (10/11, 64-bit)**: `Lumos-Windows-Setup.exe` (signed in-app updates supported)
- **macOS (14.6+, Apple Silicon & Intel universal)**: `Lumos-macOS.dmg`
- **Linux (x64)**: `Lumos-Linux.deb`, `Lumos-Linux.rpm`, `Lumos-Linux.AppImage`, `Lumos-Linux.tar.gz`

*Note: Lumos is free and MIT-licensed. Not affiliated with Lumn, Verci, or Spotify.*
