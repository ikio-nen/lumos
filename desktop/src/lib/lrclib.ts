// LRCLIB word-synced lyrics + iTunes cover fallback + Tauri offline cache.
// MIT License — Lumos Windows (derived from VedSoni-dev/backlit)
import { invoke } from "@tauri-apps/api/core";
import { load as parseYaml } from "js-yaml";
import {
  fromLyricsfile,
  hitKind,
  normTitle,
  parseLrc,
  pickHit,
  spreadPlain,
  withWords,
  type Hit,
  type Line,
} from "./lrc";
import { edgeColorsFrom, hex, paletteFrom } from "./palette";

export type LyricsResult = {
  lines: Line[];
  kind: "words" | "lines" | "estimated" | "none";
  artUrl: string | null;
  colors: string[] | null;
  edgeColors?: string[] | null;
  fromCache?: boolean;
};

const LRCLIB = "https://lrclib.net/api";
const HEADERS = { "Lrclib-Client": "lumos-windows v0.1.0 (https://github.com/VedSoni-dev/backlit)" };

function cacheKey(title: string, artist: string): string {
  return `${normTitle(artist)}::${normTitle(title)}`;
}

export async function fetchCoverFromItunes(title: string, artist: string): Promise<string | null> {
  try {
    const q = `${title} ${artist}`.trim();
    if (!q) return null;
    const res = await fetch(
      `https://itunes.apple.com/search?media=music&entity=song&limit=10&term=${encodeURIComponent(q)}`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: { trackName: string; artistName: string; artworkUrl100?: string }[];
    };
    const t = normTitle(title);
    const a = normTitle(artist).split(" ")[0] ?? "";
    const hit =
      data.results?.find((x) => normTitle(x.trackName) === t && (!a || normTitle(x.artistName).includes(a))) ??
      data.results?.find((x) => normTitle(x.trackName).includes(t) && (!a || normTitle(x.artistName).includes(a)));
    return hit?.artworkUrl100 ? hit.artworkUrl100.replace(/\/\d+x\d+bb\./, "/500x500bb.") : null;
  } catch {
    return null;
  }
}

export function extractColorsFromImage(
  src: string,
): Promise<{ colors: string[]; edgeColors: string[] } | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 28;
        c.height = 28;
        const g = c.getContext("2d", { willReadFrequently: true });
        if (!g) return resolve(null);
        g.drawImage(img, 0, 0, 28, 28);
        const data = g.getImageData(0, 0, 28, 28).data;
        resolve({
          colors: paletteFrom(data, 4).map(hex),
          edgeColors: edgeColorsFrom(data, 28, 28).map(hex),
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function lookupLyricsAndArt(opts: {
  title: string;
  artist: string;
  duration: number;
  embeddedArt?: string | null;
}): Promise<LyricsResult> {
  const key = cacheKey(opts.title, opts.artist);

  // Check offline cache first
  try {
    const cached = await invoke<string | null>("get_cached_lyrics", { key });
    if (cached) {
      const parsed = JSON.parse(cached) as LyricsResult;
      if (parsed.lines?.length > 0) {
        const art = opts.embeddedArt ?? parsed.artUrl;
        const extracted = opts.embeddedArt ? await extractColorsFromImage(opts.embeddedArt) : null;
        return {
          ...parsed,
          artUrl: art,
          colors: extracted?.colors ?? parsed.colors,
          edgeColors: extracted?.edgeColors ?? parsed.edgeColors ?? null,
          fromCache: true,
        };
      }
    }
  } catch {
    // running outside Tauri or cache miss
  }

  let lines: Line[] = [];
  let kind: LyricsResult["kind"] = "none";

  try {
    const q = `${opts.title} ${opts.artist}`.trim();
    if (q) {
      const byFieldUrl = new URL(`${LRCLIB}/v2/search`);
      if (opts.title) byFieldUrl.searchParams.set("track_name", opts.title);
      if (opts.artist) byFieldUrl.searchParams.set("artist_name", opts.artist);

      let hits = (await fetch(byFieldUrl.toString(), { headers: HEADERS })
        .then((r) => (r.ok ? r.json() : []))
        .catch(() => [])) as Hit[];

      if (!hits.some((h) => hitKind(h) === "words" || hitKind(h) === "lines")) {
        const broad = (await fetch(`${LRCLIB}/v2/search?q=${encodeURIComponent(q)}`, { headers: HEADERS })
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => [])) as Hit[];
        hits = hits.concat(broad);
      }

      const best = pickHit(hits, { title: opts.title, artist: opts.artist, duration: opts.duration });
      if (best) {
        const full = (await fetch(`${LRCLIB}/get/${best.id}`, { headers: HEADERS }).then((r) =>
          r.ok ? r.json() : null,
        )) as (Hit & { lyricsfile?: string | null }) | null;

        if (full?.lyricsfile && full.hasWordSync) {
          try {
            const lf = fromLyricsfile(parseYaml(full.lyricsfile));
            if (lf.some((l) => l.words?.length)) {
              lines = withWords(lf);
              kind = "words";
            }
          } catch {
            // fall back to LRC
          }
        }
        if (!lines.length && full?.syncedLyrics) {
          lines = withWords(parseLrc(full.syncedLyrics));
          kind = "lines";
        }
        if (!lines.length && full?.plainLyrics) {
          lines = withWords(spreadPlain(full.plainLyrics, opts.duration || full.duration || 200));
          kind = "estimated";
        }
      }
    }
  } catch {
    // offline or API unreachable
  }

  const artUrl = opts.embeddedArt ?? (await fetchCoverFromItunes(opts.title, opts.artist));
  const extracted = artUrl ? await extractColorsFromImage(artUrl) : null;
  const colors = extracted?.colors ?? null;
  const edgeColors = extracted?.edgeColors ?? null;

  const result: LyricsResult = { lines, kind, artUrl, colors, edgeColors };
  if (lines.length > 0) {
    try {
      await invoke("put_cached_lyrics", { key, value: JSON.stringify(result) });
    } catch {
      // ignore cache write failure
    }
  }
  return result;
}
