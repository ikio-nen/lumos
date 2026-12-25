// Turns the colour settings into what the glow and the lyrics need. Overlay and full screen share it.
import type { CSSProperties } from "react";
import type { AppSettings } from "../types";
import { PRESETS } from "./palette.ts";

export function glowFor(s: AppSettings, artColors: string[] | null, artEdges: string[] | null) {
  if (s.customRim) return { glowColors: [s.rimPrimary, s.rimSecondary, s.rimAccent || "#f4f2ee"], edgeColors: null };
  if (s.palette === "from the art" && artColors?.length) {
    // A plain cover can give fewer than three colours.
    const [a, b = a, rim = "#e8d8f5"] = artColors;
    return { glowColors: [a, b, rim], edgeColors: artEdges };
  }
  // "From the art" has no colours of its own, so use Velvet until the cover's are ready.
  const preset = PRESETS[s.palette];
  return { glowColors: preset?.length ? preset : PRESETS.velvet, edgeColors: null };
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
