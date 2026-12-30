// Full-screen dark-room Stage Mode inspired by backlit's calm edge-glow UX.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArtCanvasBackdrop, COVER_STYLE_PILLS, type CanvasCoverMode } from "../components/ArtCanvasBackdrop";
import { ChordsStrip } from "../components/ChordsPanel";
import { Glow } from "../components/Glow";
import { LightPopover } from "../components/LightPopover";
import { LockPlayer } from "../components/LockPlayer";
import { Lyrics } from "../components/Lyrics";
import { Cover, PlayButtons, Progress } from "../components/Player";
import { StageEffects } from "../components/StageEffects";
import { StyleCompare } from "../components/StyleCompare";
import { StyleDrawer } from "../components/StyleDrawer";
import { Button, Group, Icon } from "../components/ui";
import { lyricColorClass, lyricColorVars } from "../lib/colors";
import { createGlassSurface } from "../lib/liquidGlass";
import {
  EFFECTS,
  FONTS,
  LYRIC_COLORS,
  STAGE_BACKDROPS,
  STYLES,
  nextId,
  resolveMixStyle,
  type StagePrefs,
} from "../lib/options";
import { OS_TEXT } from "../lib/platform";
import { useSyncedPlayback } from "../lib/playback";
import type { Song } from "../lib/useSong";
import type { AppSettings, LyricColorMode, LyricStyle } from "../types";

const HIDE_AFTER_MS = 2800;
const STAGE_STYLES = STYLES.filter((s) => s.id !== "off");
const COLOR_MODES = LYRIC_COLORS.filter((c) => c.id !== "custom") as { id: LyricColorMode; label: string }[];

const SHORTCUTS: [keys: string[], action: string][] = [
  [["Space"], "Play or pause"],
  [["←", "→"], "Previous or next song"],
  [["[", "]"], "Sync timing later or earlier"],
  [["S"], "Lyric styles drawer"],
  [["L"], "Light and lyrics popover"],
  [["M"], "Mix mode on or off"],
  [["1", "to", "9", "0"], "Switch lyric style"],
  [["F"], "Next font"],
  [["V"], "Next lyric colour"],
  [["B"], "Auto / Dark / Cover Haze backdrop"],
  [["X"], "Next effect"],
  [["G"], "Edge glow on or off"],
  [["C"], "Chords on or off"],
  [["?"], "Show these shortcuts"],
  [["Esc"], "Close panel or exit full screen"],
  [[OS_TEXT.fullScreenKey], "Open or close full screen"],
];

export function ShortcutList() {
  return (
    <dl className="ui-keys">
      {SHORTCUTS.map(([keys, action]) => (
        <div key={action}>
          <dt>{action}</dt>
          <dd>{keys.map((k) => (k === "to" ? ` ${k} ` : <kbd key={k}>{k}</kbd>))}</dd>
        </div>
      ))}
    </dl>
  );
}

export function StageView({
  view,
  settings,
  patch,
  prefs,
  song,
  glowColors,
  edgeColors,
  onClose,
}: {
  view: AppSettings;
  settings: AppSettings;
  patch: (change: Partial<AppSettings>) => void;
  prefs: StagePrefs;
  song: Song;
  glowColors: string[];
  edgeColors: string[] | null;
  onClose: (next?: "song") => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const dockRef = useRef<HTMLElement>(null);
  const timer = useRef(0);
  const lastVisibleStyle = useRef<Exclude<LyricStyle, "off">>(
    settings.lyricStyle === "off" ? "thread" : settings.lyricStyle,
  );
  const [awake, setAwake] = useState(true);
  const [panel, setPanel] = useState<"styles" | "light" | "keys" | null>(null);
  const [coverBarOpen, setCoverBarOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLeft, setCompareLeft] = useState<"glass" | CanvasCoverMode>("glass");
  const [compareRight, setCompareRight] = useState<"glass" | CanvasCoverMode>("halftone");
  const { player, lines, lyricsKind } = song;
  const { idx, sung, restOpacity } = useSyncedPlayback(
    song.np,
    song.local,
    lines,
    view,
    song.audioLevelRef,
    root,
    song.audioBandsRef,
  );

  if (settings.lyricStyle !== "off") {
    lastVisibleStyle.current = settings.lyricStyle;
  }

  const shouldAutoHide = player.playing && settings.hideControlsPlaying;
  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(timer.current);
    if (!shouldAutoHide) return;
    timer.current = window.setTimeout(function rest() {
      if (root.current?.querySelector(".stage-ui:hover, .stage-ui :focus-visible, .stage-popover, .stage-panel")) {
        timer.current = window.setTimeout(rest, HIDE_AFTER_MS);
      } else {
        setAwake(false);
      }
    }, HIDE_AFTER_MS);
  }, [shouldAutoHide]);

  useEffect(() => {
    wake();
    return () => window.clearTimeout(timer.current);
  }, [wake, panel]);

  const selectStyle = useCallback(
    (style: LyricStyle) => {
      if (style !== "off") lastVisibleStyle.current = style;
      patch({ lyricStyle: style });
    },
    [patch],
  );

  const toggleLyricsHidden = useCallback(
    (hide: boolean) => {
      patch({ lyricStyle: hide ? "off" : lastVisibleStyle.current });
    },
    [patch],
  );

  const shiftSync = useCallback(
    (deltaMs: number) => {
      patch({ syncOffsetMs: Math.max(-5000, Math.min(5000, settings.syncOffsetMs + deltaMs)) });
    },
    [patch, settings.syncOffsetMs],
  );

  useEffect(() => {
    const keys: Record<string, () => void> = {
      f: () => patch({ fontPack: nextId(FONTS, settings.fontPack) }),
      g: () => prefs.setEdgeGlow(!prefs.edgeGlow),
      b: () => patch({ stageBackdropMode: nextId(STAGE_BACKDROPS, settings.stageBackdropMode) }),
      x: () => prefs.setEffect(nextId(EFFECTS, prefs.effect)),
      c: () => prefs.setChords(!prefs.chords),
      m: () => patch({ mixMode: !settings.mixMode }),
      s: () => setPanel((p) => (p === "styles" ? null : "styles")),
      l: () => setPanel((p) => (p === "light" ? null : "light")),
      v: () => patch({ matchCoverColors: true, lyricColorMode: nextId(COLOR_MODES, settings.lyricColorMode) }),
      "[": () => shiftSync(-500),
      "]": () => shiftSync(500),
      "?": () => setPanel((p) => (p === "keys" ? null : "keys")),
      escape: () => (panel ? setPanel(null) : onClose()),
      " ": () => player.act("toggle"),
      arrowleft: () => player.act("prev"),
      arrowright: () => player.act("next"),
    };
    keys.t = keys.v;
    STAGE_STYLES.slice(0, 10).forEach((s, i) => {
      const key = i === 9 ? "0" : String(i + 1);
      keys[key] = () => selectStyle(s.id);
    });

    const onKey = (e: KeyboardEvent) => {
      wake();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      const inControl = (e.target as HTMLElement).closest?.("button, input, summary, label");
      if (inControl && (key === " " || key.startsWith("arrow"))) return;
      if (!keys[key]) return;
      e.preventDefault();
      if (inControl && !panel) (e.target as HTMLElement).blur();
      keys[key]();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const controlsVisible = awake || !shouldAutoHide || panel !== null;
  const activeStyle: LyricStyle =
    settings.lyricStyle === "off" ? "off" : resolveMixStyle(settings.lyricStyle, idx, settings.mixMode);
  const activeStyleLabel =
    settings.lyricStyle === "off"
      ? "Light only"
      : STYLES.find((s) => s.id === activeStyle)?.label ?? "Thread";
  const syncText =
    settings.syncOffsetMs === 0
      ? "sync"
      : `${settings.syncOffsetMs > 0 ? "+" : ""}${(settings.syncOffsetMs / 1000).toFixed(1)}s`;

  const mode = settings.stageBackdropMode;
  const showHaze = Boolean(player.art) && (mode === "haze" || (mode === "auto" && prefs.backdrop === "glass"));
  const showMirror = Boolean(player.art) && mode === "auto" && prefs.backdrop === "mirror";
  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const glass = createGlassSurface(el, {
      preset: "dark",
      cornerRadius: 24,
      opacity: 0.78,
      disabled: view.reduceMotion || settings.gameModeLowGpu,
    });
    return () => glass.destroy();
  }, [view.reduceMotion, settings.gameModeLowGpu]);

  const showCanvasArt =
    Boolean(player.art) &&
    mode === "auto" &&
    (prefs.backdrop === "halftone" ||
      prefs.backdrop === "ascii" ||
      prefs.backdrop === "headliner" ||
      prefs.backdrop === "stitch");

  const vars = {
    ...lyricColorVars(settings, glowColors, idx),
    "--stage-bg-opacity": mode === "haze" ? settings.stageBgOpacity : Math.min(1, settings.stageBgOpacity),
    "--art-blur": `${settings.artBlur}px`,
    "--art-brightness": String(settings.artBrightness),
    "--art-saturate": String(settings.artSaturation),
    "--art-contrast": String(settings.artContrast),
    "--art-vignette": String(settings.artVignette),
    "--art-scale": String(settings.artScale),
    "--art-card-opacity": String(settings.artCardOpacity),
  } as CSSProperties;

  const cardVisible = settings.showCoverCard && Boolean(player.art) && activeStyle !== "vinyl" && activeStyle !== "film";
  const cardSide = settings.artPosition === "behind" && (settings.lyricAlign === "left" || activeStyle === "thread")
    ? "right"
    : settings.artPosition;

  return (
    <div
      ref={root}
      className={`stage-blackout ${lyricColorClass(settings)} backdrop-${mode}${controlsVisible ? " is-awake" : ""}${view.reduceMotion ? " still" : ""}`}
      style={vars}
      onMouseMove={wake}
      onClick={(e) => {
        wake();
        if (panel && e.target === e.currentTarget) setPanel(null);
      }}
    >
      {showHaze && player.art && (
        <div className={`stage-haze-bg${mode === "haze" ? " is-lush" : " is-subtle"}`} aria-hidden="true">
          <div
            className="stage-art-gradient-fill"
            style={{
              background: `radial-gradient(ellipse 80% 80% at 18% 22%, ${glowColors[0]}66, transparent 70%), radial-gradient(ellipse 75% 75% at 84% 78%, ${glowColors[1] ?? glowColors[0]}55, transparent 72%), #050507`,
            }}
          />
          <img className="stage-haze-fill" src={player.art} alt="" />
          <img key={player.art} className="stage-haze-art" src={player.art} alt="" />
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

      {cardVisible && player.art && (
        <div
          className={`stage-glass-panel card-${settings.coverCardStyle} pos-${cardSide}${settings.artSpin && player.playing ? " is-spin" : ""}${player.playing ? " is-playing" : ""}`}
          aria-hidden="true"
        >
          {settings.coverCardStyle === "sleeve" && (
            <div className="sgp-vinyl" aria-hidden="true">
              <div className="sgp-vinyl-label" style={{ backgroundImage: `url("${player.art}")` }}>
                <i />
              </div>
            </div>
          )}
          <div className="sgp-cover">
            <img src={player.art} alt="" />
          </div>
        </div>
      )}

      {prefs.effect !== "none" && (
        <StageEffects
          texture={prefs.effect}
          accent={glowColors[0]}
          active={!view.reduceMotion && !settings.gameModeLowGpu}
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
          restOpacity={Math.max(player.playing ? 1 : 0.45, restOpacity)}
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

      {mode !== "dark" && (
        <div className={`stage-orb-aura${player.playing ? " is-playing" : ""}`} aria-hidden="true" />
      )}

      <div
        className={`stage-canvas${panel === "styles" ? " has-drawer" : ""}${activeStyle === "film" ? " is-film" : ""}${cardVisible && cardSide === "left" ? " has-art-left" : ""}${cardVisible && cardSide === "right" ? " has-art-right" : ""}`}
        onClick={() => {
          if (panel) setPanel(null);
        }}
      >
        {settings.lyricStyle === "off" ? null : lines.length > 0 ? (
          <Lyrics
            lines={lines}
            index={idx}
            sung={sung}
            style={settings.lyricStyle}
            fontPack={settings.fontPack}
            genre={song.genre}
            scale={Math.max(0.6, settings.lyricSize * 1.12)}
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
          <div className="stage-empty" role="status">
            {!player.title ? (
              <>
                <img src="/icon.svg" className="stage-empty-logo" alt="" aria-hidden="true" />
                <h1>
                  Nothing <em>playing</em>
                </h1>
                <p>{OS_TEXT.players}</p>
              </>
            ) : lyricsKind === "loading" ? (
              <>
                <h1>{player.title}</h1>
                <p>Finding lyrics</p>
              </>
            ) : (
              <>
                <h1>{player.title}</h1>
                <p>No lyrics found for this song.</p>
                <Button onClick={() => onClose("song")}>Search for lyrics</Button>
              </>
            )}
          </div>
        )}
      </div>

      {settings.mixMode && settings.lyricStyle !== "off" && (
        <div className="stage-ui stage-mix-pill" aria-live="polite">
          Mix · {activeStyleLabel}
        </div>
      )}

      {prefs.chords && (
        <aside className="stage-chords" aria-label="Guitar chords">
          <Group
            title="Chords"
            action={
              <Button kind="quiet" icon="close" aria-label="Hide chords" onClick={() => prefs.setChords(false)} />
            }
          >
            <ChordsStrip sheet={song.chordSheet} title={player.title} artist={player.artist} compact />
          </Group>
        </aside>
      )}

      {panel === "styles" && (
        <StyleDrawer
          settings={settings}
          patch={patch}
          activeStyle={activeStyle}
          onSelectStyle={selectStyle}
          onClose={() => setPanel(null)}
        />
      )}

      {panel === "light" && (
        <LightPopover
          settings={settings}
          patch={patch}
          prefs={prefs}
          artColors={song.artColors}
          activeStyle={activeStyle}
          onOpenStyles={() => setPanel("styles")}
          onOpenKeys={() => setPanel("keys")}
          onToggleLyricsHidden={toggleLyricsHidden}
          onClose={() => setPanel(null)}
        />
      )}

      {panel === "keys" && (
        <aside className="stage-panel stage-keys-popover" aria-label="Shortcuts">
          <div className="stage-panel-head">
            <h1>Shortcuts</h1>
            <Button kind="quiet" icon="close" aria-label="Close shortcuts" onClick={() => setPanel(null)} />
          </div>
          <ShortcutList />
        </aside>
      )}

      {player.art && coverBarOpen && controlsVisible && !panel && !locked && !compareOpen && (
        <div className="stage-ui cover-style-bar is-stage" role="radiogroup" aria-label="Cover styles">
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
        </div>
      )}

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
          glassDisabled={view.reduceMotion || settings.gameModeLowGpu}
        />
      )}

      {locked && (
        <LockPlayer
          player={player}
          brightness={settings.stageBgOpacity}
          onBrightnessChange={(stageBgOpacity) => patch({ stageBgOpacity })}
          onUnlock={() => setLocked(false)}
          glassDisabled={view.reduceMotion || settings.gameModeLowGpu}
        />
      )}

      <footer ref={dockRef} className="stage-ui stage-dock" aria-label="Playback controls">
        <div className="dock-track">
          <Cover art={player.art} />
          <div className="dock-meta">
            <strong>{player.title || "Nothing playing"}</strong>
            <span>{player.artist || (player.title ? "Unknown artist" : OS_TEXT.players)}</span>
          </div>
        </div>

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
            className={`dock-pill${panel === "styles" ? " is-active" : ""}`}
            aria-expanded={panel === "styles"}
            title="Lyric styles (S)"
            onClick={() => setPanel(panel === "styles" ? null : "styles")}
          >
            <Icon name="lyrics" size={15} />
            <span>{activeStyleLabel}</span>
            {settings.mixMode && settings.lyricStyle !== "off" && <i className="dock-mix-dot" aria-hidden="true" />}
          </button>

          <button
            type="button"
            className={`dock-icon-btn${prefs.chords ? " is-active" : ""}`}
            aria-pressed={prefs.chords}
            aria-label="Toggle guitar chords"
            title="Chords (C)"
            onClick={() => prefs.setChords(!prefs.chords)}
          >
            <Icon name="song" size={16} />
          </button>

          <button
            type="button"
            className={`dock-icon-btn${panel === "light" ? " is-active" : ""}`}
            aria-expanded={panel === "light"}
            aria-label="Light and lyrics"
            title="Light and lyrics (L)"
            onClick={() => setPanel(panel === "light" ? null : "light")}
          >
            <Icon name="settings" size={16} />
          </button>

          <button
            type="button"
            className={`dock-icon-btn${coverBarOpen ? " is-active" : ""}`}
            aria-pressed={coverBarOpen}
            aria-label="Cover styles"
            title="Toggle cover styles bar"
            disabled={!player.art}
            onClick={() => {
              setPanel(null);
              setCoverBarOpen((v) => !v);
            }}
          >
            <Icon name="image" size={16} />
          </button>

          <button
            type="button"
            className={`dock-icon-btn${compareOpen ? " is-active" : ""}`}
            aria-label="Compare cover styles"
            title="Compare cover styles"
            disabled={!player.art}
            onClick={() => setCompareOpen((v) => !v)}
          >
            <Icon name="columns" size={16} />
          </button>

          <button
            type="button"
            className={`dock-icon-btn${locked ? " is-active" : ""}`}
            aria-label="Lock player"
            title="Lock player"
            onClick={() => setLocked(true)}
          >
            <Icon name="lock" size={16} />
          </button>

          <button
            type="button"
            className="dock-icon-btn dock-close"
            aria-label="Close full screen"
            title="Close full screen (Esc)"
            onClick={() => onClose()}
          >
            <Icon name="close" size={16} />
          </button>
        </div>
      </footer>
    </div>
  );
}
