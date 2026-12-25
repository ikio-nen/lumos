// Full-screen lyrics. Controls fade in when the mouse moves and leave the lyrics alone otherwise.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ArtCanvasBackdrop } from "../components/ArtCanvasBackdrop";
import { ChordsStrip } from "../components/ChordsPanel";
import { Glow } from "../components/Glow";
import { BackdropGroups, FontChoice, GlowModeChoice, LyricColorChoice, PaletteChoice, SizeSlider, StyleChoice } from "../components/Look";
import { Lyrics } from "../components/Lyrics";
import { Cover, PlayButtons, Progress, Timing } from "../components/Player";
import { StageEffects } from "../components/StageEffects";
import { Button, Group } from "../components/ui";
import { lyricColorClass, lyricColorVars } from "../lib/colors";
import { BACKDROPS, EFFECTS, FONTS, LYRIC_COLORS, STYLES, nextId, type StagePrefs } from "../lib/options";
import { OS_TEXT } from "../lib/platform";
import { useSyncedPlayback } from "../lib/playback";
import type { Song } from "../lib/useSong";
import type { AppSettings, LyricColorMode, LyricStyle } from "../types";

const HIDE_AFTER_MS = 2600;
const STAGE_STYLES = STYLES.filter((s) => s.id !== "off");
const COLOR_MODES = LYRIC_COLORS.filter((c) => c.id !== "custom") as { id: LyricColorMode; label: string }[];

const SHORTCUTS: [keys: string[], action: string][] = [
  [["Space"], "Play or pause"],
  [["←", "→"], "Previous or next song"],
  [["1", "to", "7"], "Lyric style"],
  [["F"], "Next font"],
  [["V"], "Next lyric colour"],
  [["B"], "Next background"],
  [["X"], "Next effect"],
  [["G"], "Edge glow on or off"],
  [["C"], "Chords on or off"],
  [["?"], "Show these shortcuts"],
  [["Esc"], "Close full screen"],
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
  const timer = useRef(0);
  const [awake, setAwake] = useState(true);
  const [panel, setPanel] = useState<"look" | "keys" | null>(null);
  const { player, lines, lyricsKind } = song;
  const { idx, sung, wordProgress, restOpacity } = useSyncedPlayback(
    song.np,
    song.local,
    lines,
    view,
    song.audioLevelRef,
    root,
    song.audioBandsRef,
  );

  const wake = useCallback(() => {
    setAwake(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(function rest() {
      // Never take controls away from someone who is using them.
      if (root.current?.querySelector(".stage-ui:hover, .stage-ui :focus-visible, .stage-panel")) {
        timer.current = window.setTimeout(rest, HIDE_AFTER_MS);
      } else setAwake(false);
    }, HIDE_AFTER_MS);
  }, []);
  useEffect(() => {
    wake();
    return () => window.clearTimeout(timer.current);
  }, [wake]);

  useEffect(() => {
    const keys: Record<string, () => void> = {
      f: () => patch({ fontPack: nextId(FONTS, settings.fontPack) }),
      g: () => prefs.setEdgeGlow(!prefs.edgeGlow),
      b: () => prefs.setBackdrop(nextId(BACKDROPS, prefs.backdrop)),
      x: () => prefs.setEffect(nextId(EFFECTS, prefs.effect)),
      c: () => prefs.setChords(!prefs.chords),
      v: () => patch({ matchCoverColors: true, lyricColorMode: nextId(COLOR_MODES, settings.lyricColorMode) }),
      "?": () => setPanel((p) => (p === "keys" ? null : "keys")),
      escape: () => (panel ? setPanel(null) : onClose()),
      " ": () => player.act("toggle"),
      arrowleft: () => player.act("prev"),
      arrowright: () => player.act("next"),
    };
    keys.t = keys.v;
    STAGE_STYLES.forEach((s, i) => (keys[i + 1] = () => patch({ lyricStyle: s.id as LyricStyle })));

    const onKey = (e: KeyboardEvent) => {
      wake();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      // Space and arrows belong to a focused button or slider first.
      const inControl = (e.target as HTMLElement).closest?.("button, input");
      if (inControl && (key === " " || key.startsWith("arrow"))) return;
      if (!keys[key]) return;
      e.preventDefault();
      // A button clicked earlier would otherwise hold the controls on screen.
      if (inControl && !panel) (e.target as HTMLElement).blur();
      keys[key]();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const style: LyricStyle = settings.lyricStyle === "off" ? "sing" : settings.lyricStyle;
  const look = { settings, patch };
  const vars = {
    ...lyricColorVars(settings, glowColors, idx),
    "--stage-bg-opacity": settings.stageBgOpacity,
  } as CSSProperties;

  return (
    <div
      ref={root}
      className={`stage-blackout ${lyricColorClass(settings)}${awake ? " is-awake" : ""}${view.reduceMotion ? " still" : ""}`}
      style={vars}
      onMouseMove={wake}
      onClick={wake}
    >
      {player.art && prefs.backdrop === "glass" && (
        <>
          <div className="stage-bg-art" aria-hidden="true">
            <img key={player.art} src={player.art} alt="" />
            <div className="stage-bg-scrim" />
          </div>
          <div className={`stage-glass-panel${style === "thread" ? " is-right" : ""}`} aria-hidden="true">
            <img src={player.art} alt="" />
          </div>
        </>
      )}
      {player.art && prefs.backdrop === "mirror" && (
        <div className="stage-mirror-bg" aria-hidden="true">
          <img className="m-side m-left" src={player.art} alt="" />
          <img className="m-center" src={player.art} alt="" />
          <img className="m-side m-right" src={player.art} alt="" />
          <div className="stage-mirror-scrim" />
        </div>
      )}
      {player.art && (prefs.backdrop === "halftone" || prefs.backdrop === "ascii") && (
        <ArtCanvasBackdrop
          src={player.art}
          mode={prefs.backdrop}
          accentA={glowColors[0]}
          accentB={glowColors[1]}
          opacity={settings.stageBgOpacity}
        />
      )}
      <StageEffects
        texture={prefs.effect}
        accent={glowColors[0]}
        active={!view.reduceMotion && !settings.gameModeLowGpu}
        audioBandsRef={song.audioBandsRef}
      />
      {prefs.edgeGlow && (
        <Glow
          colors={glowColors}
          edgeColors={edgeColors}
          size={settings.glowSize}
          power={settings.glowPower}
          opacity={settings.opacity}
          restOpacity={Math.max(player.playing ? 1 : 0.4, restOpacity)}
          lowGpu={settings.gameModeLowGpu}
          reduceMotion={view.reduceMotion}
          rotate={settings.rotateGlow}
          mode={settings.glowMode}
          motionSpeed={settings.motionSpeed}
          spread={settings.glowSpread}
          beatReact={settings.beatReact}
          cornerGlow={settings.cornerGlow}
        />
      )}
      <div className={`stage-orb-aura${player.playing ? " is-playing" : ""}`} aria-hidden="true" />

      <div className="stage-canvas">
        {lines.length > 0 ? (
          <Lyrics
            lines={lines}
            index={idx}
            sung={sung}
            wordProgress={wordProgress}
            style={style}
            fontPack={settings.fontPack}
            genre={song.genre}
            scale={Math.max(1, settings.lyricSize * 1.15)}
            position={style === "thread" ? "bottom" : "center"}
            accent={settings.matchCoverColors ? glowColors[0] : settings.lyricColorHighlight}
          />
        ) : (
          <div className="stage-empty" role="status">
            {!player.title ? (
              <>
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

      <header className="stage-ui stage-top">
        {player.title ? (
          <div className="player-song">
            <Cover art={player.art} />
            <div>
              <strong>{player.title}</strong>
              <span>{player.artist || "Unknown artist"}</span>
            </div>
          </div>
        ) : (
          <span />
        )}
        <div className="stage-actions">
          <Button
            kind="quiet"
            icon="help"
            aria-label="Shortcuts"
            title="Shortcuts (?)"
            aria-expanded={panel === "keys"}
            onClick={() => setPanel(panel === "keys" ? null : "keys")}
          />
          <Button icon="close" title="Esc" onClick={() => onClose()}>
            Close
          </Button>
        </div>
      </header>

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

      {panel && (
        <aside className="stage-panel" aria-label={panel === "look" ? "Appearance" : "Shortcuts"}>
          <div className="stage-panel-head">
            <h1>{panel === "look" ? "Appearance" : "Shortcuts"}</h1>
            <Button kind="quiet" icon="close" aria-label="Close panel" onClick={() => setPanel(null)} />
          </div>
          {panel === "keys" ? (
            <ShortcutList />
          ) : (
            <>
              <Group title="Style">
                <StyleChoice {...look} fullScreen />
              </Group>
              <Group title="Font">
                <FontChoice {...look} />
                <SizeSlider {...look} />
              </Group>
              <Group title="Lyric colour">
                <LyricColorChoice {...look} />
              </Group>
              <Group title="Glow">
                <GlowModeChoice {...look} />
                <PaletteChoice {...look} artColors={song.artColors} />
              </Group>
              <BackdropGroups {...look} prefs={prefs} />
            </>
          )}
        </aside>
      )}

      <footer className="stage-ui stage-bar">
        <PlayButtons player={player} />
        <Progress player={player} />
        <Timing offsetMs={settings.syncOffsetMs} onChange={(syncOffsetMs) => patch({ syncOffsetMs })} />
        <Button
          icon="settings"
          aria-expanded={panel === "look"}
          onClick={() => setPanel(panel === "look" ? null : "look")}
        >
          Appearance
        </Button>
      </footer>
    </div>
  );
}
