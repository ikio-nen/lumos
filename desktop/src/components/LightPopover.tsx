// Minimal "Light and lyrics" popover matching backlit's calm dark-room controls.
import { BACKDROPS, FONTS, GLOW_PRESETS, LYRIC_ALIGNS, STYLES, type StagePrefs } from "../lib/options";
import { GLOW_PRESET_SIZES, type AppSettings, type FontPack, type LyricStyle } from "../types";
import { BackdropGroups, FontChoice, GlowModeChoice, LyricColorChoice, PaletteChoice } from "./Look";
import { Button, Choice, Group, Icon, Slider, Switch } from "./ui";

export function LightPopover({
  settings,
  patch,
  prefs,
  artColors,
  activeStyle,
  onOpenStyles,
  onOpenKeys,
  onToggleLyricsHidden,
  onClose,
}: {
  settings: AppSettings;
  patch: (change: Partial<AppSettings>) => void;
  prefs: StagePrefs;
  artColors: string[] | null;
  activeStyle: LyricStyle;
  onOpenStyles: () => void;
  onOpenKeys: () => void;
  onToggleLyricsHidden: (hide: boolean) => void;
  onClose: () => void;
}) {
  const look = { settings, patch };
  const lyricsHidden = settings.lyricStyle === "off";
  const brightness = Math.max(0.2, Math.min(1, settings.opacity));
  const activeLabel = STYLES.find((s) => s.id === activeStyle)?.label ?? "Thread";

  return (
    <aside className="stage-popover stage-light-popover" aria-label="Light and lyrics">
      <div className="lp-head">
        <h2>Light and lyrics</h2>
        <Button kind="quiet" icon="close" aria-label="Close light and lyrics" onClick={onClose} />
      </div>

      <div className="lp-section">
        <span className="lp-eyebrow">Cover style</span>
        <div className="lp-cover-pills" role="radiogroup" aria-label="Cover style">
          {BACKDROPS.map((b) => (
            <button
              key={b.id}
              type="button"
              role="radio"
              aria-checked={prefs.backdrop === b.id}
              className={`lp-cover-pill${prefs.backdrop === b.id ? " is-active" : ""}`}
              onClick={() => prefs.setBackdrop(b.id)}
              title={b.hint}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>

      <div className="lp-section">
        <span className="lp-eyebrow">Glow size</span>
        <Choice
          label="Glow size"
          options={GLOW_PRESETS}
          value={settings.glowPreset}
          onChange={(glowPreset) => patch({ glowPreset, glowSize: GLOW_PRESET_SIZES[glowPreset] })}
        />
      </div>

      <div className="lp-slider">
        <Slider
          label="Brightness"
          min={0.2}
          max={1}
          step={0.05}
          value={brightness}
          text={`${Math.round(brightness * 100)}%`}
          onChange={(opacity) => patch({ opacity })}
        />
        <Slider
          label="Cover art"
          min={0}
          max={1}
          step={0.02}
          value={settings.stageBgOpacity}
          text={`${Math.round(settings.stageBgOpacity * 100)}%`}
          onChange={(stageBgOpacity) => patch({ stageBgOpacity })}
        />
      </div>

      <div className="lp-section">
        <span className="lp-eyebrow">Lyrics font</span>
        <select
          className="ui-select lp-font-select"
          aria-label="Lyrics font"
          value={settings.fontPack}
          onChange={(e) => patch({ fontPack: e.target.value as FontPack })}
        >
          {FONTS.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}{f.hint ? ` — ${f.hint}` : ""}
            </option>
          ))}
        </select>
      </div>

      <button type="button" className="lp-styles-btn" onClick={onOpenStyles}>
        <span className="lp-styles-meta">
          <Icon name="lyrics" size={16} />
          <span>
            <strong>Styles</strong>
            <small>
              {lyricsHidden ? "Hidden (light only)" : activeLabel}
              {!lyricsHidden && settings.mixMode ? " · Mix on" : ""}
            </small>
          </span>
        </span>
        <span className="lp-chevron" aria-hidden="true">
          Change ›
        </span>
      </button>

      <div className="lp-toggles">
        <Switch
          label="Hide lyrics, light only"
          checked={lyricsHidden}
          onChange={onToggleLyricsHidden}
        />

        <div className="lp-align-row">
          <span>Align</span>
          <Choice
            label="Lyric alignment"
            options={LYRIC_ALIGNS}
            value={settings.lyricAlign}
            onChange={(lyricAlign) => patch({ lyricAlign })}
          />
        </div>

        <Switch
          label="Hide controls while playing"
          checked={settings.hideControlsPlaying}
          onChange={(hideControlsPlaying) => patch({ hideControlsPlaying })}
        />
      </div>

      <details className="lp-more">
        <summary>More appearance options</summary>
        <div className="lp-more-body">
          <Group title="Glow mode & palette">
            <GlowModeChoice {...look} />
            <PaletteChoice {...look} artColors={artColors} />
          </Group>
          <Group title="Font & colour">
            <FontChoice {...look} />
            <LyricColorChoice {...look} />
          </Group>
          <BackdropGroups {...look} prefs={prefs} />
          <div className="lp-keys-row">
            <Button kind="quiet" icon="help" onClick={onOpenKeys}>
              Keyboard shortcuts
            </Button>
          </div>
        </div>
      </details>
    </aside>
  );
}
