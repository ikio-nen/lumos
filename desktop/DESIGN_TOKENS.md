# Lumos Redesign — Audit, Migration Map & Design Tokens (Phase 1)

> **Originality rule:** All code, shaders, copy, icons, textures, and layouts created for this redesign are 100% original Lumos work. Reference photos in the redesign pack were inspected strictly for spatial hierarchy, interaction patterns, and optical principles — **never** copy external assets, code, logos, or copy (Lumn, Verci, liquid-glass.ybouane.com, etc.).

---

## 1. Current Audit Findings (`f:\lumos_dev\lumos`)

### Desktop App (`desktop/src/`)
| File | Current State | Key Gap vs. Redesign Target |
| --- | --- | --- |
| `views/Controls.tsx` (453 lines) | Permanent `196px` left sidebar dashboard (`Lyrics`, `Glow`, `Full screen`, `Song`, `Settings`) + scrolling bento panels + bottom footer player bar + top `Preview` strip. `Show overlay`, `Quick guide`, and `Update to 0.3.7` live in the sidebar. | Not player-first. Replace main view with fullscreen album-art stage, edge glow, huge centered lyrics, floating bottom glass dock, top glass pills, and a floating glass Settings sheet/popover. |
| `views/Stage.tsx` (519 lines) | Fullscreen dark-room stage with `Glow`, `Lyrics`, `ArtCanvasBackdrop`, `StageEffects`, `ChordsStrip`, `StyleDrawer`, `LightPopover`, and `stage-dock` (attaches `createGlassSurface` on dock only). | Merge player-first aesthetic with Controls main view, add style comparison drag between two cover styles, add Lock player mode (full cover + circular glass controls + vertical pill slider + large clock). |
| `views/Overlay.tsx` (244 lines) | Transparent floating click-through overlay with `Glow`, `Lyrics`, exit pill, `Ctrl+Shift+B/L/Q` shortcuts, SMTC/local/manual lyrics sync. | Keep intact and functional; only ensure shared CSS tokens and color variables remain compatible. |
| `lib/liquidGlass.ts` (382 lines) | Defines presets (`clear`, `frosted`, `dark`, `button`, `dome`), SDF rounded-rect shader, CSS `backdrop-filter` fallback. **Bug/gap:** Comment asks "Shared context?", but lines 270–275 create a **new `WebGL2RenderingContext` per surface** (risks Chromium's WebGL context cap leak). Also lacks real UV refraction/blur taps/RGB dispersion sampling, drag-floating handler, and adaptive quality throttling. | Upgrade to a **true shared WebGL2 context** (single context rendering into surfaces or shared offscreen target blitted to 2D display canvases), complete optical shader params, drag floating, button press bevel flattening, DPR cap 2, idle zero rAF. |
| `components/ArtCanvasBackdrop.tsx` (221 lines) | Supports `halftone`, `ascii`, `headliner`, `stitch` directly on mounted `<canvas>` using 2D sampling. **Gap:** Recomputes the full pixel grid on every mount/resize/style switch with no **per-track offscreen cache**, and names differ from picker pills (`Dots`/`Text` vs `Microdots`/`Codestyle`). | Add per-track offscreen `<canvas>` caching keyed by `(src, mode, w, h, dpr, accentA, accentB, title, artist)` + map display labels cleanly (`Original`/`Glass`, `Microdots`, `Codestyle`, `Headliner`, `Stitch`). |
| `components/StyleDrawer.tsx` (236 lines) | Horizontal lyric style strip + Mix switch + Backdrop + Size + Align. **Minor dead code:** `BACKLIT_IDS` intercepts `thread`, `sing`, `poster`, `flash`, `neon`, `vinyl` before the `switch` statement, leaving those `case` branches unreachable. | Clean up unreachable `switch` branches when touching; upgrade drawer surface to liquid glass. |
| `components/LightPopover.tsx` (151 lines) | Compact dark-room popover with cover style pills, glow size, brightness, cover art opacity, style shortcut, align, hide controls, `<details>` overflow. | Evolve into / align with the floating glass Settings sheet (`Lyrics`, `Glow`, `Song`, `Settings` tabs). |
| `components/SettingsPanel.tsx` (151 lines) | Long vertical list: Overlay, Computer, Shortcuts anywhere, Updates, Quit. | Restructure as sleek floating glass cards inside the `Settings` tab (display picker card, toggles card, shortcuts card, Updates card, Quit button) + add theme toggle & Lock player toggle. |
| `components/WelcomeTour.tsx` (165 lines) | 5-step modal with step 2 containing a 2×2 `tour-moves-grid` (`Default`, `Music Sync`, `Idle`, `None`). | Upgrade to grain-gradient backdrop, glowing rectangular border previews, crisp white selected outline, progress dashes (replacing dots), and `Continue` / `Back` pills. |
| `components/Look.tsx` (301 lines) | Shared option controls (`StyleChoice`, `FontChoice`, `SizeSlider`, `LyricColorChoice`, `GlowModeChoice`, `PaletteChoice`, `GlowPresetChoice`, `MixModeSwitch`, `LyricAlignChoice`, `BackdropModeChoice`, `BackdropGroups`). | Restyle into crisp monochrome glass glow cards (gradient 1/2, animation selector, thickness/glow sliders, primary 60% / secondary 40% album-override color wheels + brightness) and crisp Lyrics font/style cards. |
| `components/SongPanel.tsx` (207 lines) | Status banner, details disclosure, timing shift (`Later`/`Earlier`), lyric search, guitar chords editor, local file dropzone, Spotify account link. | Preserve every control inside the `Song` tab of the floating glass Settings sheet. |
| `controls.css` (2,350 lines) | Dark-only theme (`#0f0f12`), hardcoded purple-tinted selection/accent in several places, basic `.lg-surface` and `.tour-moves-grid`. | Move chrome to true monochrome dark/light tokens (`[data-theme="dark"|"light"]`), `24px` card/sheet radius, grain texture token, theme wipe sweep (`600ms`), and let album cover color carry accent energy. |

### Web App (`src/`)
| File | Current State | Alignment Gap |
| --- | --- | --- |
| `src/App.tsx` (176 lines) | Segmented pill header (`.nav-segmented`), light/dark theme wipe (`600ms`, `localStorage("lumos:theme")`), ambient edge glow. | Add hairline-bordered fixed segmented header cells + hover inversion sweep on primary Download cell. Ensure accessible focus rings and contrast in both modes. |
| `src/pages/LandingPage.tsx` (972 lines) | Hero split with interactive DOM/CSS demo (mood/font/style chips), draggable comparison slider (`role="slider"`), full-bleed preset showcase, 3 lyric style tiles, app screenshots, staggered 3-card grid (middle `+40px`), OS install tabs (`role="tablist"`), single-open FAQ accordion. | Align with Phase 6 spec: giant hero wordmark, crisp pill badge, Download / Try web player pills, rounded `24px` hero media container with centered play pill swapping to inline animated demo/controls on click, repeated Download CTA above FAQ, full keyboard nav on tabs/slider/accordion, scroll reveal fade + rise `24px` stagger `75ms` once (off under reduced motion), zero horizontal overflow at `390px` and `1440px`. |
| `src/styles.css` (3,783 lines) | Complete dark tokens + `[data-theme="light"]` alabaster tokens at lines 3628–3678. Uses `--bg: #080809`, `--ink: #f4f2ee`, `--accent-1..3` 800ms transitions. | Align radius (`--radius-card: 24px`), grain texture overlay token, typography scale, and monochrome chrome tokens with desktop below. |

### Current App Screenshot Observations (`current-app/*.jpg`)
- All 10 captures show the **old sidebar dashboard** taking `196px` permanently on the left, squeezing controls and leaving empty space below the preview box when nothing is playing.
- In `Lyrics` and `Glow` captures, the mini `Preview` strip feels boxed inside a long scrollable form rather than immersing the user in album art & lyrics.
- In `Glow` capture, `Edge bar opacity` is at `100%` and `Brightness` at `100%`, producing a heavy purple frame instead of the calm soft exponential wash.
- In `Settings` capture (`60876f43...jpg`), the sidebar button, update heading, and Rust verification message **visibly contradict each other** (detailed below).

---

## 2. Version & Update Text Contradiction — Root Cause & Fix Spec

### Observed Contradiction
In `current-app/60876f43...jpg`:
- Sidebar button: **`Update to 0.3.7`**
- Settings → Updates row: **`Version 0.3.7 is ready. You have 0.3.6.`**
- Hint directly underneath: **`This update is not newer than your version, so it was not installed`**

### Exact Root Cause
1. **Repo HEAD version parity is currently clean (`0.3.7`):**
   - `desktop/src-tauri/tauri.conf.json`: `"version": "0.3.7"`
   - `desktop/package.json`: `"version": "0.3.7"`
   - `desktop/package-lock.json`: `"version": "0.3.7"`
   - `desktop/src-tauri/Cargo.toml`: `version = "0.3.7"`
   - `desktop/src-tauri/Cargo.lock`: `lumos-windows` = `"0.3.7"`
   - Enforced by `test/version.test.ts` and `scripts/bump-version.mjs`.
2. **Mismatch between JS UI check and Rust signature check:**
   - `desktop/src/lib/useUpdates.ts` compares the remote JSON field `data.latestVersion` from `${origin}/api/config` against bundled `VERSION = tauriConf.version` using `localeCompare(..., { numeric: true })` (line 10).
   - `desktop/src-tauri/src/lib.rs:255` calls `external::verify_update(&bytes, &signature, env!("CARGO_PKG_VERSION"))?`.
   - `desktop/src-tauri/src/external.rs:44-49` reads the **cryptographically signed `version:` field** inside the minisign trusted comment and rejects any installer where `signed <= current` with: `"This update is not newer than your version, so it was not installed"`.
   - When the running binary was `0.3.6` (or `0.3.7`) while the remote `/api/config` claimed `0.3.7` **before** a newer-signed installer was actually published (or with a stale/matching signed version), `useUpdates.ts` kept displaying **`Version 0.3.7 is ready. You have 0.3.6.`** right above Rust's rejection message!
3. **Never weaken `external.rs`!** The Rust signature and version-monotonicity guard is doing the right thing for security.

### Fix Spec (Implement in Phase 2 — `desktop-shell`)
1. **Strict semver helper** in `desktop/src/lib/useUpdates.ts`: replace `localeCompare` with `parseSemver(v: string): [number, number, number] | null` matching Rust `external.rs::version_parts`, returning `false` for malformed strings.
2. **Always display explicit version facts** in the Updates card (moved inside Settings sheet):
   - Show two unambiguous lines or badges: `Current: v${VERSION}` and `Latest: v${updates.latest}` (no vague/contradictory single sentence).
   - Move the `Update` trigger out of any permanent sidebar into the Settings sheet (with a subtle dot/badge on the top `Settings` glass pill only when `updates.available && !updates.blocked`).
3. **Reconcile rejected updates cleanly:**
   - If `download_and_run_update()` rejects with `"not newer than your version"`, set a `blockedAsCurrent: true` flag (cleared on next manual `check()`).
   - While `blockedAsCurrent` is true, **hide** the primary `"Download and install"` CTA and `"Version X is ready"` copy; instead show:
     - Status: `You're on the latest signed build (v${VERSION}).`
     - Detail: `The server listed v${updates.latest}, but its signed package is not newer than v${VERSION}.`
     - Action: `Check again` + secondary `Open download page`.
4. **Keep `VERSION` single-sourced** from `tauriConf.version` (already verified against `Cargo.toml` by `test/version.test.ts`).

---

## 3. Screen-by-Screen Migration Map

| Current Screen | Destination in Redesign | Layout / Presentation |
| --- | --- | --- |
| **Main Window (`Controls.tsx` w/ permanent sidebar)** | **Player-First Main Screen** | Fullscreen album-art backdrop (blurred/darkened + active cover style canvas), subtle album-color edge glow, huge centered live lyrics (or calm `Nothing playing` idle empty state with Lumos emblem & player hint), top floating glass pills (`Exit` / `Style` / `Settings` + theme toggle / Lock button), bottom floating liquid-glass control dock (cover thumb, track/artist, prev/play/next, progress/time, sync `−/+`, style pill, lock/fullscreen, settings). |
| **Lyrics Section (sidebar tab)** | **Settings Sheet → `Lyrics` tab** + quick pill access | Compact floating glass popover/sheet (`radius: 24px`). Contains crisp Lyrics style cards (14 styles + `Off`, pin toggle, `Mix mode`), crisp Font cards (17 packs including `Auto`), Size slider, Alignment, Color mode + custom pickers, and Position 3×3 grid + XY fine offset pad. |
| **Glow Section (sidebar tab)** | **Settings Sheet → `Glow` tab** + compact cards | Floating glass cards: Gradient `1 Color` / `2 Colors` selector, Animation (`Default` / `Music Sync` / `Idle` / `None` + mode selector `Backlit`, `Aurora`, `Orbit`, `Pulse`, `Edges`, `Prism`, `Halo`), Thickness & Glow/Brightness sliders, Edge bar opacity, **Override album color** toggle with **Primary 60%** / **Secondary 40%** color controls + brightness sliders, Preset chips, Waveform meter, and collapsible fine-tune controls (`Edge reach`, `Motion speed`, `Beat reactivity`, `Corner light pools`, `Ambient idle`, `Low memory mode`). |
| **Full screen Section (sidebar tab)** | **Expanded Player & Lock Player** + **Settings Sheet → `Settings` / `Glow` sub-cards** | Pressing Full screen (`F11` / dock button) expands the player cleanly; cover style pill bar (`Original`/`Glass`, `Microdots`, `Codestyle`, `Headliner`, `Stitch`) sits inside the player bar with **comparison drag** between two styles. Stage backdrop options (`Auto` / `Dark` / `Cover Haze`), floating cover card options, and visual effects (`Rain`, `Dust`, `Fireflies`, `Snow`, `Starfield`, `Vinyl`, `Film grain`, `Aurora`, `Scan lines`) live cleanly inside Settings without a separate cluttered sidebar page. Shortcuts list stays accessible via `?` popover and Settings shortcuts card. |
| **Song Section (sidebar tab)** | **Settings Sheet → `Song` tab** | Song detection status pill + expandable diagnostics, Lyric timing (`Later`/`Earlier` + reset toggle), LRCLIB search form, Guitar chords toggle + sheet editor, Local audio/.lrc/.cho drag-and-drop loader, Optional Spotify account connect + privacy disclosure. |
| **Settings Section (sidebar tab)** | **Settings Sheet → `Settings` tab** | Floating glass cards: Display picker card, **Show overlay** toggle (moved from sidebar), Click-through (`Ctrl+Shift+L`), Always on top, Show exit button on cursor, Start with Windows/OS, Keep screen awake while playing, Lock player toggle, Low graphics power, Reduce motion, Theme wipe toggle (Dark/Light), Saved lyrics cache clear, Global shortcuts card (`Ctrl+Shift+B/L/Q`), **Quick guide** button (moved from sidebar), **Update** card (moved from sidebar, contradiction fixed), Website link, Quit Lumos button. |
| **Onboarding (`WelcomeTour.tsx`)** | **Upgraded Light-Moves Onboarding Overlay** | Fullscreen grain-gradient backdrop, progress **dashes** (active dash elongated white), `Skip` pill top-right, left editorial copy + `Continue` / `Back` glass pills, right **2×2 preview cards** (`Default`, `Music Sync`, `Idle`, `None`) with animated glowing rectangular border and crisp white outline when selected. |
| **New: Lock Player View** | **Dedicated Lock Player Mode** (toggle from player/Settings) | Album artwork fills entire viewport, huge crisp time/date headline, circular frosted/clear liquid-glass playback controls, vertical pill slider (volume/glow/brightness control), reachable minimal corner controls + unlock/exit pill. |

---

## 4. Keep / Move / Delete Component & Feature List

### Preserve 100% of Existing Functions
Every existing capability is explicitly retained:
- Lyrics styles (all 14 + `Off`: `thread`, `sing`, `poster`, `flash`, `neon`, `vinyl`, `scroll`, `cutout`, `film`, `drop`, `monolith`, `constellation`, `stack`, `convo`), pin-first, Mix mode
- All 17 font packs (`auto`, `calm`, `poster`, `mono`, `serif`, `round`, `bebas`, `montserrat`, `poppins`, `grotesk`, `righteous`, `caveat`, `dela`, `marker`, `dmsans`, `sacramento`, `oswald`)
- Lyric size, alignment, color modes (`tint`, `white`, `gradient`, `cycle`, `prism`, `custom`), 3×3 position grid + XY offset pad, timing shift (`−/+ 0.5s`, reset per song)
- All 7 glow modes (`backlit`, `aurora`, `classic`, `pulse`, `spectrum`, `prism`, `cinema`), presets (`thin`, `medium`, `thick`), palettes (`from the art`, `velvet`, `afterglow`, `glacier`, `emerald`, `silver`, `custom`), brightness, edge bar opacity, thickness, rotate, spread, speed, beat reactivity, corner glow, ambient idle
- Fullscreen effects (`none`, `rain`, `dust`, `fireflies`, `snow`, `stars`, `vinyl`, `grain`, `aurora`, `scanlines`), floating cover card (`rounded`, `square`, `circle`, `sleeve`, `frameless`, position, size, opacity, spin), cover backdrops (`glass`/`Original`, `mirror`, `halftone`/`Microdots`, `ascii`/`Codestyle`, `headliner`, `stitch`, `off`)
- Song detection (Windows SMTC, macOS, Linux MPRIS), LRCLIB search/diagnostics, guitar chords (`ChordsPanel`), local audio/`.lrc`/`.cho` dropzone, optional Spotify portal link
- Global shortcuts: `Ctrl+Shift+B` (show/hide overlay), `Ctrl+Shift+L` (click-through), `Ctrl+Shift+Q` (quit), plus fullscreen keys (`F11`, `Space`, arrows, `[`/`]`, `S`, `L`, `M`, `1–0`, `F`, `V`, `B`, `X`, `G`, `C`, `?`, `Esc`)
- Overlay click-through, always on top, exit pill on cursor move, display picker, start with OS, keep awake, low graphics power, reduce motion, saved lyrics cache clear, signed updates

### Component Disposition
| Component / File | Action | Notes |
| --- | --- | --- |
| `views/Controls.tsx` permanent `<aside className="side">` & static footer | **DELETE** layout | Replace with player-first stage + floating glass top pills + floating bottom dock + floating glass Settings sheet. |
| `views/Controls.tsx` `Preview` strip in main view | **MOVE / RETIRE** | Redundant once the main screen itself *is* the live album-art stage; keep `Preview.tsx` only if used as a tiny card swatch inside Settings → `Lyrics`/`Glow`, otherwise remove from main screen. |
| `views/Stage.tsx` | **KEEP & UPGRADE** | Share cover-style canvas + comparison drag + Lock player view cleanly between expanded player and fullscreen stage. |
| `views/Overlay.tsx` | **KEEP** | Zero breaking changes to transparent overlay behavior or IPC listeners. |
| `lib/liquidGlass.ts` | **KEEP & UPGRADE** | Refactor to single shared WebGL2 context, full optical uniforms, drag-floating, button press flatten, DPR cap 2, idle zero rAF, CSS `backdrop-filter` fallback. |
| `components/ArtCanvasBackdrop.tsx` | **KEEP & UPGRADE** | Add per-track offscreen `<canvas>` caching + clean label mapping (`Original`, `Microdots`, `Codestyle`, `Headliner`, `Stitch`). |
| `components/WelcomeTour.tsx` | **KEEP & UPGRADE** | Redesign step 2 into grain-gradient 2×2 `light-moves` cards with glowing rectangular borders, white active ring, progress dashes, `Continue`/`Back` pills. |
| `components/SettingsPanel.tsx` | **MOVE & RESTRUCTURE** | Lives inside floating glass Settings sheet (`Settings` tab). Absorbs **Show overlay**, **Quick guide**, and **Update** card + theme toggle + Lock player toggle. |
| `components/SongPanel.tsx` | **MOVE** | Lives inside floating glass Settings sheet (`Song` tab). |
| `components/Look.tsx` | **KEEP & RESTYLE** | Restyle into crisp monochrome glass Glow & Lyrics cards (add primary 60 / secondary 40 override controls + gradient 1/2 color selector). |
| `components/LightPopover.tsx` | **MERGE / SIMPLIFY** | Converge popover styling with the unified floating glass Settings sheet tokens. |
| `components/StyleDrawer.tsx` | **KEEP & CLEAN** | Delete unreachable `switch` branches after `BACKLIT_IDS` guard; apply liquid glass surface. |
| `components/Player.tsx`, `Glow.tsx`, `GlowCanvas.tsx`, `Lyrics.tsx`, `BacklitLyrics.tsx`, `StageEffects.tsx`, `ChordsPanel.tsx`, `OverlayXYPad.tsx`, `WaveformMeter.tsx`, `ui.tsx` | **KEEP** | All reused; restyle via CSS tokens in `controls.css`. |
| `desktop/src/components/LockPlayer.tsx` (new in Phase 4) | **ADD** | Fullscreen album lock player with large clock, circular glass controls, vertical pill slider. |
| `desktop/src/components/StyleCompare.tsx` (new in Phase 4) | **ADD** | Same-song draggable comparison split between two cached cover styles. |
| `desktop/src/components/SettingsSheet.tsx` (new in Phase 2) | **ADD** | Floating glass popover/sheet housing `Lyrics`, `Glow`, `Song`, `Settings` tabs. |
| `desktop/src/lib/useUpdates.ts` | **KEEP & FIX** | Strict semver helper + `blockedAsCurrent` contradiction reconciliation. |
| `desktop/src/types.ts` & `desktop/src-tauri/src/settings.rs` | **KEEP IN PARITY** | Any new persisted setting (e.g., `theme`, `gradientMode`, `glowAnimMode`, `primaryWeight` if added) MUST be added to **both** files with identical defaults in the same commit. |

---

## 5. Design Tokens

> Principle: **Monochrome chrome so album glow carries all color.** Avoid hard-coded purple/magenta UI chrome outside the live glow layer.

### A. Monochrome Chrome Tokens (Dark Default + Light Alabaster)
```css
/* Dark (default — matches desktop & web obsidian canvas) */
:root,
[data-theme="dark"] {
  --bg: #080809;               /* Canvas floor */
  --bg-elev: #111114;          /* Elevated sheet / popover base */
  --bg-card: #15151a;          /* Glass card fallback */
  --surface-glass: rgba(16, 16, 20, 0.58);
  --surface-glass-strong: rgba(18, 18, 22, 0.78);
  --surface-pill: rgba(255, 255, 255, 0.08);
  --surface-pill-hover: rgba(255, 255, 255, 0.14);
  --surface-pill-active: #f4f2ee;

  --ink: #f4f2ee;              /* Primary ink */
  --ink-inverse: #0b0b0f;      /* Text on filled active pills */
  --muted: #b0acb6;            /* Secondary label */
  --dim: #7c7985;              /* Tertiary / timestamps / hints */

  --line: rgba(255, 255, 255, 0.09);
  --line-strong: rgba(255, 255, 255, 0.18);
  --line-selected: #ffffff;

  --ok: #5be095;
  --warn: #f5c04a;
  --err: #ff7e7e;
}

/* Light (Alabaster — keeps album glow vivid) */
[data-theme="light"] {
  --bg: #f5f4f0;
  --bg-elev: #eceae4;
  --bg-card: #ffffff;
  --surface-glass: rgba(255, 255, 255, 0.72);
  --surface-glass-strong: rgba(255, 255, 255, 0.88);
  --surface-pill: rgba(16, 16, 22, 0.06);
  --surface-pill-hover: rgba(16, 16, 22, 0.11);
  --surface-pill-active: #111116;

  --ink: #111116;
  --ink-inverse: #f5f4f0;
  --muted: #4b4a56;
  --dim: #666472;

  --line: rgba(16, 16, 22, 0.10);
  --line-strong: rgba(16, 16, 22, 0.20);
  --line-selected: #111116;
}
```

### B. Album Color CSS Variables
```css
/* Desktop app uses --c-a / --c-b / --c-rim; Web app mirrors with --accent-1 / --accent-2 / --accent-3 */
:root {
  --c-a: #b06cd9;              /* Primary extracted dominant color (60% weight default) */
  --c-b: #569ed6;              /* Secondary extracted dominant color (40% weight default) */
  --c-rim: #f3eef8;            /* Specular rim highlight */
  --c-mix-a: 60%;              /* Primary gradient blend weight */
  --c-mix-b: 40%;              /* Secondary gradient blend weight */
  --glow-opacity: 0.72;
  --glow-blur: 96px;           /* Edge wash blur range: 80px–120px */
  --glow-beat-max: 1.08;       /* Beat pulse scale cap: max +8% */
}
```
> Track change crossfade uses CSS `@property` color interpolation over **`800ms ease`**.

### C. Typography Scale
- **UI Sans:** `"Manrope", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`
- **Editorial Serif Accent:** `"Instrument Serif", Georgia, serif` (italic accents, onboarding headings)
- **Technical Mono:** `"JetBrains Mono", ui-monospace, monospace` (tabular numerals, timestamps, shortcut badges, version labels, microtags)
- **Lyric Display Packs:** All 17 local `.woff2` packs already bundled offline in `public/fonts/`.

| Token | Value | Usage |
| --- | --- | --- |
| `--text-xs` | `11.5px` / `1.35` | Micro-tags, eyebrows, keyboard badges, slider hints |
| `--text-sm` | `12.5px` / `1.4` | Secondary labels, pill controls, card descriptions |
| `--text-base` | `14px` / `1.5` | Body copy, settings rows, buttons |
| `--text-lg` | `18px` / `1.3` | Sheet headings, card titles |
| `--text-xl` | `clamp(24px, 3vw, 34px)` / `1.15` | Onboarding titles, idle headline, section titles |
| `--text-lyric` | `clamp(30px, 5.2vw, 68px)` / `1.08` | Centered player-first lyrics |
| `--text-clock` | `clamp(56px, 11vw, 136px)` / `0.95` | Lock player time display (tabular-nums) |
| `--text-wordmark` | `clamp(64px, 14vw, 180px)` / `0.9` | Landing hero giant wordmark |

### D. Spacing Scale
| Token | Value |
| --- | --- |
| `--space-1` | `4px` |
| `--space-2` | `8px` |
| `--space-3` | `12px` |
| `--space-4` | `16px` |
| `--space-5` | `24px` |
| `--space-6` | `32px` |
| `--space-7` | `40px` (staggered middle card offset on desktop) |
| `--space-8` | `64px` |

### E. Radii & Elevation
| Token | Value | Usage |
| --- | --- | --- |
| `--radius-xs` | `8px` | Keyboard caps, small swatches |
| `--radius-sm` | `12px` | Inner preview frames, form inputs |
| `--radius-md` | `16px` | Tour move cards, compact option tiles |
| `--radius-lg` | **`24px`** | **Canonical card, floating Settings sheet, hero media container, and player dock radius** |
| `--radius-pill` | `999px` | Top header pills, style picker pills, play controls, theme switch, CTAs |
| `--shadow-sheet` | `0 24px 64px rgba(0, 0, 0, 0.48), inset 0 1px 0 rgba(255, 255, 255, 0.14)` | Floating glass sheets & hero media |
| `--shadow-dock` | `0 16px 40px rgba(0, 0, 0, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.16)` | Bottom floating control dock |

### F. Grain Texture Token
Use an **inline SVG `feTurbulence` data-URI** (zero external assets, 100% original):
```css
--grain-texture: url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E");
--grain-opacity: 0.08;        /* Subtle ambient surface grain */
--grain-opacity-hero: 0.16;   /* Onboarding light-moves gradient backdrop */
```

### G. Liquid Glass Presets (`desktop/src/lib/liquidGlass.ts`)
| Preset | `blurAmount` | `refraction` | `chromAberration` | `edgeHighlight` | `cornerRadius` | `zRadius` | `brightness` | `bevelMode` | Usage |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `clear` | `0.08` | `0.69` | `0.05` | `0.06` | `24` | `40` | `0.02` | `0` | Clear floating overlays, style comparison badge |
| `frosted` | `0.25` | `0.42` | `0.03` | `0.08` | `30` | `40` | `0.00` | `0` | Settings sheet cards, style picker bar |
| `dark` | `0.25` | `0.55` | `0.04` | `0.05` | `50` | `40` | `-0.30` | `0` | Bottom control dock, dark header pills |
| `button` | `0.14` | `0.62` | `0.04` | `0.10` | `999` | `28` | `0.06` | `0` | Circular Lock controls, primary glass buttons (press flattens bevel) |
| `dome` | `0.06` | `1.20` | `0.09` | `0.12` | `50` | `48` | `0.04` | `1` | Floating magnifier / optical accent pill |

### H. Motion Timings
| Interaction | Duration | Easing | Reduced Motion |
| --- | --- | --- | --- |
| Micro hover / press / pill swap | `160ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | Instant |
| Sheet / popover / drawer enter | `260ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | Instant |
| Theme wipe sweep overlay | **`600ms`** | `cubic-bezier(0.22, 1, 0.36, 1)` | Instant swap (no overlay) |
| Scroll reveal (`fade + translateY(24px)`) | `520ms` | `cubic-bezier(0.22, 1, 0.36, 1)` | Visible immediately |
| Scroll reveal stagger step | **`75ms`** | — | `0ms` |
| Album color crossfade on track change | **`800ms`** | `ease` | `0ms` |
| Beat pulse modulation | continuous | reactive (max **+8%** scale/opacity) | Disabled |
| Idle WebGL2 / canvas animation | — | **0 rAF frames when idle** | Disabled |

---

## 6. Landing Page Token Alignment (`@landing` — Phase 6)

`@landing` owns `src/` exclusively and should align `src/styles.css` + `src/pages/LandingPage.tsx` with the tokens above:
- **Colors:** Keep existing `--bg: #080809` / `--ink: #f4f2ee` dark and `--bg: #f5f4f0` / `--ink: #111116` alabaster light tokens; use monochrome borders (`--line`, `--line-strong`) so the live album edge glow carries color.
- **Radii:** Standardize hero media container, cards, and feature boxes on **`24px`** (`--radius-lg`), pills/buttons/tabs on `999px`.
- **Header:** Fixed segmented cells with hairline `1px solid var(--line)` dividers and hover inversion sweep on the primary Download cell.
- **Motion:** Theme wipe `600ms`, scroll reveals fade + rise **`24px`**, once, stagger **`75ms`**, fully disabled under `prefers-reduced-motion: reduce`.
- **Staggered cards:** Middle card offset `40px` (`--space-7`) on desktop, stacked (`margin-top: 0`) at mobile `390px`.
- **Hero wordmark & media:** Giant display wordmark (`--text-wordmark`), crisp pill badge, Download / Try web player pill buttons, `24px` rounded media container with soft shadow and centered play pill overlay swapping to inline animated demo/controls on click.
- **Accessibility:** Full `:focus-visible` rings, `role="slider"` + arrow keys on comparison slider, `role="switch"` + `aria-checked` on theme toggle, `role="tablist"` + `aria-selected` + keyboard nav on platform tabs, single-open FAQ accordion with rotating chevron/plus and smooth height transition, zero horizontal overflow at `390px` and `1440px`.

---

## 7. Implementation Handoff Contract (Phases 2–5)

- **Phase 2 (`desktop-shell`):** Player-first shell in `Controls.tsx`, remove permanent sidebar dashboard, add `SettingsSheet.tsx` (`Lyrics`, `Glow`, `Song`, `Settings`), move **Show overlay**, **Quick guide**, and **Update** card inside Settings, implement the `useUpdates.ts` strict semver + `blockedAsCurrent` contradiction fix.
- **Phase 3 (`desktop-shell`):** Refactor `liquidGlass.ts` to a **shared WebGL2 context** (zero context leaks, optical shader params, drag floating, button press flatten, DPR cap 2, idle zero rAF, CSS fallback). Attach to bottom dock, style picker, settings cards, lock controls, header pills.
- **Phase 4 (`desktop-shell`):** Add per-track offscreen caching to `ArtCanvasBackdrop.tsx`, cover style picker pills (`Original`/`Glass`, `Microdots`, `Codestyle`, `Headliner`, `Stitch`), `StyleCompare.tsx` draggable two-style comparison, and `LockPlayer.tsx` fullscreen lock player with glass circular controls, vertical pill slider, and large clock.
- **Phase 5 (`desktop-shell`):** Redesign Glow cards (gradient 1/2, animation `Default` / `Music Sync` / `Idle` / `None`, thickness/glow sliders, primary 60 / secondary 40 override controls + brightness, display picker, toggles), crisp Lyrics font/style cards, upgraded 2×2 grain-gradient `WelcomeTour.tsx` light-moves cards (glowing rectangle border, selected white outline, progress dashes, `Continue`/`Back` pills), and desktop dark/light theme wipe toggle.
- **Verification before every commit:** Root `npm test`, desktop `npm run typecheck`, desktop `npm run build` (and `desktop/src/types.ts` ↔ `desktop/src-tauri/src/settings.rs` parity if adding persisted settings). **Never push or deploy.**
