// Which lyric font suits a song when Font is set to Auto.
import type { FontPack, LyricStyle } from "../types";

export type LyricFont = Exclude<FontPack, "auto">;

/** First match wins, so narrow genres stand above the broad ones that contain them ("Trap" before "Hip-Hop/Rap"). */
const GENRE_FONTS: [RegExp, LyricFont][] = [
  [/\btrap\b|\bdrill\b|experimental|avant|phonk/, "dela"],
  [/metal/, "oswald"],
  [/child|\bkids\b|lullab/, "round"],
  [/holiday|christmas|easy listening|lounge/, "sacramento"],
  [/ambient|new age|meditation/, "dmsans"],
  [/hip.?hop|\brap\b/, "bebas"],
  [/\bindie\b|alternative|lo-?fi|\bchill/, "poppins"],
  [/\br ?& ?b\b|\brnb\b|rhythm and blues|soul|funk|disco/, "righteous"],
  [/rock|punk|grunge/, "marker"],
  [/electro|\bdance\b|house|techno|trance|dubstep|\bedm\b|synth|drum ?('n'|n|&|and) ?bass/, "grotesk"],
  [/classical|jazz|blues|soundtrack|score|opera/, "serif"],
  [/country|folk|songwriter|americana|bluegrass|acoustic/, "caveat"],
  [/pop|latin|reggaeton|bollywood|indian|punjabi/, "montserrat"],
];

export function fontFor(style: LyricStyle, pack: FontPack, genre?: string | null): LyricFont {
  if (pack !== "auto") return pack;
  const name = genre?.toLowerCase();
  const match = name && GENRE_FONTS.find(([pattern]) => pattern.test(name));
  if (match) return match[1];
  if (style === "poster") return "poster";
  if (style === "thread") return "mono";
  return "calm";
}
