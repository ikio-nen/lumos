## Lumos 0.3.9

### Fixes & Improvements
- **Seamless zero-bar edge glow**: Fixed `Edges` (spectrum) mode and removed hard `min` opacity clamps on `.rim`, `.bl-edge`, and `.rim-orbit` so **Edge bar opacity: 0%** truly removes the border bar across both the preview and live screen edges. All glow modes now render soft, feathered ambient gradients.
- **Toggleable cover style bar in full screen**: The `Original / Microdots / Codestyle / Headliner / Stitch` bar is now hidden by default and opens cleanly via the new image icon button in the full-screen dock (and auto-hides whenever a popover or drawer opens so it never overlaps controls).
- **Uncropped full-screen album art**: Square and portrait covers now scale cleanly to fit the screen without cropping, while blurred album art and extracted dominant-color gradients fill the surrounding frame seamlessly.
- **Full-screen Lyrics font picker**: Added a direct **Lyrics font** selector inside both **Light and lyrics** and **Lyric styles** in full screen so fonts can be switched immediately without hunting inside collapsed options.
- **Removed extra experimental lyric styles**: Removed `Visual`, `Rose`, `Record`, `Wall`, `Butter`, and `Code` (keeping the classic core styles and migrating any saved selection cleanly back to `Sing`/`Vinyl`/`Scroll`).

### Downloads
- **Windows (10/11, 64-bit)**: `Lumos-Windows-Setup.exe` (signed in-app updates supported)
- **macOS (14.6+, Apple Silicon & Intel universal)**: `Lumos-macOS.dmg`
- **Linux (x64)**: `Lumos-Linux.deb`, `Lumos-Linux.rpm`, `Lumos-Linux.AppImage`, `Lumos-Linux.tar.gz`

*Note: Lumos is free and MIT-licensed. Not affiliated with Lumn, Verci, or Spotify.*
