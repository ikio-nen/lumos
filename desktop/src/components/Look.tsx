// Appearance choices shared by the Controls window and the full-screen Appearance panel.
import { BACKDROPS, EFFECTS, FONTS, GLOW_MODES, LYRIC_COLORS, PALETTES, STYLES, type StagePrefs } from "../lib/options";
import { PRESETS } from "../lib/palette";
import type { AppSettings, LyricStyle } from "../types";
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

export function BackdropGroups({ settings, patch, prefs }: Props & { prefs: StagePrefs }) {
  return (
    <>
      <Group title="Background">
        <Choice label="Background" look="tiles is-wide" options={BACKDROPS} value={prefs.backdrop} onChange={prefs.setBackdrop} />
        <Slider
          label="Artwork opacity"
          min={0}
          max={1}
          step={0.02}
          disabled={prefs.backdrop === "off"}
          value={settings.stageBgOpacity}
          text={percent(settings.stageBgOpacity)}
          onChange={(stageBgOpacity) => patch({ stageBgOpacity })}
        />
      </Group>
      <Group title="Effect">
        <Choice label="Effect" options={EFFECTS} value={prefs.effect} onChange={prefs.setEffect} />
        <Switch label="Edge glow" checked={prefs.edgeGlow} onChange={prefs.setEdgeGlow} />
        <Switch label="Guitar chords" checked={prefs.chords} onChange={prefs.setChords} />
      </Group>
    </>
  );
}
