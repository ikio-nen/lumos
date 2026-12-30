// Every choice the Controls window and full-screen lyrics offer.
import { useCallback, useState } from "react";
import type { StageTexture } from "../components/StageEffects";
import type {
  AppSettings,
  ArtPosition,
  CoverCardStyle,
  FontPack,
  GlowMode,
  GlowPreset,
  LyricAlign,
  LyricColorMode,
  LyricStyle,
  StageBackdropMode,
} from "../types";
import { PRESETS } from "./palette";

export type Option<T extends string> = { id: T; label: string; hint?: string };

export const STYLES: Option<LyricStyle>[] = [
  { id: "thread", label: "Thread", hint: "The song as a conversation" },
  { id: "sing", label: "Sing", hint: "One big line that fills in" },
  { id: "poster", label: "Poster", hint: "Every line as a gig poster" },
  { id: "flash", label: "Flash", hint: "One word at a time" },
  { id: "neon", label: "Neon", hint: "Tubes that buzz on" },
  { id: "vinyl", label: "Vinyl", hint: "A record spinning beside it" },
  { id: "scroll", label: "Scroll", hint: "Whole song gliding past" },
  { id: "cutout", label: "Cutout", hint: "Magazine scraps stuck on" },
  { id: "film", label: "Film", hint: "Letterbox, grain & subtitles" },
  { id: "drop", label: "Drop", hint: "Words fall in and bounce" },
  { id: "monolith", label: "Monolith", hint: "Rising wall of lines" },
  { id: "constellation", label: "Stars", hint: "Words on a star map" },
  { id: "stack", label: "Stack", hint: "Tilted word cards" },
  { id: "convo", label: "Convo", hint: "DM chat bubbles" },
  { id: "visual", label: "Visual", hint: "Fisheye words & icons" },
  { id: "magnetic-rose", label: "Rose", hint: "Dot rose parts from cursor" },
  { id: "record", label: "Record", hint: "Spinning dot vinyl" },
  { id: "wall", label: "Wall", hint: "Rising song wall" },
  { id: "butter", label: "Butter", hint: "Gliding sheen & icons" },
  { id: "codestyle", label: "Code", hint: "Typed monospace & cursor" },
  { id: "off", label: "Off", hint: "Glow only" },
];

export const MIX_STYLES: Exclude<LyricStyle, "off">[] = [
  "thread",
  "sing",
  "poster",
  "flash",
  "neon",
  "vinyl",
  "scroll",
  "cutout",
  "film",
  "drop",
];

/** Deterministically rotates through lyric styles every few lines when Mix Mode is active. */
export function resolveMixStyle(
  base: LyricStyle,
  index: number,
  mixMode: boolean,
  linesPerStyle = 4,
): LyricStyle {
  if (!mixMode || base === "off" || index < 0) return base;
  const startIdx = Math.max(0, MIX_STYLES.indexOf(base as Exclude<LyricStyle, "off">));
  const bucket = Math.floor(index / Math.max(1, linesPerStyle));
  return MIX_STYLES[(startIdx + bucket) % MIX_STYLES.length];
}

export const GLOW_PRESETS: Option<GlowPreset>[] = [
  { id: "thin", label: "Thin" },
  { id: "medium", label: "Medium" },
  { id: "thick", label: "Thick" },
];

export const STAGE_BACKDROPS: Option<StageBackdropMode>[] = [
  { id: "auto", label: "Auto" },
  { id: "dark", label: "Dark" },
  { id: "haze", label: "Cover Haze" },
];

export const LYRIC_ALIGNS: Option<LyricAlign>[] = [
  { id: "left", label: "Left" },
  { id: "center", label: "Center" },
];

export const FONTS: Option<FontPack>[] = [
  { id: "auto", label: "Auto", hint: "Fits the song's genre" },
  { id: "calm", label: "Manrope", hint: "Any song" },
  { id: "poster", label: "Anton", hint: "Big hooks" },
  { id: "mono", label: "JetBrains Mono", hint: "Typed out" },
  { id: "serif", label: "Instrument Serif", hint: "Classical, jazz, blues" },
  { id: "round", label: "Nunito", hint: "Children's music" },
  { id: "bebas", label: "Bebas Neue", hint: "Hip-hop, rap" },
  { id: "montserrat", label: "Montserrat", hint: "Pop" },
  { id: "poppins", label: "Poppins", hint: "Indie, lo-fi, chill" },
  { id: "grotesk", label: "Space Grotesk", hint: "Electronic, dance" },
  { id: "righteous", label: "Righteous", hint: "Funk, soul, disco, R&B" },
  { id: "caveat", label: "Caveat", hint: "Country, folk" },
  { id: "dela", label: "Dela Gothic One", hint: "Trap, experimental" },
  { id: "marker", label: "Permanent Marker", hint: "Rock, punk" },
  { id: "dmsans", label: "DM Sans", hint: "Ambient, new age" },
  { id: "sacramento", label: "Sacramento", hint: "Holiday, lounge" },
  { id: "oswald", label: "Oswald", hint: "Metal" },
];

/** "custom" is not a mode of its own: it means the lyrics stop following the cover. */
export const LYRIC_COLORS: Option<LyricColorMode | "custom">[] = [
  { id: "tint", label: "Tinted" },
  { id: "white", label: "White" },
  { id: "gradient", label: "Gradient" },
  { id: "cycle", label: "Change per line" },
  { id: "prism", label: "Rainbow" },
  { id: "custom", label: "Custom" },
];

export const PALETTES: Option<string>[] = [
  ...Object.keys(PRESETS).map((id) => ({
    id,
    label: id === "from the art" ? "Album cover" : id[0].toUpperCase() + id.slice(1),
  })),
  { id: "custom", label: "Custom" },
];

export type Backdrop = "glass" | "mirror" | "halftone" | "ascii" | "headliner" | "stitch" | "off";
export const BACKDROPS: Option<Backdrop>[] = [
  { id: "glass", label: "Original", hint: "Blurred cover" },
  { id: "mirror", label: "Mirror", hint: "Cover fills the screen" },
  { id: "halftone", label: "Microdots", hint: "Halftone dot matrix" },
  { id: "ascii", label: "Codestyle", hint: "Monospace code grid" },
  { id: "headliner", label: "Headliner", hint: "Editorial poster type" },
  { id: "stitch", label: "Stitch", hint: "Woven cross-stitch" },
  { id: "off", label: "Black", hint: "No artwork" },
];

export const COVER_CARD_STYLES: Option<CoverCardStyle>[] = [
  { id: "rounded", label: "Glass" },
  { id: "square", label: "Jacket" },
  { id: "circle", label: "Disc" },
  { id: "sleeve", label: "Vinyl sleeve" },
  { id: "frameless", label: "Bare" },
];

export const ART_POSITIONS: Option<ArtPosition>[] = [
  { id: "behind", label: "Behind" },
  { id: "left", label: "Left" },
  { id: "right", label: "Right" },
];

export const GLOW_MODES: Option<GlowMode>[] = [
  { id: "backlit", label: "Backlit", hint: "3-layer glowing ring" },
  { id: "aurora", label: "Aurora", hint: "Flowing waves" },
  { id: "classic", label: "Orbit", hint: "Thin moving rim" },
  { id: "pulse", label: "Pulse", hint: "Kicks on beat" },
  { id: "spectrum", label: "Edges", hint: "Bass & treble bars" },
  { id: "prism", label: "Prism", hint: "Liquid shimmer" },
  { id: "cinema", label: "Halo", hint: "Wide soft glow" },
];

export const EFFECTS: Option<StageTexture>[] = [
  { id: "none", label: "None" },
  { id: "rain", label: "Rain" },
  { id: "dust", label: "Dust" },
  { id: "fireflies", label: "Fireflies" },
  { id: "snow", label: "Snow" },
  { id: "stars", label: "Starfield" },
  { id: "vinyl", label: "Vinyl" },
  { id: "grain", label: "Film grain" },
  { id: "aurora", label: "Aurora" },
  { id: "scanlines", label: "Scan lines" },
];

export const POSITIONS: Option<AppSettings["lyricPosition"]>[] = [
  { id: "top-left", label: "Top left" },
  { id: "top", label: "Top" },
  { id: "top-right", label: "Top right" },
  { id: "left", label: "Left" },
  { id: "center", label: "Center" },
  { id: "right", label: "Right" },
  { id: "bottom-left", label: "Bottom left" },
  { id: "bottom", label: "Bottom" },
  { id: "bottom-right", label: "Bottom right" },
];

export const nextId = <T extends string>(options: Option<T>[], current: T): T =>
  options[(options.findIndex((o) => o.id === current) + 1) % options.length].id;

/** A choice only the Controls window needs, remembered on this computer. */
function useStored<T extends string>(key: string, options: { id: T }[], fallback: T) {
  const [value, setValue] = useState<T>(() => {
    const saved = localStorage.getItem(key);
    return options.find((o) => o.id === saved)?.id ?? fallback;
  });
  const store = useCallback(
    (next: T) => {
      setValue(next);
      localStorage.setItem(key, next);
    },
    [key],
  );
  return [value, store] as const;
}

const ON_OFF: { id: "0" | "1" }[] = [{ id: "0" }, { id: "1" }];

export function useStagePrefs() {
  const [backdrop, setBackdrop] = useStored("lumos:stageBgMode", BACKDROPS, "glass");
  const [effect, setEffect] = useStored("lumos:stageTexture", EFFECTS, "rain");
  const [edgeGlow, setEdgeGlow] = useStored("lumos:stageGlow", ON_OFF, "1");
  const [chords, setChords] = useStored("lumos:showChords", ON_OFF, "0");
  return {
    backdrop,
    setBackdrop,
    effect,
    setEffect,
    edgeGlow: edgeGlow === "1",
    setEdgeGlow: (on: boolean) => setEdgeGlow(on ? "1" : "0"),
    chords: chords === "1",
    setChords: (on: boolean) => setChords(on ? "1" : "0"),
  };
}
export type StagePrefs = ReturnType<typeof useStagePrefs>;
