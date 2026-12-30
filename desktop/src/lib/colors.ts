// Turns the colour settings into what the glow and the lyrics need. Overlay and full screen share it.
import type { CSSProperties } from "react";
import type { AppSettings } from "../types";
import { PRESETS } from "./palette.ts";

export function glowFor(s: AppSettings, artColors: string[] | null, artEdges: string[] | null) {
  const single = Boolean(s.glowSingleColor);
  if (s.customRim) {
    const p = s.rimPrimary;
    const sec = single ? p : s.rimSecondary;
    return { glowColors: [p, sec, s.rimAccent || "#f4f2ee"], edgeColors: null };
  }
  if (s.palette === "from the art" && artColors?.length) {
    // A plain cover can give fewer than three colours.
    const [a, b = a, rim = "#e8d8f5"] = artColors;
    return { glowColors: [a, single ? a : b, rim], edgeColors: single ? [a, a, a, a] : artEdges };
  }
  // "From the art" has no colours of its own, so use Velvet until the cover's are ready.
  const preset = PRESETS[s.palette];
  const base = preset?.length ? preset : PRESETS.velvet;
  return { glowColors: single ? [base[0], base[0], base[2]] : base, edgeColors: null };
}

export const lyricColorClass = (s: AppSettings) =>
  s.matchCoverColors ? `lcm-${s.lyricColorMode}` : "custom-lyric-colors";

export function lyricColorVars(s: AppSettings, glow: string[], line: number): CSSProperties {
  const cycle = [glow[0], glow[1], glow[2], "#7ec8ff", "#ff9e7d", "#8ef0c0"];
  return {
    "--c-a": glow[0],
    "--c-b": glow[1],
    "--c-rim": glow[2],
    "--lyric-cycle": cycle[Math.max(0, line) % cycle.length],
    "--lyric-text-override": s.lyricColorText,
    "--lyric-secondary-override": s.lyricColorSecondary,
  } as CSSProperties;
}
