// Sleek floating glass Settings sheet replacing the permanent sidebar dashboard.
// Tabs: Lyrics, Glow, Song, Settings — preserves every Lumos setting and tool.
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { useGlassSurface } from "../lib/liquidGlass";
import type { StagePrefs } from "../lib/options";
import type { Song } from "../lib/useSong";
import type { Updates } from "../lib/useUpdates";
import type { AppSettings, LyricStyle } from "../types";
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
} from "./Look";
import { OverlayXYPad } from "./OverlayXYPad";
import { SettingsPanel } from "./SettingsPanel";
import { SongPanel } from "./SongPanel";
import { WaveformMeter } from "./WaveformMeter";
import { Button, Choice, Group, Icon, Row, Slider, Switch, type IconName } from "./ui";
import { POSITIONS } from "../lib/options";
import { ShortcutList } from "../views/Stage";
import { ColorPicker } from "./ui";

export type SheetTab = "lyrics" | "glow" | "song" | "settings";

const GLOW_ANIM_CARDS: { id: "default" | "beat" | "idle" | "none"; label: string; hint: string; mode: AppSettings["glowMode"]; rotate: boolean; beat: number }[] = [
  { id: "default", label: "Default", hint: "Smooth 3-layer spin", mode: "backlit", rotate: true, beat: 0.9 },
  { id: "beat", label: "Music Sync", hint: "Reacts with each beat", mode: "pulse", rotate: true, beat: 1.3 },
  { id: "idle", label: "Idle", hint: "Slow ambient drift", mode: "aurora", rotate: true, beat: 0.45 },
  { id: "none", label: "None", hint: "Steady soft wash", mode: "cinema", rotate: false, beat: 0 },
];

function currentGlowAnim(s: AppSettings): "default" | "beat" | "idle" | "none" {
  if (!s.rotateGlow && s.beatReact === 0) return "none";
  if (s.glowMode === "pulse") return "beat";
  if (s.glowMode === "aurora") return "idle";
  if (s.glowMode === "cinema" && !s.rotateGlow) return "none";
  return "default";
}

const TABS: readonly { id: SheetTab; label: string; icon: IconName }[] = [
  { id: "lyrics", label: "Lyrics", icon: "lyrics" },
  { id: "glow", label: "Glow", icon: "glow" },
  { id: "song", label: "Song", icon: "song" },
  { id: "settings", label: "Settings", icon: "settings" },
];

function GlassCard({
  children,
  className = "",
  disabled = false,
}: {
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLElement>(null);
  useGlassSurface(ref, { preset: "frosted", cornerRadius: 20, opacity: 0.72, disabled }, true);
  return (
    <section ref={ref} className={`pf-card ${className}`.trim()}>
      {children}
    </section>
  );
}

export function SettingsSheet({
  tab,
  onTab,
  onClose,
  settings,
  view,
  patch,
  saved,
  prefs,
  song,
  glowColors,
  pinned,
  togglePin,
  updates,
  overlayShown,
  onToggleOverlay,
  onOpenGuide,
  theme,
  onToggleTheme,
}: {
  tab: SheetTab;
  onTab: (next: SheetTab) => void;
  onClose: () => void;
  settings: AppSettings;
  view: AppSettings;
  patch: (change: Partial<AppSettings>) => void;
  saved: boolean | null;
  prefs: StagePrefs;
  song: Song;
  glowColors: string[];
  pinned: LyricStyle[];
  togglePin: () => void;
  updates: Updates;
  overlayShown: boolean;
  onToggleOverlay: (visible: boolean) => void;
  onOpenGuide: () => void;
  theme: "dark" | "light";
  onToggleTheme: () => void;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  useGlassSurface(
    sheetRef,
    { preset: "frosted", cornerRadius: 24, opacity: 0.86, disabled: view.reduceMotion || settings.gameModeLowGpu },
    true,
  );
  const look = { settings, patch };
  const isPinned = pinned.includes(settings.lyricStyle);
  const fixedPlace =
    settings.lyricStyle === "thread" || settings.lyricStyle === "constellation" || settings.lyricStyle === "vinyl";
  const lyricsMissing = Boolean(song.player.title) && song.lyricsKind === "none";

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const onTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TABS.findIndex((t) => t.id === tab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onTab(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
    }
  };

  return (
    <div
      className="pf-sheet-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={sheetRef}
        className="pf-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Lumos settings"
      >
        <header className="pf-sheet-head">
          <div className="pf-sheet-tabs" role="tablist" aria-label="Settings sections" onKeyDown={onTabKey}>
            {TABS.map((t) => {
              const selected = tab === t.id;
              return (
                <button
                  key={t.id}
                  id={`sheet-tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`sheet-panel-${t.id}`}
                  tabIndex={selected ? 0 : -1}
                  className={`pf-sheet-tab${selected ? " is-active" : ""}`}
                  onClick={() => onTab(t.id)}
                >
                  <Icon name={t.icon} size={15} />
                  <span>{t.label}</span>
                  {t.id === "song" && lyricsMissing && <i className="pf-tab-dot is-warn" aria-label="No lyrics" />}
                  {t.id === "settings" && updates.available && (
                    <i className="pf-tab-dot is-update" aria-label="Update available" />
                  )}
                </button>
              );
            })}
          </div>
          <Button kind="quiet" icon="close" aria-label="Close settings" onClick={onClose} />
        </header>

        {saved === false && (
          <div className="pf-sheet-alert" role="alert">
            Changes couldn't be saved to disk. Check free space before closing Lumos.
          </div>
        )}

        <div
          id={`sheet-panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`sheet-tab-${tab}`}
          className="pf-sheet-body"
        >
          {tab === "lyrics" && (
            <div className="pf-settings-cards">
              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group
                  title="Style"
                  action={
                    <Button kind="quiet" aria-pressed={isPinned} onClick={togglePin}>
                      <Icon name="pin" size={14} filled={isPinned} />
                      {isPinned ? "Pinned first" : "Pin"}
                    </Button>
                  }
                >
                  <StyleChoice {...look} pinned={pinned} />
                  <MixModeSwitch {...look} />
                </Group>
              </GlassCard>

              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group title="Font & Scale">
                  <FontChoice {...look} />
                  <SizeSlider {...look} />
                  <LyricAlignChoice {...look} />
                </Group>
              </GlassCard>

              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group title="Colour">
                  <LyricColorChoice {...look} />
                </Group>
              </GlassCard>

              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group title="Overlay Position">
                  <Row
                    label={fixedPlace ? "Set by the style" : POSITIONS.find((p) => p.id === settings.lyricPosition)?.label}
                    hint={
                      fixedPlace
                        ? "Thread, Stars and Vinyl always use their own place."
                        : "Where the overlay puts lyrics on your screen."
                    }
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
              </GlassCard>
            </div>
          )}

          {tab === "glow" && (
            <div className="pf-settings-cards">
              <GlassCard className="pf-card-meter" disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <WaveformMeter
                  audioBandsRef={song.audioBandsRef}
                  accent={glowColors[0]}
                  accent2={glowColors[1]}
                  active={!view.reduceMotion && !settings.gameModeLowGpu && song.player.playing}
                />
              </GlassCard>

              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group title="Gradient & Animation">
                  <div className="glow-card-row">
                    <span className="glow-card-label">Gradient colors</span>
                    <div className="glow-seg" role="radiogroup" aria-label="Gradient color count">
                      <button
                        type="button"
                        role="radio"
                        aria-checked={settings.glowSingleColor}
                        className={`glow-seg-btn${settings.glowSingleColor ? " is-active" : ""}`}
                        onClick={() => patch({ glowSingleColor: true })}
                      >
                        1 Color
                      </button>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={!settings.glowSingleColor}
                        className={`glow-seg-btn${!settings.glowSingleColor ? " is-active" : ""}`}
                        onClick={() => patch({ glowSingleColor: false })}
                      >
                        2 Colors
                      </button>
                    </div>
                  </div>

                  <div className="glow-anim-grid" role="radiogroup" aria-label="Glow animation style">
                    {GLOW_ANIM_CARDS.map((a) => {
                      const active = currentGlowAnim(settings) === a.id;
                      return (
                        <button
                          key={a.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`glow-anim-card${active ? " is-active" : ""}`}
                          onClick={() => patch({ glowMode: a.mode, rotateGlow: a.rotate, beatReact: a.beat })}
                        >
                          <span className={`glow-anim-swatch is-${a.id}`} aria-hidden="true" />
                          <strong>{a.label}</strong>
                          <small>{a.hint}</small>
                        </button>
                      );
                    })}
                  </div>

                  <details className="fine-tune">
                    <summary>All 7 lighting engines</summary>
                    <div className="fine-tune-body">
                      <GlowModeChoice {...look} />
                    </div>
                  </details>
                </Group>
              </GlassCard>

              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group title="Override Album Color">
                  <Switch
                    label="Override album cover colors"
                    hint="Use your own primary & secondary edge wash colors instead of extracting from the cover."
                    checked={settings.customRim}
                    onChange={(customRim) => patch({ customRim })}
                  />
                  <div className="glow-mix-preview" aria-hidden="true">
                    <span
                      style={{
                        flexGrow: settings.glowPrimaryWeight,
                        background: settings.customRim ? settings.rimPrimary : glowColors[0],
                      }}
                    >
                      Primary {settings.glowPrimaryWeight}%
                    </span>
                    {!settings.glowSingleColor && (
                      <span
                        style={{
                          flexGrow: 100 - settings.glowPrimaryWeight,
                          background: settings.customRim ? settings.rimSecondary : glowColors[1],
                        }}
                      >
                        Secondary {100 - settings.glowPrimaryWeight}%
                      </span>
                    )}
                  </div>
                  {settings.customRim ? (
                    <>
                      <div className="ui-colors glow-override-wheels">
                        <ColorPicker
                          label={`Primary (${settings.glowPrimaryWeight}%)`}
                          value={settings.rimPrimary}
                          onChange={(rimPrimary) => patch({ rimPrimary })}
                        />
                        {!settings.glowSingleColor && (
                          <ColorPicker
                            label={`Secondary (${100 - settings.glowPrimaryWeight}%)`}
                            value={settings.rimSecondary}
                            onChange={(rimSecondary) => patch({ rimSecondary })}
                          />
                        )}
                        <ColorPicker
                          label="Rim highlight"
                          value={settings.rimAccent}
                          onChange={(rimAccent) => patch({ rimAccent })}
                        />
                      </div>
                      {!settings.glowSingleColor && (
                        <Slider
                          label="Primary / Secondary balance"
                          min={20}
                          max={80}
                          step={5}
                          value={settings.glowPrimaryWeight}
                          text={`${settings.glowPrimaryWeight}/${100 - settings.glowPrimaryWeight}`}
                          onChange={(glowPrimaryWeight) => patch({ glowPrimaryWeight })}
                        />
                      )}
                    </>
                  ) : (
                    <PaletteChoice {...look} artColors={song.artColors} />
                  )}
                </Group>
              </GlassCard>

              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group title="Thickness & Glow">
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
                    label="Thickness"
                    min={4}
                    max={32}
                    step={1}
                    value={settings.glowSize}
                    text={String(settings.glowSize)}
                    onChange={(glowSize) => patch({ glowSize })}
                  />
                  <Slider
                    label="Edge bar opacity"
                    hint="Keeps the sharp border subtle (20% default) so the soft wash breathes naturally."
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.edgeBarOpacity}
                    text={`${Math.round(settings.edgeBarOpacity * 100)}%`}
                    onChange={(edgeBarOpacity) => patch({ edgeBarOpacity })}
                  />
                  <Switch
                    label="Move colours around the edge"
                    checked={settings.rotateGlow}
                    onChange={(rotateGlow) => patch({ rotateGlow })}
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
              </GlassCard>

              <GlassCard disabled={view.reduceMotion || settings.gameModeLowGpu}>
                <Group title="Stage & Backdrop">
                  <BackdropModeChoice {...look} />
                  <Switch
                    label="Hide controls while playing"
                    checked={settings.hideControlsPlaying}
                    onChange={(hideControlsPlaying) => patch({ hideControlsPlaying })}
                  />
                </Group>
                <div className="pf-nested-groups">
                  <BackdropGroups {...look} prefs={prefs} />
                </div>
                <details className="fine-tune">
                  <summary>Full-screen shortcuts</summary>
                  <div className="fine-tune-body">
                    <ShortcutList />
                  </div>
                </details>
              </GlassCard>
            </div>
          )}

          {tab === "song" && (
            <div className="pf-song-wrap">
              <SongPanel {...{ song, settings, patch }} chords={prefs.chords} setChords={prefs.setChords} />
            </div>
          )}

          {tab === "settings" && (
            <SettingsPanel
              {...{ settings, patch, updates }}
              overlayShown={overlayShown}
              onToggleOverlay={(visible) => onToggleOverlay(visible)}
              onOpenGuide={onOpenGuide}
              theme={theme}
              onToggleTheme={onToggleTheme}
            />
          )}
        </div>
      </div>
    </div>
  );
}
