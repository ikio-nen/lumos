// Original local word-to-icon matcher for Visual/Fisheye and Butter lyric styles.
// Zero external CDN or runtime fetches; every glyph is crisp inline SVG or Unicode.

export type WordIconSpec = {
  id: string;
  color: string;
  paths: string[]; // SVG path/shape specs drawn in a 24x24 viewBox
};

const ICON_DEFS: Record<string, WordIconSpec> = {
  star: {
    id: "star",
    color: "#f7c948",
    paths: ["M12 2.5l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.04l-5.7 2.99 1.09-6.34L2.78 9.2l6.37-.93L12 2.5z"],
  },
  water: {
    id: "water",
    color: "#56c2ff",
    paths: [
      "M3 9c2.5-2.5 4.5-2.5 7 0s4.5 2.5 7 0 2.5-1.5 4-1.5",
      "M3 15c2.5-2.5 4.5-2.5 7 0s4.5 2.5 7 0 2.5-1.5 4-1.5",
    ],
  },
  speaker: {
    id: "speaker",
    color: "#e2e8f0",
    paths: [
      "M4 9.5h4l5-4v13l-5-4H4z",
      "M16.5 8.5a5 5 0 0 1 0 7",
      "M19 6a8.5 8.5 0 0 1 0 12",
    ],
  },
  moon: {
    id: "moon",
    color: "#e5d4ff",
    paths: ["M18.5 14.5A7.5 7.5 0 0 1 9.5 5.5a7.5 7.5 0 1 0 9 9z"],
  },
  knife: {
    id: "knife",
    color: "#cbd5e1",
    paths: ["M19.5 3.5L8.5 14.5l3 3L19.5 3.5z", "M5 20l4.5-4.5"],
  },
  fire: {
    id: "fire",
    color: "#ff7a3d",
    paths: ["M12.5 3c1.5 3.2 5.5 5.4 5.5 10.2A6 6 0 1 1 6 13.2c0-2.6 1.5-4.8 3-6.2.2 1.8 1.2 2.8 2.2 3-.6-2.4-.2-5 1.3-7z"],
  },
  heart: {
    id: "heart",
    color: "#ff5c8d",
    paths: ["M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 6.8 4.5 4.5 0 0 1 19.5 10C19.5 15.4 12 20 12 20z"],
  },
  bolt: {
    id: "bolt",
    color: "#fde047",
    paths: ["M13.5 2L5 13h6l-1.5 9L19 10h-6l.5-8z"],
  },
  sun: {
    id: "sun",
    color: "#fbbf24",
    paths: [
      "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
      "M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4",
    ],
  },
  music: {
    id: "music",
    color: "#c084fc",
    paths: ["M9 18V6l10-2v12", "M6 18a3 3 0 1 0 6 0 3 3 0 0 0-6 0z", "M16 16a3 3 0 1 0 6 0 3 3 0 0 0-6 0z"],
  },
  crown: {
    id: "crown",
    color: "#f59e0b",
    paths: ["M3 18l1.5-10 4.5 4L12 6l3 6 4.5-4L21 18H3z"],
  },
  eye: {
    id: "eye",
    color: "#a5f3fc",
    paths: ["M2.5 12S6.5 6 12 6s9.5 6 9.5 6-4 6-9.5 6-9.5-6-9.5-6z", "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
  },
  rain: {
    id: "rain",
    color: "#7dd3fc",
    paths: ["M7 15h10a4 4 0 0 0 .5-7.97A5.5 5.5 0 0 0 6.8 8.3 3.5 3.5 0 0 0 7 15z", "M9 18l-1 3M13 18l-1 3M17 18l-1 3"],
  },
  clock: {
    id: "clock",
    color: "#e2e8f0",
    paths: ["M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "M12 7v5l3.5 2"],
  },
};

const MATCHERS: [RegExp, string][] = [
  [/^(gold|star|stars|shine|shine|glitter|galaxy|sky|spark|dream|dreams|heaven|silver)$/i, "star"],
  [/^(water|ocean|wave|waves|tide|tides|sea|river|flow|swim|drown|deep|blue|tears|cry)$/i, "water"],
  [/^(loud|speaker|bass|sound|boom|scream|shout|voice|echo|radio|stereo|noise|beat)$/i, "speaker"],
  [/^(moon|night|midnight|dark|shadow|sleep|luna|dusk|twilight|ghost|alone)$/i, "moon"],
  [/^(knife|blade|cut|sharp|dagger|sword|slice|scar|hurt|pain|bleed)$/i, "knife"],
  [/^(fire|flame|burn|burning|hot|heat|wild|smoke|ash|lit|hell|fever)$/i, "fire"],
  [/^(heart|love|kiss|feel|soul|mine|baby|miss|hold|touch|pulse|sweet)$/i, "heart"],
  [/^(thunder|lightning|flash|electric|shock|storm|bolt|strike|power|rush)$/i, "bolt"],
  [/^(sun|sunlight|morning|dawn|summer|bright|glow|light|day|warm|shine)$/i, "sun"],
  [/^(song|music|melody|rhythm|sing|singing|verse|chorus|dance|tempo|track)$/i, "music"],
  [/^(king|queen|crown|royal|throne|boss|reign|empire|winner|gold)$/i, "crown"],
  [/^(eye|eyes|see|watch|look|stare|blind|view|sight|vision|mirror)$/i, "eye"],
  [/^(rain|raining|drop|drops|cloud|clouds|wet|mist|fog|pour|storm)$/i, "rain"],
  [/^(time|clock|wait|waiting|forever|never|late|hour|hours|minute|moment|stay)$/i, "clock"],
];

export function matchWordIcon(raw: string): WordIconSpec | null {
  const clean = raw.replace(/[^a-zA-Z0-9]/g, "");
  if (!clean) return null;
  for (const [re, key] of MATCHERS) {
    if (re.test(clean)) return ICON_DEFS[key] ?? null;
  }
  return null;
}
