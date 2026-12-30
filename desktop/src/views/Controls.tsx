// Player-first Controls window: fullscreen album backdrop, live edge glow, centered lyrics,
// top glass pills (Exit / Style / Settings), floating bottom control dock, and glass Settings sheet.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { ArtCanvasBackdrop, COVER_STYLE_PILLS, type CanvasCoverMode } from "../components/ArtCanvasBackdrop";
import { Glow } from "../components/Glow";
import { LinesDrawer } from "../components/LinesDrawer";
import { LockPlayer } from "../components/LockPlayer";
import { Lyrics } from "../components/Lyrics";
import { Cover, PlayButtons, Progress } from "../components/Player";
import { SettingsSheet, type SheetTab } from "../components/SettingsSheet";
import { StageEffects } from "../components/StageEffects";
import { StyleCompare } from "../components/StyleCompare";
import { StyleDrawer } from "../components/StyleDrawer";
import { Button, Icon } from "../components/ui";
import { WelcomeTour, type TourSection } from "../components/WelcomeTour";
import { glowFor, lyricColorClass, lyricColorVars } from "../lib/colors";
import { useGlassSurface } from "../lib/liquidGlass";
import { STYLES, resolveMixStyle, useStagePrefs } from "../lib/options";
import { OS_TEXT, PLATFORM } from "../lib/platform";
import { useSyncedPlayback } from "../lib/playback";
import { SAMPLE_ART, SAMPLE_COLORS, SAMPLE_DURATION, SAMPLE_LINES } from "../lib/sampleTrack";
import { useSettings } from "../lib/useSettings";
import { useSong } from "../lib/useSong";
import { useUpdates } from "../lib/useUpdates";
import { legacyPrefs, type LyricStyle } from "../types";
import { StageView } from "./Stage";

function savedPins(): LyricStyle[] {
  try {
    return JSON.parse(localStorage.getItem("lumos:pinnedStyles") ?? "[]") as LyricStyle[];
  } catch {
    return [];
  }
}

function tourSectionToTab(target?: TourSection): SheetTab | null {
  if (!target) return null;
  if (target === "fullscreen") return "glow";
  return target;
}

export function ControlsView() {
  const { settings, view, patch, saved } = useSettings();
  const prefs = useStagePrefs();
  const { setChords } = prefs;
  const song = useSong(settings, patch, () => setChords(true));
  const updates = useUpdates(settings.portalUrl);

  const rootRef = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const exitPillRef = useRef<HTMLButtonElement>(null);
  const lockPillRef = useRef<HTMLButtonElement>(null);
  const themePillRef = useRef<HTMLButtonElement>(null);
  const stylePillRef = useRef<HTMLButtonElement>(null);
  const settingsPillRef = useRef<HTMLButtonElement>(null);
  const coverBarRef = useRef<HTMLDivElement>(null);
  const glassDisabled = view.reduceMotion || settings.gameModeLowGpu;

  const [theme, setTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("lumos:theme") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [wipeTheme, setWipeTheme] = useState<"dark" | "light" | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetTab, setSheetTab] = useState<SheetTab>("lyrics");
  const [stylesOpen, setStylesOpen] = useState(false);
  const [linesOpen, setLinesOpen] = useState(false);
  const [sampleOn, setSampleOn] = useState(false);
  const [samplePlaying, setSamplePlaying] = useState(true);
  const [samplePos, setSamplePos] = useState(0);
  const [controlsAwake, setControlsAwake] = useState(true);
  const idleTimerRef = useRef<number | null>(null);
  const [locked, setLocked] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLeft, setCompareLeft] = useState<"glass" | CanvasCoverMode>("glass");
  const [compareRight, setCompareRight] = useState<"glass" | CanvasCoverMode>("halftone");
  const [pinned, setPinned] = useState(savedPins);
  const [overlayShown, setOverlayShown] = useState(true);
  const [fullScreen, setFullScreen] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    try {
      localStorage.setItem("lumos:theme", next);
    } catch {}
    if (view.reduceMotion || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setTheme(next);
      return;
    }
    setWipeTheme(next);
    window.setTimeout(() => setTheme(next), 280);
    window.setTimeout(() => setWipeTheme(null), 620);
  }, [theme, view.reduceMotion]);

  useGlassSurface(dockRef, { preset: "dark", cornerRadius: 24, opacity: 0.82, disabled: glassDisabled }, !fullScreen && !locked);
  useGlassSurface(exitPillRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, !fullScreen && !locked);
  useGlassSurface(lockPillRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, !fullScreen && !locked);
  useGlassSurface(themePillRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, !fullScreen && !locked);
  useGlassSurface(stylePillRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, !fullScreen && !locked);
  useGlassSurface(settingsPillRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, !fullScreen && !locked);
  useGlassSurface(coverBarRef, { preset: "frosted", cornerRadius: 999, opacity: 0.72, disabled: glassDisabled }, !fullScreen && !locked && Boolean(song.player.art));
  const [tourStep, setTourStep] = useState<number | null>(() => {
    try {
      return localStorage.getItem("lumos:tourDone") === "1" ? null : 0;
    } catch {
      return null;
    }
  });
  const overlayBefore = useRef(true);

  const realPlayer = song.player;
  const usingSample = sampleOn && !realPlayer.title;

  useEffect(() => {
    if (!usingSample || !samplePlaying) return;
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - last) / 1000;
      last = now;
      setSamplePos((prev) => (prev + dt >= SAMPLE_DURATION ? 0 : prev + dt));
    }, 120);
    return () => window.clearInterval(id);
  }, [usingSample, samplePlaying]);

  const sampleIdx = (() => {
    if (!usingSample) return -1;
    let cur = 0;
    for (let i = 0; i < SAMPLE_LINES.length; i++) {
      if (SAMPLE_LINES[i].t <= samplePos + 0.05) cur = i;
      else break;
    }
    return cur;
  })();

  const sampleLine = sampleIdx >= 0 ? SAMPLE_LINES[sampleIdx] : null;
  const sampleNext = sampleIdx >= 0 && sampleIdx + 1 < SAMPLE_LINES.length ? SAMPLE_LINES[sampleIdx + 1] : null;
  const sampleWords = sampleLine ? sampleLine.text.trim().split(/\s+/).filter(Boolean).length : 0;
  const sampleLineDur = sampleLine ? Math.max(1.5, (sampleNext ? sampleNext.t : SAMPLE_DURATION) - sampleLine.t) : 1;
  const sampleSung = sampleLine ? Math.max(0, Math.min(sampleWords, ((samplePos - sampleLine.t) / sampleLineDur) * sampleWords)) : 0;

  const samplePlayer = {
    title: "Midnight Glass",
    artist: "Lumos Sample",
    art: SAMPLE_ART,
    playing: samplePlaying,
    duration: SAMPLE_DURATION,
    position: () => samplePos,
    act: (action: "prev" | "toggle" | "next") => {
      if (action === "toggle") setSamplePlaying((p) => !p);
      else if (action === "prev") setSamplePos((p) => Math.max(0, p - 6));
      else if (action === "next") setSamplePos((p) => (p + 6 >= SAMPLE_DURATION ? 0 : p + 6));
    },
    seek: (sec: number) => setSamplePos(Math.max(0, Math.min(SAMPLE_DURATION, sec))),
  };

  const player = usingSample ? samplePlayer : realPlayer;
  const lines = usingSample ? SAMPLE_LINES : song.lines;
  const lyricsKind = usingSample ? "synced" : song.lyricsKind;
  const synced = useSyncedPlayback(
    song.np,
    song.local,
    song.lines,
    view,
    song.audioLevelRef,
    rootRef,
    song.audioBandsRef,
  );
  const idx = usingSample ? sampleIdx : synced.idx;
  const sung = usingSample ? sampleSung : synced.sung;
  const restOpacity = usingSample ? (samplePlaying ? 0.92 : 0.48) : synced.restOpacity;

  const finishTour = useCallback(() => {
    setTourStep(null);
    try {
      localStorage.setItem("lumos:tourDone", "1");
    } catch {}
  }, []);

  const stepTour = useCallback((next: number, target?: TourSection) => {
    setTourStep(next);
    const mapped = tourSectionToTab(target);
    if (mapped) setSheetTab(mapped);
  }, []);

  const openSheet = useCallback((tab: SheetTab) => {
    setStylesOpen(false);
    setSheetTab(tab);
    setSheetOpen(true);
  }, []);

  const setOverlayVisible = useCallback((visible: boolean) => {
    setOverlayShown(visible);
    void invoke("set_overlay_visible", { visible }).catch(() => {});
  }, []);

  useEffect(() => {
    // The window starts hidden so nobody sees an unstyled flash.
    void (async () => {
      const win = getCurrentWindow();
      await win.show();
      await win.setFocus();
    })().catch(() => {});

    const old = legacyPrefs((key) => localStorage.getItem(key));
    if (Object.keys(old).length) patch(old);

    const unlisten = listen<boolean>("overlay-visible", (e) => setOverlayShown(e.payload));
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [patch]);

  useEffect(() => {
    if (!saved) return;
    localStorage.removeItem("lumos:rotateGlow");
    localStorage.removeItem("lumos:lyricColorMode");
  }, [saved]);

  const goFullScreen = useCallback(
    async (on: boolean, next?: "song") => {
      if (on) overlayBefore.current = overlayShown;
      if (on || overlayBefore.current) void invoke("set_overlay_visible", { visible: !on }).catch(() => {});
      setFullScreen(on);
      if (next) {
        setSheetTab(next);
        setSheetOpen(true);
      }
      await getCurrentWindow().setFullscreen(on).catch(() => {});
    },
    [overlayShown],
  );

  const shiftSync = useCallback(
    (deltaMs: number) => {
      patch({ syncOffsetMs: Math.max(-5000, Math.min(5000, settings.syncOffsetMs + deltaMs)) });
    },
    [patch, settings.syncOffsetMs],
  );

  useEffect(() => {
    if (fullScreen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F11" || (PLATFORM === "macos" && e.metaKey && e.key === "Enter")) {
        e.preventDefault();
        void goFullScreen(true);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || tourStep !== null) return;
      const inField = (e.target as HTMLElement)?.closest?.("input, textarea, select, button");
      if (e.key === "Escape") {
        if (sheetOpen) {
          e.preventDefault();
          setSheetOpen(false);
        } else if (linesOpen) {
          e.preventDefault();
          setLinesOpen(false);
        } else if (stylesOpen) {
          e.preventDefault();
          setStylesOpen(false);
        }
        return;
      }
      if (inField) return;
      const k = e.key.toLowerCase();
      if (k === " ") {
        e.preventDefault();
        player.act("toggle");
      } else if (k === "arrowleft") {
        e.preventDefault();
        player.act("prev");
      } else if (k === "arrowright") {
        e.preventDefault();
        player.act("next");
      } else if (k === "[") {
        e.preventDefault();
        shiftSync(-500);
      } else if (k === "]") {
        e.preventDefault();
        shiftSync(500);
      } else if (k === "s") {
        e.preventDefault();
        setSheetOpen(false);
        setLinesOpen(false);
        setStylesOpen((v) => !v);
      } else if (k === "a") {
        e.preventDefault();
        setSheetOpen(false);
        setStylesOpen(false);
        setLinesOpen((v) => !v);
      } else if (k === "l") {
        e.preventDefault();
        if (sheetOpen) setSheetOpen(false);
        else openSheet("settings");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullScreen, goFullScreen, openSheet, player, sheetOpen, shiftSync, stylesOpen, tourStep]);

  useEffect(() => {
    if (!fullScreen) return;
    const win = getCurrentWindow();
    const unlisten = win.onResized(() => {
      void win
        .isFullscreen()
        .then((on) => {
          if (!on) void goFullScreen(false);
        })
        .catch(() => {});
    });
    return () => void unlisten.then((stop) => stop()).catch(() => {});
  }, [fullScreen, goFullScreen]);

  const { glowColors: baseGlowColors, edgeColors } = glowFor(settings, usingSample ? SAMPLE_COLORS : song.artColors, usingSample ? null : song.artEdges);
  const glowColors = usingSample && settings.palette === "from the art" && !settings.customRim ? SAMPLE_COLORS : baseGlowColors;
  const togglePin = () => {
    const isPinned = pinned.includes(settings.lyricStyle);
    const next = isPinned ? pinned.filter((id) => id !== settings.lyricStyle) : [...pinned, settings.lyricStyle];
    setPinned(next);
    localStorage.setItem("lumos:pinnedStyles", JSON.stringify(next));
  };

  const activeStyle: LyricStyle =
    settings.lyricStyle === "off" ? "off" : resolveMixStyle(settings.lyricStyle, idx, settings.mixMode);
  const activeStyleLabel =
    settings.lyricStyle === "off"
      ? "Light only"
      : STYLES.find((s) => s.id === activeStyle)?.label ?? "Sing";
  const syncText =
    settings.syncOffsetMs === 0
      ? "sync"
      : `${settings.syncOffsetMs > 0 ? "+" : ""}${(settings.syncOffsetMs / 1000).toFixed(1)}s`;

  const mode = settings.stageBackdropMode;
  const showHaze = Boolean(player.art) && (mode === "haze" || (mode === "auto" && prefs.backdrop === "glass"));
  const showMirror = Boolean(player.art) && mode === "auto" && prefs.backdrop === "mirror";
  const showCanvasArt =
    Boolean(player.art) &&
    mode === "auto" &&
    (prefs.backdrop === "halftone" ||
      prefs.backdrop === "ascii" ||
      prefs.backdrop === "headliner" ||
      prefs.backdrop === "stitch");

  const themeVars = {
    ...lyricColorVars(settings, glowColors, idx),
    "--stage-bg-opacity": String(settings.stageBgOpacity),
    "--art-blur": `${settings.artBlur}px`,
    "--art-brightness": String(settings.artBrightness),
    "--art-saturate": String(settings.artSaturation),
    "--art-contrast": String(settings.artContrast),
    "--art-vignette": String(settings.artVignette),
    "--art-scale": String(settings.artScale),
    "--art-card-opacity": String(settings.artCardOpacity),
  } as CSSProperties;

  const wakeControls = useCallback(() => {
    setControlsAwake(true);
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    if (player.playing && settings.hideControlsPlaying && !sheetOpen && !stylesOpen && !linesOpen && !compareOpen && !locked && tourStep === null) {
      idleTimerRef.current = window.setTimeout(() => setControlsAwake(false), 3200);
    }
  }, [player.playing, settings.hideControlsPlaying, sheetOpen, stylesOpen, linesOpen, compareOpen, locked, tourStep]);

  useEffect(() => {
    wakeControls();
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, [wakeControls]);

  const controlsHidden =
    player.playing &&
    settings.hideControlsPlaying &&
    !controlsAwake &&
    !sheetOpen &&
    !stylesOpen &&
    !linesOpen &&
    !compareOpen &&
    !locked &&
    tourStep === null;

  return (
    <>
      {/* Stays mounted in both views so local audio playback never interrupts. */}
      <audio {...song.audio} hidden />
      {fullScreen ? (
        <StageView
          {...{ view, settings, patch, prefs, song, glowColors, edgeColors }}
          onClose={(next) => void goFullScreen(false, next)}
        />
      ) : (
        <div
          ref={rootRef}
          className={`pf-shell stage-blackout ${controlsHidden ? "is-idle" : "is-awake"} ${lyricColorClass(settings)} backdrop-${mode}${view.reduceMotion ? " still" : ""}`}
          style={themeVars}
          onMouseMove={wakeControls}
          onPointerDown={wakeControls}
          onClick={(e) => {
            wakeControls();
            if (stylesOpen && e.target === e.currentTarget) setStylesOpen(false);
            if (linesOpen && e.target === e.currentTarget) setLinesOpen(false);
          }}
        >
          {/* Fullscreen blurred & darkened album art backdrop */}
          <div className="pf-ambient-floor" aria-hidden="true" />
          {showHaze && player.art && (
            <div className={`stage-haze-bg${mode === "haze" ? " is-lush" : " is-subtle"}`} aria-hidden="true">
              <img key={player.art} src={player.art} alt="" />
              <div className="stage-haze-scrim" />
            </div>
          )}
          {showMirror && player.art && (
            <div className="stage-mirror-bg" aria-hidden="true">
              <img className="m-side m-left" src={player.art} alt="" />
              <img className="m-center" src={player.art} alt="" />
              <img className="m-side m-right" src={player.art} alt="" />
              <div className="stage-mirror-scrim" />
            </div>
          )}
          {showCanvasArt && player.art && (
            <ArtCanvasBackdrop
              src={player.art}
              mode={prefs.backdrop as "halftone" | "ascii" | "headliner" | "stitch"}
              accentA={glowColors[0]}
              accentB={glowColors[1]}
              opacity={settings.stageBgOpacity}
              title={player.title}
              artist={player.artist}
            />
          )}
          <div className="pf-grain" aria-hidden="true" />

          {prefs.effect !== "none" && player.title && (
            <StageEffects
              texture={prefs.effect}
              accent={glowColors[0]}
              active={!view.reduceMotion && !settings.gameModeLowGpu && player.playing}
              audioBandsRef={song.audioBandsRef}
            />
          )}

          {prefs.edgeGlow && (
            <Glow
              colors={glowColors}
              edgeColors={edgeColors}
              size={settings.glowSize}
              power={settings.glowPower}
              opacity={settings.opacity}
              edgeBarOpacity={settings.edgeBarOpacity}
              restOpacity={Math.max(player.playing ? 1 : 0.42, restOpacity)}
              lowGpu={settings.gameModeLowGpu}
              reduceMotion={view.reduceMotion}
              rotate={settings.rotateGlow}
              mode={settings.glowMode}
              preset={settings.glowPreset}
              motionSpeed={settings.motionSpeed}
              spread={settings.glowSpread}
              beatReact={settings.beatReact}
              cornerGlow={settings.cornerGlow}
            />
          )}

          {/* Top floating glass pills: Exit (left) | Style & Settings (right) */}
          <header className="pf-topbar" aria-label="Window controls">
            <div className="pf-topbar-group">
              <button
                ref={exitPillRef}
                type="button"
                className="pf-pill"
                aria-label="Exit Lumos"
                title="Close Lumos (Ctrl+Shift+Q)"
                onClick={() => void invoke("quit_app").catch(() => {})}
              >
                <Icon name="exit" size={15} />
                <span>Exit</span>
              </button>
              {usingSample && (
                <button
                  type="button"
                  className="pf-pill"
                  aria-label="Stop sample playback"
                  onClick={() => setSampleOn(false)}
                >
                  <span>Stop sample</span>
                </button>
              )}
              <div className="pf-brand-pill" aria-hidden="true">
                <img src="/icon.svg" alt="" />
                <span>Lumos</span>
              </div>
            </div>

            <div className="pf-topbar-group">
              <button
                ref={themePillRef}
                type="button"
                role="switch"
                aria-checked={theme === "light"}
                className="pf-pill pf-pill-icon"
                aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
                title={theme === "light" ? "Dark theme" : "Light theme"}
                onClick={toggleTheme}
              >
                <Icon name={theme === "light" ? "moon" : "sun"} size={15} />
              </button>

              <button
                ref={lockPillRef}
                type="button"
                className="pf-pill"
                aria-label="Lock player"
                title="Lock player view"
                onClick={() => {
                  setSheetOpen(false);
                  setStylesOpen(false);
                  setCompareOpen(false);
                  setLocked(true);
                }}
              >
                <Icon name="lock" size={14} />
                <span>Lock</span>
              </button>

              <button
                ref={stylePillRef}
                type="button"
                className={`pf-pill${stylesOpen ? " is-active" : ""}`}
                aria-expanded={stylesOpen}
                title="Lyric styles (S)"
                onClick={() => {
                  setSheetOpen(false);
                  setLinesOpen(false);
                  setStylesOpen((v) => !v);
                }}
              >
                <Icon name="lyrics" size={15} />
                <span>Style</span>
              </button>

              {lines.length > 0 && (
                <button
                  type="button"
                  className={`pf-pill${linesOpen ? " is-active" : ""}`}
                  aria-expanded={linesOpen}
                  title="All lyric lines (A)"
                  onClick={() => {
                    setSheetOpen(false);
                    setStylesOpen(false);
                    setLinesOpen((v) => !v);
                  }}
                >
                  <span>Lines</span>
                </button>
              )}

              <button
                ref={settingsPillRef}
                type="button"
                className={`pf-pill${sheetOpen ? " is-active" : ""}`}
                aria-expanded={sheetOpen}
                title="Settings (L)"
                onClick={() => {
                  if (sheetOpen) setSheetOpen(false);
                  else openSheet("settings");
                }}
              >
                <Icon name="settings" size={15} />
                <span>Settings</span>
                {updates.available && <i className="pf-pill-dot" aria-label="Update available" />}
              </button>
            </div>
          </header>

          {/* Center stage: huge centered lyrics or serene idle empty state */}
          <main
            className={`pf-stage${stylesOpen ? " has-drawer" : player.art ? " has-cover-bar" : ""}`}
            onClick={() => {
              if (stylesOpen) setStylesOpen(false);
            }}
          >
            {settings.lyricStyle === "off" ? (
              <div className="pf-empty is-subtle" role="status">
                <p>Glow only · press Style to show lyrics</p>
              </div>
            ) : lines.length > 0 ? (
              <Lyrics
                lines={lines}
                index={idx}
                sung={sung}
                style={settings.lyricStyle}
                fontPack={settings.fontPack}
                genre={song.genre}
                scale={Math.max(0.65, settings.lyricSize * 1.08)}
                position={settings.lyricStyle === "thread" ? "bottom" : "center"}
                accent={settings.matchCoverColors ? glowColors[0] : settings.lyricColorHighlight}
                accentSecondary={settings.matchCoverColors ? (glowColors[1] ?? glowColors[0]) : settings.lyricColorSecondary}
                artUrl={player.art}
                title={player.title}
                artist={player.artist}
                playing={player.playing}
                align={settings.lyricAlign}
                mixMode={settings.mixMode}
              />
            ) : (
              <div className="pf-empty" role="status">
                {!player.title ? (
                  <>
                    <div className="pf-empty-emblem" aria-hidden="true">
                      <img src="/icon.svg" alt="" />
                    </div>
                    <h1>
                      Nothing <em>playing</em>
                    </h1>
                    <p>{OS_TEXT.players}</p>
                    <div className="pf-empty-actions">
                      <button
                        type="button"
                        className="pf-pill is-active"
                        onClick={() => {
                          setSamplePos(0);
                          setSamplePlaying(true);
                          setSampleOn(true);
                        }}
                      >
                        Try sample
                      </button>
                      <button type="button" className="pf-pill" onClick={() => openSheet("song")}>
                        Open local file
                      </button>
                      <button type="button" className="pf-pill" onClick={() => setTourStep(0)}>
                        Quick guide
                      </button>
                    </div>
                  </>
                ) : lyricsKind === "loading" ? (
                  <>
                    <h1>{player.title}</h1>
                    <p>Finding synced lyrics…</p>
                  </>
                ) : (
                  <>
                    <h1>{player.title}</h1>
                    <p>No lyrics found for this song yet.</p>
                    <div className="pf-empty-actions">
                      <Button onClick={() => openSheet("song")}>Search lyrics</Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </main>

          {compareOpen && player.art && (
            <StyleCompare
              src={player.art}
              leftStyle={compareLeft}
              rightStyle={compareRight}
              onLeftChange={setCompareLeft}
              onRightChange={setCompareRight}
              accentA={glowColors[0]}
              accentB={glowColors[1]}
              opacity={settings.stageBgOpacity}
              title={player.title}
              artist={player.artist}
              onClose={() => setCompareOpen(false)}
              glassDisabled={glassDisabled}
            />
          )}

          {player.art && !locked && !compareOpen && !stylesOpen && (
            <div ref={coverBarRef} className="cover-style-bar" role="radiogroup" aria-label="Cover styles">
              {COVER_STYLE_PILLS.map((p) => {
                const active = prefs.backdrop === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={`cover-style-pill${active ? " is-active" : ""}`}
                    onClick={() => {
                      prefs.setBackdrop(p.id);
                      if (settings.stageBackdropMode !== "auto") patch({ stageBackdropMode: "auto" });
                    }}
                  >
                    {p.label}
                  </button>
                );
              })}
              <button
                type="button"
                className="cover-style-pill is-compare"
                title="Compare two cover styles"
                onClick={() => {
                  const active = (prefs.backdrop === "halftone" || prefs.backdrop === "ascii" || prefs.backdrop === "headliner" || prefs.backdrop === "stitch") ? prefs.backdrop : "glass";
                  setCompareLeft(active);
                  setCompareRight(active === "halftone" ? "stitch" : "halftone");
                  setCompareOpen(true);
                }}
              >
                <Icon name="columns" size={13} />
                <span>Compare</span>
              </button>
            </div>
          )}

          {locked && (
            <LockPlayer
              player={player}
              brightness={settings.stageBgOpacity}
              onBrightnessChange={(stageBgOpacity) => patch({ stageBgOpacity })}
              onUnlock={() => setLocked(false)}
              glassDisabled={glassDisabled}
            />
          )}

          {stylesOpen && !locked && (
            <StyleDrawer
              settings={settings}
              patch={patch}
              activeStyle={activeStyle}
              onSelectStyle={(style) => patch({ lyricStyle: style })}
              onClose={() => setStylesOpen(false)}
            />
          )}

          {linesOpen && !locked && (
            <LinesDrawer
              lines={lines}
              index={idx}
              canSeek={Boolean(player.seek)}
              onSeek={(sec) => {
                player.seek?.(sec);
                setLinesOpen(false);
              }}
              onClose={() => setLinesOpen(false)}
            />
          )}

          {/* Floating bottom glass control dock */}
          <footer ref={dockRef} className="pf-dock stage-dock" aria-label="Playback controls">
            <button
              type="button"
              className="pf-dock-track"
              title="Open song details & timing"
              onClick={() => openSheet("song")}
            >
              <Cover art={player.art} />
              <div className="dock-meta">
                <strong>{player.title || "Nothing playing"}</strong>
                <span>{player.artist || (player.title ? "Unknown artist" : "Ready for audio")}</span>
              </div>
            </button>

            <div className="dock-transport">
              <PlayButtons player={player} />
              <Progress player={player} />
            </div>

            <div className="dock-tools">
              <div className="dock-sync" role="group" aria-label="Lyric sync">
                <button
                  type="button"
                  className="dock-sync-step"
                  title="Lyrics later ([)"
                  aria-label="Delay lyrics by half a second"
                  onClick={() => shiftSync(-500)}
                >
                  −
                </button>
                <button
                  type="button"
                  className={`dock-sync-mid${settings.syncOffsetMs !== 0 ? " is-shifted" : ""}`}
                  title={settings.syncOffsetMs !== 0 ? "Reset lyric sync to 0s" : "Lyric sync"}
                  onClick={() => patch({ syncOffsetMs: 0 })}
                >
                  {syncText}
                </button>
                <button
                  type="button"
                  className="dock-sync-step"
                  title="Lyrics earlier (])"
                  aria-label="Advance lyrics by half a second"
                  onClick={() => shiftSync(500)}
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className={`dock-pill${stylesOpen ? " is-active" : ""}`}
                aria-expanded={stylesOpen}
                title="Lyric style (S)"
                onClick={() => {
                  setSheetOpen(false);
                  setStylesOpen((v) => !v);
                }}
              >
                <span>{activeStyleLabel}</span>
                {settings.mixMode && settings.lyricStyle !== "off" && <i className="dock-mix-dot" aria-hidden="true" />}
              </button>

              <button
                type="button"
                className="dock-icon-btn"
                aria-label="Full screen"
                title={`Full screen (${OS_TEXT.fullScreenKey})`}
                onClick={() => void goFullScreen(true)}
              >
                <Icon name="fullscreen" size={16} />
              </button>
            </div>
          </footer>

          {sheetOpen && (
            <SettingsSheet
              tab={sheetTab}
              onTab={setSheetTab}
              onClose={() => setSheetOpen(false)}
              settings={settings}
              view={view}
              patch={patch}
              saved={saved}
              prefs={prefs}
              song={song}
              glowColors={glowColors}
              pinned={pinned}
              togglePin={togglePin}
              updates={updates}
              overlayShown={overlayShown}
              onToggleOverlay={setOverlayVisible}
              onOpenGuide={() => {
                setSheetOpen(false);
                setTourStep(0);
              }}
              theme={theme}
              onToggleTheme={toggleTheme}
            />
          )}

          {wipeTheme && (
            <div className={`theme-wipe is-${wipeTheme}`} aria-hidden="true" />
          )}

          {tourStep !== null && (
            <WelcomeTour
              step={tourStep}
              onStep={stepTour}
              onFinish={finishTour}
              glowMode={settings.glowMode}
              onPickGlowMode={(glowMode) => patch({ glowMode })}
              onShowOverlay={() => setOverlayVisible(true)}
            />
          )}
        </div>
      )}
    </>
  );
}
