// Offline guitar chord dictionary, ChordPro parser, and browser search links.
// Zero scraping, zero external API calls at runtime.

export type ChordShape = {
  /** 6 strings from low E (6th) to high e (1st). -1 = mute (x), 0 = open (o), >0 = fret number. */
  frets: [number, number, number, number, number, number];
  /** Starting fret shown at the top of the diagram (1 for open chords). */
  baseFret?: number;
  /** Optional barre fret relative to baseFret. */
  barre?: number;
};

export const CHORD_DB: Record<string, ChordShape> = {
  C: { frets: [-1, 3, 2, 0, 1, 0] },
  Cm: { frets: [-1, 3, 5, 5, 4, 3], baseFret: 3, barre: 1 },
  C7: { frets: [-1, 3, 2, 3, 1, 0] },
  Cmaj7: { frets: [-1, 3, 2, 0, 0, 0] },
  Cadd9: { frets: [-1, 3, 2, 0, 3, 0] },
  "C#m": { frets: [-1, 4, 6, 6, 5, 4], baseFret: 4, barre: 1 },
  D: { frets: [-1, -1, 0, 2, 3, 2] },
  Dm: { frets: [-1, -1, 0, 2, 3, 1] },
  D7: { frets: [-1, -1, 0, 2, 1, 2] },
  Dm7: { frets: [-1, -1, 0, 2, 1, 1] },
  Dsus4: { frets: [-1, -1, 0, 2, 3, 3] },
  Dsus2: { frets: [-1, -1, 0, 2, 3, 0] },
  E: { frets: [0, 2, 2, 1, 0, 0] },
  Em: { frets: [0, 2, 2, 0, 0, 0] },
  E7: { frets: [0, 2, 0, 1, 0, 0] },
  Em7: { frets: [0, 2, 2, 0, 3, 0] },
  Esus4: { frets: [0, 2, 2, 2, 0, 0] },
  Eb: { frets: [-1, -1, 1, 3, 4, 3] },
  F: { frets: [1, 3, 3, 2, 1, 1], baseFret: 1, barre: 1 },
  Fm: { frets: [1, 3, 3, 1, 1, 1], baseFret: 1, barre: 1 },
  Fmaj7: { frets: [-1, -1, 3, 2, 1, 0] },
  "F#m": { frets: [2, 4, 4, 2, 2, 2], baseFret: 2, barre: 1 },
  G: { frets: [3, 2, 0, 0, 0, 3] },
  Gm: { frets: [3, 5, 5, 3, 3, 3], baseFret: 3, barre: 1 },
  G7: { frets: [3, 2, 0, 0, 0, 1] },
  Gmaj7: { frets: [3, 2, 0, 0, 0, 2] },
  "G#m": { frets: [4, 6, 6, 4, 4, 4], baseFret: 4, barre: 1 },
  A: { frets: [-1, 0, 2, 2, 2, 0] },
  Am: { frets: [-1, 0, 2, 2, 1, 0] },
  A7: { frets: [-1, 0, 2, 0, 2, 0] },
  Am7: { frets: [-1, 0, 2, 0, 1, 0] },
  Asus4: { frets: [-1, 0, 2, 2, 3, 0] },
  Asus2: { frets: [-1, 0, 2, 2, 0, 0] },
  B: { frets: [-1, 2, 4, 4, 4, 2], baseFret: 2, barre: 1 },
  Bm: { frets: [-1, 2, 4, 4, 3, 2], baseFret: 2, barre: 1 },
  B7: { frets: [-1, 2, 1, 2, 0, 2] },
  Bb: { frets: [-1, 1, 3, 3, 3, 1], baseFret: 1, barre: 1 },
};

const CHORD_TOKEN = /^[A-G][#b]?(?:maj|min|m|dim|aug|sus|add)?\d*(?:\/[A-G][#b]?)?$/;

export function isChordName(raw: string): boolean {
  return CHORD_TOKEN.test(raw.trim());
}

export function normalizeChordKey(raw: string): string {
  const base = raw.trim().split("/")[0];
  if (CHORD_DB[base]) return base;
  // Simplify extended chord to its closest playable shape
  const simplified = base.replace(/(?:9|11|13)$/, "7");
  if (CHORD_DB[simplified]) return simplified;
  const triad = base.match(/^([A-G][#b]?m?)/)?.[1];
  if (triad && CHORD_DB[triad]) return triad;
  return base;
}

export type ParsedChordSheet = {
  /** Unique chord names in order of first appearance. */
  chords: string[];
  /** Cleaned preview lines preserving inline chord positions. */
  lines: { raw: string; segments: { chord?: string; text: string }[] }[];
};

/** Parse ChordPro text (e.g. "[Am]Today is gonna be the [F]day") or chord-only lines into unique chords + segments. */
export function parseChordPro(src: string): ParsedChordSheet {
  const seen = new Set<string>();
  const chords: string[] = [];
  const lines: ParsedChordSheet["lines"] = [];

  for (const rawLine of src.replace(/\r/g, "").split("\n")) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^\{.*\}$/.test(trimmed)) continue;
    // Strip leading LRC timestamp if present
    const stripped = trimmed.replace(/^(\[\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?\])+/, "").trim();
    if (!stripped) continue;

    if (stripped.includes("[") && stripped.includes("]")) {
      const segments: { chord?: string; text: string }[] = [];
      const parts = stripped.split(/(\[[^\]]+\])/);
      let pendingChord: string | undefined;
      for (const part of parts) {
        if (part.startsWith("[") && part.endsWith("]")) {
          const inner = part.slice(1, -1).trim();
          if (isChordName(inner)) {
            if (pendingChord) segments.push({ chord: pendingChord, text: "  " });
            pendingChord = inner;
            if (!seen.has(inner)) {
              seen.add(inner);
              chords.push(inner);
            }
          }
        } else if (part.length > 0) {
          segments.push({ chord: pendingChord, text: part });
          pendingChord = undefined;
        }
      }
      if (pendingChord) segments.push({ chord: pendingChord, text: "" });
      lines.push({ raw: stripped, segments });
      continue;
    }

    // Space-separated chord-only line (e.g. "Am   G   F   C")
    const tokens = stripped.split(/\s+/);
    if (tokens.length > 0 && tokens.every((t) => isChordName(t))) {
      for (const t of tokens) {
        if (!seen.has(t)) {
          seen.add(t);
          chords.push(t);
        }
      }
      lines.push({
        raw: stripped,
        segments: tokens.map((t) => ({ chord: t, text: "  " })),
      });
    } else {
      lines.push({ raw: stripped, segments: [{ text: stripped }] });
    }
  }

  return { chords, lines };
}

export function chordSearchUrl(
  provider: "ug" | "songsterr" | "google",
  title: string,
  artist: string,
): string {
  const q = encodeURIComponent(`${title} ${artist}`.trim());
  if (provider === "ug") {
    return `https://www.ultimate-guitar.com/search.php?search_type=title&value=${q}`;
  }
  if (provider === "songsterr") {
    return `https://www.songsterr.com/?pattern=${q}`;
  }
  return `https://www.google.com/search?q=${encodeURIComponent(`${title} ${artist} guitar chords`.trim())}`;
}
