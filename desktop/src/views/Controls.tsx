// The Controls window: sidebar, one section at a time, and the player bar.
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  BackdropGroups,
  BackdropModeChoice,
  FontChoice,
  GlowModeChoice,
  GlowPresetChoice,
  LyricAlignChoice,
  LyricColorChoice,
  MixModeSwitch,
  PaletteChoice,
  SizeSlider,
  StyleChoice,
} from "../components/Look";
import { Cover, PlayButtons, Progress } from "../components/Player";
import { OverlayXYPad } from "../components/OverlayXYPad";
import { Preview } from "../components/Preview";
import { SettingsPanel } from "../components/SettingsPanel";
import { SongPanel } from "../components/SongPanel";
import { WaveformMeter } from "../components/WaveformMeter";
import { Button, Choice, Group, Icon, Row, Slider, Switch, type IconName } from "../components/ui";
import { WelcomeTour, type TourSection } from "../components/WelcomeTour";
import { glowFor } from "../lib/colors";
import { POSITIONS, useStagePrefs } from "../lib/options";
import { OS_TEXT, PLATFORM } from "../lib/platform";
import { SAMPLE_ART, SAMPLE_COLORS, SAMPLE_DURATION, SAMPLE_LINES } from "../lib/sampleTrack";
import { useSettings } from "../lib/useSettings";
import { useSong } from "../lib/useSong";
import { useUpdates } from "../lib/useUpdates";
import { legacyPrefs, type LyricStyle } from "../types";
import { ShortcutList, StageView } from "./Stage";

const SECTIONS = [
  { id: "lyrics", label: "Lyrics", icon: "lyrics" },
  { id: "glow", label: "Glow", icon: "glow" },
  { id: "fullscreen", label: "Full screen", icon: "fullscreen" },
  { id: "song", label: "Song", icon: "song" },
  { id: "settings", label: "Settings", icon: "settings" },
] as const satisfies readonly { id: string; label: string; icon: IconName }[];
type Section = (typeof SECTIONS)[number]["id"];

function savedPins(): LyricStyle[] {
  try {
    return JSON.parse(localStorage.getItem("lumos:pinnedStyles") ?? "[]") as LyricStyle[];
  } catch {
    return [];
  }
}

export function ControlsView() {
  const { settings, view, patch, saved } = useSettings();
  const prefs = useStagePrefs();
  const { setChords } = prefs;
  const song = useSong(settings, patch, () => setChords(true));
  const updates = useUpdates(settings.portalUrl);
  const [section, setSection] = useState<Section>("lyrics");
  const [pinned, setPinned] = useState(savedPins);
  const [overlayShown, setOverlayShown] = useState(true);
  const [fullScreen, setFullScreen] = useState(false);
  const [sampleOn, setSampleOn] = useState(false);
  const [samplePlaying, setSamplePlaying] = useState(true);
  const [samplePos, setSamplePos] = useState(0);
  const [tourStep, setTourStep] = useState<number | null>(() => {
    try {
      return localStorage.getItem("lumos:tourDone") === "1" ? null : 0;
    } catch {
      return null;
    }
  });
  const overlayBefore = useRef(true);

  const finishTour = useCallback(() => {
    setTourStep(null);
    try {
      localStorage.setItem("lumos:tourDone", "1");
    } catch {}
  }, []);

  const stepTour = useCallback((next: number, target?: TourSection) => {
    setTourStep(next);
    if (target) setSection(target);
  }, []);

  useEffect(() => {
    // The window starts hidden, so nobody sees it blank.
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

  // The old copy goes only once the new one is on disk.
  useEffect(() => {
    if (!saved) return;
    localStorage.removeItem("lumos:rotateGlow");
    localStorage.removeItem("lumos:lyricColorMode");
  }, [saved]);

  const goFullScreen = useCallback(
    async (on: boolean, next?: Section) => {
      // Hide the overlay meanwhile, or the lyrics would show twice.
      if (on) overlayBefore.current = overlayShown;
      if (on || overlayBefore.current) void invoke("set_overlay_visible", { visible: !on }).catch(() => {});
      setFullScreen(on);
      if (next) setSection(next);
      await getCurrentWindow().setFullscreen(on).catch(() => {});
    },
    [overlayShown],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "F11" && !(PLATFORM === "macos" && e.metaKey && e.key === "Enter")) return;
      e.preventDefault();
      void goFullScreen(!fullScreen);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullScreen, goFullScreen]);

  // Someone can also leave full screen with the system's own button.
  // ponytail: on Linux isFullscreen() only knows what Lumos itself asked for, so there this never fires.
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
  const activeSong = usingSample
    ? {
        ...song,
        player: samplePlayer,
        lines: SAMPLE_LINES,
        lyricsKind: "words" as const,
        artColors: SAMPLE_COLORS,
        artEdges: null,
      }
    : song;
  const { glowColors: baseGlowColors, edgeColors } = glowFor(
    settings,
    usingSample ? SAMPLE_COLORS : song.artColors,
    usingSample ? null : song.artEdges,
  );
  const glowColors =
    usingSample && settings.palette === "from the art" && !settings.customRim ? SAMPLE_COLORS : baseGlowColors;
  const theme = {
    "--c-a": glowColors[0],
    "--c-b": glowColors[1],
    "--c-rim": glowColors[2],
  } as CSSProperties;

  const look = { settings, patch };
  const isPinned = pinned.includes(settings.lyricStyle);
  const togglePin = () => {
    const next = isPinned ? pinned.filter((id) => id !== settings.lyricStyle) : [...pinned, settings.lyricStyle];
    setPinned(next);
    localStorage.setItem("lumos:pinnedStyles", JSON.stringify(next));
  };
  const fixedPlace =
    settings.lyricStyle === "thread" || settings.lyricStyle === "constellation" || settings.lyricStyle === "vinyl";
  const lyricsMissing = Boolean(player.title) && song.lyricsKind === "none";
  const title = SECTIONS.find((s) => s.id === section)!.label;

  return (
    <>
      {/* Stays in place in both views, so a local song keeps playing. */}
      <audio {...song.audio} hidden />
      {fullScreen ? (
        <StageView
          view={view}
          settings={settings}
          patch={patch}
          prefs={prefs}
          song={activeSong}
          glowColors={glowColors}
          edgeColors={edgeColors}
          onClose={(next) => void goFullScreen(false, next)}
        />
      ) : (
        <div className={`controls${view.reduceMotion ? " still" : ""}`} style={theme}>
          <aside className="side">
            <div className="side-brand">
              <img src="/icon.svg" className="side-logo" alt="" />
              <span>
                Lumos <em>{OS_TEXT.name}</em>
              </span>
            </div>
            <nav aria-label="Sections">
              {SECTIONS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-current={section === s.id ? "page" : undefined}
                  onClick={() => setSection(s.id)}
                >
                  <Icon name={s.icon} />
                  {s.label}
                  {s.id === "song" && lyricsMissing && <small>No lyrics</small>}
                </button>
              ))}
            </nav>
            {updates.available && (
              <Button className="side-update" onClick={() => setSection("settings")}>
                Update to {updates.latest}
              </Button>
            )}
            <button
              type="button"
              className="side-guide"
              onClick={() => {
                setSection("lyrics");
                setTourStep(0);
              }}
            >
              <Icon name="help" size={15} />
              Quick guide
            </button>
            <Button
              className="side-sample"
              kind={usingSample ? "plain" : "primary"}
              onClick={() => {
                if (usingSample) {
                  setSampleOn(false);
                } else {
                  setSamplePos(0);
                  setSamplePlaying(true);
                  setSampleOn(true);
                }
              }}
            >
              {usingSample ? "Stop sample" : "Try sample"}
            </Button>
            <Switch
              label="Show overlay"
              checked={overlayShown}
              onChange={(visible) => {
                setOverlayShown(visible);
                void invoke("set_overlay_visible", { visible }).catch(() => {});
              }}
            />
          </aside>

          <main key={section} aria-label={title}>
            <h1>{title}</h1>
            {saved === false && (
              <p className="lead" role="alert">
                Your changes couldn't be saved and will be lost when Lumos closes. Check that your disk isn't full.
              </p>
            )}
            {(section === "lyrics" || section === "glow") && (
              <Preview
                settings={view}
                glowColors={glowColors}
                artUrl={player.art}
                genre={song.genre}
                overlayShown={overlayShown}
              />
            )}

            {section === "lyrics" && (
              <div className="bento">
                <Group
                  title="Style"
                  action={
                    <Button kind="quiet" aria-pressed={isPinned} onClick={togglePin}>
                      <Icon name="pin" size={15} filled={isPinned} />
                      {isPinned ? "Pinned first" : "Pin this style"}
                    </Button>
                  }
                >
                  <StyleChoice {...look} pinned={pinned} />
                  <MixModeSwitch {...look} />
                </Group>
                <div className="bento-stack">
                  <Group title="Font">
                    <FontChoice {...look} />
                    <SizeSlider {...look} />
                    <LyricAlignChoice {...look} />
                  </Group>
                  <Group title="Colour">
                    <LyricColorChoice {...look} />
                  </Group>
                  <Group title="Position">
                    <Row
                      label={fixedPlace ? "Set by the style" : POSITIONS.find((p) => p.id === settings.lyricPosition)?.label}
                      hint={fixedPlace ? "Thread, Stars and Vinyl always use their own place." : "Where the overlay puts lyrics on your screen."}
                    >
                      <fieldset className="ui-bare" disabled={fixedPlace}>
                        <Choice
                          label="Lyric position"
                          look="grid"
                          options={POSITIONS}
                          value={settings.lyricPosition}
                          onChange={(lyricPosition) => patch({ lyricPosition })}
                        />
                      </fieldset>
                    </Row>
                    <OverlayXYPad
                      x={settings.lyricOffsetX}
                      y={settings.lyricOffsetY}
                      onChange={(next) => patch(next)}
                    />
                  </Group>
                </div>
              </div>
            )}

            {section === "glow" && (
              <>
                <WaveformMeter
                  audioBandsRef={song.audioBandsRef}
                  accent={glowColors[0]}
                  accent2={glowColors[1]}
                  active={!view.reduceMotion}
                />
                <div className="bento">
                <div className="bento-stack">
                  <Group title="Lighting style">
                    <GlowModeChoice {...look} />
                  </Group>
                  <Group title="Colour">
                    <PaletteChoice {...look} artColors={song.artColors} />
                  </Group>
                </div>
                <Group title="Brightness & motion">
                  <GlowPresetChoice {...look} />
                  <Slider
                    label="Brightness"
                    min={0.2}
                    max={1}
                    step={0.05}
                    value={settings.opacity}
                    text={`${Math.round(settings.opacity * 100)}%`}
                    onChange={(opacity) => patch({ opacity })}
                  />
                  <Slider
                    label="Edge bar opacity"
                    hint="Keeps the sharp border subtle in full mode (20% default) so the soft wash breathes without a solid frame."
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.edgeBarOpacity}
                    text={`${Math.round(settings.edgeBarOpacity * 100)}%`}
                    onChange={(edgeBarOpacity) => patch({ edgeBarOpacity })}
                  />
                  <Slider
                    label="Thickness"
                    min={4}
                    max={32}
                    step={1}
                    value={settings.glowSize}
                    text={String(settings.glowSize)}
                    onChange={(glowSize) => patch({ glowSize })}
                  />
                  <Switch
                    label="Move colours around the edge"
                    checked={settings.rotateGlow}
                    onChange={(rotateGlow) => patch({ rotateGlow })}
                  />
                  <Switch
                    label="Low memory mode"
                    checked={settings.gameModeLowGpu}
                    onChange={(gameModeLowGpu) => patch({ gameModeLowGpu })}
                  />
                  <details className="fine-tune">
                    <summary>Fine-tune lighting</summary>
                    <div className="fine-tune-body">
                      <Slider
                        label="Edge reach"
                        min={0.6}
                        max={1.8}
                        step={0.05}
                        value={settings.glowSpread}
                        text={`${Math.round(settings.glowSpread * 100)}%`}
                        onChange={(glowSpread) => patch({ glowSpread })}
                      />
                      <Slider
                        label="Motion speed"
                        min={0.25}
                        max={2.5}
                        step={0.05}
                        value={settings.motionSpeed}
                        text={`${settings.motionSpeed.toFixed(1)}×`}
                        onChange={(motionSpeed) => patch({ motionSpeed })}
                      />
                      <Slider
                        label="Beat reactivity"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={settings.beatReact}
                        text={`${Math.round(settings.beatReact * 100)}%`}
                        onChange={(beatReact) => patch({ beatReact })}
                      />
                      <Switch
                        label="Corner light pools"
                        checked={settings.cornerGlow}
                        onChange={(cornerGlow) => patch({ cornerGlow })}
                      />
                      <Switch
                        label="Keep a faint glow when music stops"
                        checked={settings.ambientIdle}
                        onChange={(ambientIdle) => patch({ ambientIdle })}
                      />
                    </div>
                  </details>
                </Group>
              </div>
              </>
            )}

            {section === "fullscreen" && (
              <>
                <p className="lead">
                  Lyrics and artwork fill the screen, and everything else gets out of the way. Style, font and colour come
                  from Lyrics and Glow.
                </p>
                <div className="bento">
                  <div className="bento-stack">
                    <Group title="Stage feel">
                      <BackdropModeChoice {...look} />
                      <Switch
                        label="Hide controls while playing"
                        checked={settings.hideControlsPlaying}
                        onChange={(hideControlsPlaying) => patch({ hideControlsPlaying })}
                      />
                    </Group>
                    <BackdropGroups {...look} prefs={prefs} />
                  </div>
                  <Group title="Shortcuts in full screen">
                    <ShortcutList />
                  </Group>
                </div>
              </>
            )}

            {section === "song" && (
              <SongPanel {...{ song, settings, patch }} chords={prefs.chords} setChords={prefs.setChords} />
            )}
            {section === "settings" && <SettingsPanel {...{ settings, patch, updates }} />}
          </main>

          <footer className="player">
            <div className="player-song">
              <Cover art={player.art} />
              <div>
                <strong title={player.title}>{player.title || "Nothing playing"}</strong>
                <span>{player.title ? player.artist || "Unknown artist" : "Start a song in any player"}</span>
              </div>
            </div>
            <PlayButtons player={player} />
            <Progress player={player} />
            <Button kind="primary" icon="fullscreen" title={OS_TEXT.fullScreenKey} onClick={() => void goFullScreen(true)}>
              Full screen
            </Button>
          </footer>
          {tourStep !== null && (
            <WelcomeTour
              step={tourStep}
              onStep={stepTour}
              onFinish={finishTour}
              glowMode={settings.glowMode}
              onPickGlowMode={(glowMode) => patch({ glowMode })}
              onShowOverlay={() => {
                setOverlayShown(true);
                void invoke("set_overlay_visible", { visible: true }).catch(() => {});
              }}
            />
          )}
        </div>
      )}
    </>
  );
}
