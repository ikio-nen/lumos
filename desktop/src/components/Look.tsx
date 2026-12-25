// Appearance choices shared by the Controls window and the full-screen Appearance panel.
import {
  ART_POSITIONS,
  BACKDROPS,
  COVER_CARD_STYLES,
  EFFECTS,
  FONTS,
  GLOW_MODES,
  GLOW_PRESETS,
  LYRIC_ALIGNS,
  LYRIC_COLORS,
  PALETTES,
  STAGE_BACKDROPS,
  STYLES,
  type StagePrefs,
} from "../lib/options";
import { PRESETS } from "../lib/palette";
import { GLOW_PRESET_SIZES, type AppSettings, type LyricStyle } from "../types";
import { Choice, ColorPicker, Group, Icon, Slider, Switch } from "./ui";

type Props = { settings: AppSettings; patch: (change: Partial<AppSettings>) => void };

const percent = (n: number) => `${Math.round(n * 100)}%`;

export function StyleChoice({ settings, patch, pinned = [], fullScreen }: Props & { pinned?: LyricStyle[]; fullScreen?: boolean }) {
  const options = STYLES.filter((s) => !fullScreen || s.id !== "off").sort(
    (a, b) => Number(pinned.includes(b.id)) - Number(pinned.includes(a.id)),
  );
  return (
    <Choice
      label="Lyric style"
      look="tiles"
      options={options}
      value={fullScreen && settings.lyricStyle === "off" ? "sing" : settings.lyricStyle}
      onChange={(lyricStyle) => patch({ lyricStyle })}
      render={(o) => pinned.includes(o.id) && <Icon name="pin" size={13} filled />}
    />
  );
}

export function FontChoice({ settings, patch }: Props) {
  return (
    <Choice
      label="Font"
      look="tiles is-wide"
      options={FONTS}
      value={settings.fontPack}
      onChange={(fontPack) => patch({ fontPack })}
      render={(o) => <b className={`ui-font-sample fp-${o.id === "auto" ? "calm" : o.id}`}>Aa</b>}
    />
  );
}

export function SizeSlider({ settings, patch }: Props) {
  return (
    <Slider
      label="Size"
      min={0.6}
      max={1.5}
      step={0.05}
      value={settings.lyricSize}
      text={percent(settings.lyricSize)}
      onChange={(lyricSize) => patch({ lyricSize })}
    />
  );
}

export function LyricColorChoice({ settings, patch }: Props) {
  return (
    <>
      <Choice
        label="Lyric colour"
        options={LYRIC_COLORS}
        value={settings.matchCoverColors ? settings.lyricColorMode : "custom"}
        onChange={(id) =>
          patch(id === "custom" ? { matchCoverColors: false } : { matchCoverColors: true, lyricColorMode: id })
        }
      />
      {!settings.matchCoverColors && (
        <div className="ui-colors">
          <ColorPicker label="Sung" value={settings.lyricColorText} onChange={(c) => patch({ lyricColorText: c })} />
          <ColorPicker
            label="Current word"
            value={settings.lyricColorHighlight}
            onChange={(c) => patch({ lyricColorHighlight: c })}
          />
          <ColorPicker
            label="Coming next"
            value={settings.lyricColorSecondary}
            onChange={(c) => patch({ lyricColorSecondary: c })}
          />
        </div>
      )}
    </>
  );
}

export function GlowModeChoice({ settings, patch }: Props) {
  return (
    <Choice
      label="Lighting style"
      look="tiles is-wide"
      options={GLOW_MODES}
      value={settings.glowMode}
      onChange={(glowMode) => patch({ glowMode })}
    />
  );
}

export function PaletteChoice({ settings, patch, artColors }: Props & { artColors: string[] | null }) {
  const swatch = (id: string) => {
    if (id === "custom") return [settings.rimPrimary, settings.rimSecondary];
    return PRESETS[id]?.length ? PRESETS[id] : (artColors ?? PRESETS.velvet);
  };
  return (
    <>
      <Choice
        label="Glow colour"
        options={PALETTES}
        value={settings.customRim ? "custom" : settings.palette}
        onChange={(id) => patch(id === "custom" ? { customRim: true } : { customRim: false, palette: id })}
        render={(o) => {
          const [a, b] = swatch(o.id);
          return <i className="ui-swatch" style={{ background: `linear-gradient(135deg, ${a}, ${b ?? a})` }} />;
        }}
      />
      {settings.customRim && (
        <div className="ui-colors">
          <ColorPicker label="First colour" value={settings.rimPrimary} onChange={(c) => patch({ rimPrimary: c })} />
          <ColorPicker label="Second colour" value={settings.rimSecondary} onChange={(c) => patch({ rimSecondary: c })} />
          <ColorPicker label="Rim highlight" value={settings.rimAccent} onChange={(c) => patch({ rimAccent: c })} />
        </div>
      )}
    </>
  );
}

export function GlowPresetChoice({ settings, patch }: Props) {
  return (
    <Choice
      label="Glow size"
      options={GLOW_PRESETS}
      value={settings.glowPreset}
      onChange={(glowPreset) => patch({ glowPreset, glowSize: GLOW_PRESET_SIZES[glowPreset] })}
    />
  );
}

export function MixModeSwitch({ settings, patch }: Props) {
  return (
    <Switch
      label="Mix: a new style every few lines"
      checked={settings.mixMode}
      onChange={(mixMode) => patch({ mixMode })}
    />
  );
}

export function LyricAlignChoice({ settings, patch }: Props) {
  return (
    <Choice
      label="Alignment"
      options={LYRIC_ALIGNS}
      value={settings.lyricAlign}
      onChange={(lyricAlign) => patch({ lyricAlign })}
    />
  );
}

export function BackdropModeChoice({ settings, patch }: Props) {
  return (
    <Choice
      label="Stage backdrop"
      options={STAGE_BACKDROPS}
      value={settings.stageBackdropMode}
      onChange={(stageBackdropMode) => patch({ stageBackdropMode })}
    />
  );
}

export function BackdropGroups({ settings, patch, prefs }: Props & { prefs: StagePrefs }) {
  const artDisabled = prefs.backdrop === "off" && settings.stageBackdropMode !== "haze";
  return (
    <>
      <Group title="Album art & background">
        <Choice label="Background" look="tiles is-wide" options={BACKDROPS} value={prefs.backdrop} onChange={prefs.setBackdrop} />
        <Slider
          label="Artwork opacity"
          min={0}
          max={1}
          step={0.02}
          disabled={artDisabled}
          value={settings.stageBgOpacity}
          text={percent(settings.stageBgOpacity)}
          onChange={(stageBgOpacity) => patch({ stageBgOpacity })}
        />
        <Slider
          label="Artwork blur"
          min={0}
          max={80}
          step={2}
          disabled={artDisabled}
          value={settings.artBlur}
          text={`${Math.round(settings.artBlur)}px`}
          onChange={(artBlur) => patch({ artBlur })}
        />
        <Slider
          label="Artwork brightness"
          min={0.1}
          max={1.2}
          step={0.05}
          disabled={artDisabled}
          value={settings.artBrightness}
          text={percent(settings.artBrightness)}
          onChange={(artBrightness) => patch({ artBrightness })}
        />
        <Slider
          label="Artwork colour"
          min={0.5}
          max={2.2}
          step={0.05}
          disabled={artDisabled}
          value={settings.artSaturation}
          text={percent(settings.artSaturation)}
          onChange={(artSaturation) => patch({ artSaturation })}
        />
        <Slider
          label="Artwork contrast"
          min={0.6}
          max={1.6}
          step={0.05}
          disabled={artDisabled}
          value={settings.artContrast}
          text={percent(settings.artContrast)}
          onChange={(artContrast) => patch({ artContrast })}
        />
        <Slider
          label="Edge vignette"
          min={0}
          max={1}
          step={0.05}
          disabled={artDisabled}
          value={settings.artVignette}
          text={percent(settings.artVignette)}
          onChange={(artVignette) => patch({ artVignette })}
        />
      </Group>
      <Group title="Floating cover card">
        <Switch
          label="Show cover card in full screen"
          checked={settings.showCoverCard}
          onChange={(showCoverCard) => patch({ showCoverCard })}
        />
        {settings.showCoverCard && (
          <>
            <Choice
              label="Card style"
              options={COVER_CARD_STYLES}
              value={settings.coverCardStyle}
              onChange={(coverCardStyle) => patch({ coverCardStyle })}
            />
            <Choice
              label="Card position"
              options={ART_POSITIONS}
              value={settings.artPosition}
              onChange={(artPosition) => patch({ artPosition })}
            />
            <Slider
              label="Card size"
              min={0.5}
              max={1.8}
              step={0.05}
              value={settings.artScale}
              text={percent(settings.artScale)}
              onChange={(artScale) => patch({ artScale })}
            />
            <Slider
              label="Card opacity"
              min={0.15}
              max={1}
              step={0.05}
              value={settings.artCardOpacity}
              text={percent(settings.artCardOpacity)}
              onChange={(artCardOpacity) => patch({ artCardOpacity })}
            />
            <Switch
              label="Spin cover while playing"
              checked={settings.artSpin}
              onChange={(artSpin) => patch({ artSpin })}
            />
          </>
        )}
      </Group>
      <Group title="Effect">
        <Choice label="Effect" options={EFFECTS} value={prefs.effect} onChange={prefs.setEffect} />
        <Switch label="Edge glow" checked={prefs.edgeGlow} onChange={prefs.setEdgeGlow} />
        <Switch label="Guitar chords" checked={prefs.chords} onChange={prefs.setChords} />
      </Group>
    </>
  );
}
