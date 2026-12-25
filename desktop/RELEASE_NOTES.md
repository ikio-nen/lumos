## Lumos 0.3.2 — What's New

### All platforms (Windows, macOS, Linux)
- **10 Backlit lyric styles**: `Thread`, `Sing`, `Poster`, `Flash`, `Neon`, `Vinyl`, `Scroll`, `Cutout`, `Film`, and `Drop` (plus `Monolith`, `Stars`, `Stack`, `Convo`, and `Off`).
- **16 bundled offline fonts + Auto genre picker**: Manrope, Anton, JetBrains Mono, Instrument Serif, Nunito, Bebas Neue, Montserrat, Poppins, Space Grotesk, Righteous, Caveat, Dela Gothic One, Permanent Marker, DM Sans, Sacramento, and Oswald. Auto picks a matching font from the song's genre.
- **Full Controls ↔ Overlay sync**: Font pack, lyric colour mode (`Tinted`, `White`, `Gradient`, `Change per line`, `Rainbow`, `Custom`), alignment (`Left` / `Center`), 9-point grid, and meta chip all sync across every style.
- **Transparent `Film` overlay**: Hides solid letterbox bars and background plate in overlay mode so apps behind the overlay stay completely visible.
- **New X-Y Axis Overlay Position control**: Drag dot on the 2D screen pad or fine-tune X/Y offset sliders (`-45%` to `+45%`) with one-click Reset.
- **Upgraded `Vinyl` turntable**: Pressed LP grooves with dead-wax dividers, beveled platter rim, bass-reactive halo, matte label border, counterweight, headshell with beat-reactive stylus LED, circular track text ring, and `33⅓ RPM` badge.
- **Expanded album art & floating cover card controls**: Blur, brightness, saturation, contrast, edge vignette, plus floating cover card style (`Glass`, `Jacket`, `Disc`, `Vinyl sleeve` with peeking spinning record, `Bare`), position (`Behind`, `Left`, `Right`), size, opacity, and spin toggle.
- **Customizable Edge bar opacity (20% default)**: Keeps the crisp rim calm in full mode while soft glow washes breathe on every beat.
- **Live waveform & BPM meter**: Real-time 32-point in-memory oscilloscope, sub-bass/mid/treble bars, beat flash dot, and estimated BPM in **Glow**.
- **Hover-to-reveal "Exit overlay" pill**: Fades in at top center when moving the mouse (away from window close buttons) and can be toggled off in **Settings → Overlay**.

### Platform notes
- **Windows**: Includes 2nd-order 145 Hz Butterworth biquad kick isolation, adaptive mean+variance beat onset detection at 60 Hz (`16 ms`) WASAPI polling, signed in-app auto-updater (`Lumos-Windows-Setup.exe` + `.sig`), and cursor hover hit-testing over the Exit overlay pill while keeping click-through active everywhere else.
- **macOS (Apple Silicon + Intel universal)**: Native Core Audio process tap (no microphone permission needed), Now Playing integration, `Cmd+Enter` full-screen Stage Mode, and bundled offline fonts (`Lumos-macOS.dmg`).
- **Linux (x64, `.deb` / `.rpm` / `.AppImage`)**: MPRIS2 media tracking, PulseAudio/PipeWire `@DEFAULT_MONITOR@` capture via `parec`, XWayland overlay placement, and bundled offline fonts.
