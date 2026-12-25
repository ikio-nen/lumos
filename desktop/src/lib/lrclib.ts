// LRCLIB word-synced lyrics + iTunes cover fallback + Tauri native Rust HTTP + offline cache.
// Fixes Edge/YouTube CORS preflight and messy tab-title matching with multi-strategy fallback
// and full diagnostic traces for the Player Status Checklist.
// MIT License — Lumos (derived from VedSoni-dev/backlit)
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
import { isLikelyChannelName, stripFeat } from "./titleClean";

export type LyricsDiagnostics = {
  cleanedTitle: string;
  cleanedArtist: string;
  queriesTried: string[];
  hitCount: number;
  matchedTrack?: string;
  matchedArtist?: string;
  transport: "native" | "webview" | "cache";
  error?: string;
};

export type LyricsResult = {
  lines: Line[];
  kind: "words" | "lines" | "estimated" | "none";
  artUrl: string | null;
  colors: string[] | null;
  edgeColors?: string[] | null;
  fromCache?: boolean;
  diagnostics?: LyricsDiagnostics;
};

const LRCLIB = "https://lrclib.net/api";

function cacheKey(title: string, artist: string): string {
  return `${normTitle(artist)}::${normTitle(title)}`;
}

/**
 * Fetch JSON via native Rust (`ureq`, zero CORS / preflight issues in WebView2),
 * falling back to WebView2 `fetch()` WITHOUT custom headers (so no CORS OPTIONS preflight).
 */
async function httpGetJson<T>(url: string): Promise<{ data: T | null; transport: "native" | "webview"; error?: string }> {
  try {
    const raw = await invoke<string>("http_get_json", { url });
    return { data: JSON.parse(raw) as T, transport: "native" };
  } catch (nativeErr) {
    try {
      const res = await fetch(url);
      if (!res.ok) return { data: null, transport: "webview", error: `HTTP ${res.status}` };
      return { data: (await res.json()) as T, transport: "webview" };
    } catch (webErr) {
      const msg = webErr instanceof Error ? webErr.message : String(nativeErr);
      return { data: null, transport: "webview", error: msg };
    }
  }
}

type ItunesMatch = { cover: string | null; genre: string | null };
// ponytail: only the last few songs are kept, enough for the cover and the genre of one song to share a request.
const itunesLookups = new Map<string, Promise<ItunesMatch>>();

export function findOnItunes(title: string, artist: string): Promise<ItunesMatch> {
  const key = `${artist}|${title}`;
  let lookup = itunesLookups.get(key);
  if (!lookup) {
    lookup = searchItunes(title, artist).then((match) => {
      if (match) return match;
      itunesLookups.delete(key); // no answer: ask again next time
      return { cover: null, genre: null };
    });
    if (itunesLookups.size >= 20) itunesLookups.clear();
    itunesLookups.set(key, lookup);
  }
  return lookup;
}

export const fetchCoverFromItunes = async (title: string, artist: string) => (await findOnItunes(title, artist)).cover;

/** Null when iTunes could not be reached. */
async function searchItunes(title: string, artist: string): Promise<ItunesMatch | null> {
  try {
    const q = `${stripFeat(title)} ${isLikelyChannelName(artist) ? "" : artist}`.trim();
    if (!q) return { cover: null, genre: null };
    const url = `https://itunes.apple.com/search?media=music&entity=song&limit=10&term=${encodeURIComponent(q)}`;
    const { data } = await httpGetJson<{
      results?: { trackName: string; artistName: string; artworkUrl100?: string; primaryGenreName?: string }[];
    }>(url);
    if (!data) return null;
    const results = data.results ?? [];
    const t = normTitle(stripFeat(title));
    const a = isLikelyChannelName(artist) ? "" : (normTitle(artist).split(" ")[0] ?? "");
    const byArtist = results.filter((x) => !a || normTitle(x.artistName).includes(a));
    const exact = byArtist.find((x) => normTitle(x.trackName) === t);
    const close = byArtist.find((x) => normTitle(x.trackName).includes(t));
    const cover = (exact ?? close ?? results[0])?.artworkUrl100;
    // A wrong cover is only a wrong cover, but a wrong genre picks a wrong font: skip it unless the song is right.
    const sure = t ? (exact ?? (a ? close : undefined)) : undefined;
    return {
      cover: cover ? cover.replace(/\/\d+x\d+bb\./, "/500x500bb.") : null,
      genre: sure?.primaryGenreName ?? null,
    };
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

function buildSearchUrls(title: string, artist: string, isBrowser: boolean): { url: string; label: string }[] {
  const t = stripFeat(title).trim();
  const a = stripFeat(artist).trim();
  const cleanArtist = isLikelyChannelName(a) ? "" : a;
  const urls: { url: string; label: string }[] = [];
  const seen = new Set<string>();
  const add = (url: string, label: string) => {
    if (!seen.has(url)) {
      seen.add(url);
      urls.push({ url, label });
    }
  };

  if (t && cleanArtist) {
    const v2 = new URL(`${LRCLIB}/v2/search`);
    v2.searchParams.set("track_name", t);
    v2.searchParams.set("artist_name", cleanArtist);
    add(v2.toString(), `v2 fields: ${t} / ${cleanArtist}`);
    add(`${LRCLIB}/v2/search?q=${encodeURIComponent(`${t} ${cleanArtist}`)}`, `v2 q: ${t} ${cleanArtist}`);

    const v1 = new URL(`${LRCLIB}/search`);
    v1.searchParams.set("track_name", t);
    v1.searchParams.set("artist_name", cleanArtist);
    add(v1.toString(), `v1 fields: ${t} / ${cleanArtist}`);
    add(`${LRCLIB}/search?q=${encodeURIComponent(`${t} ${cleanArtist}`)}`, `v1 q: ${t} ${cleanArtist}`);
  }

  // Title-only fallback (critical for Edge / YouTube tabs where artist is a channel name)
  if (t) {
    add(`${LRCLIB}/v2/search?q=${encodeURIComponent(t)}`, `v2 title: ${t}`);
    add(`${LRCLIB}/search?q=${encodeURIComponent(t)}`, `v1 title: ${t}`);
  }

  // Swapped artist/title fallback for YouTube titles formatted as "Song - Artist"
  if (isBrowser && cleanArtist && t) {
    const v1Swap = new URL(`${LRCLIB}/search`);
    v1Swap.searchParams.set("track_name", cleanArtist);
    v1Swap.searchParams.set("artist_name", t);
    add(v1Swap.toString(), `v1 swapped: ${cleanArtist} / ${t}`);
    add(`${LRCLIB}/search?q=${encodeURIComponent(cleanArtist)}`, `v1 alt-title: ${cleanArtist}`);
  }

  return urls;
}

export async function lookupLyricsAndArt(opts: {
  title: string;
  artist: string;
  duration: number;
  embeddedArt?: string | null;
  isBrowser?: boolean;
  bypassCache?: boolean;
}): Promise<LyricsResult> {
  const key = cacheKey(opts.title, opts.artist);

  if (!opts.bypassCache) {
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
            diagnostics: {
              cleanedTitle: opts.title,
              cleanedArtist: opts.artist,
              queriesTried: ["offline cache"],
              hitCount: 1,
              matchedTrack: parsed.diagnostics?.matchedTrack ?? opts.title,
              matchedArtist: parsed.diagnostics?.matchedArtist ?? opts.artist,
              transport: "cache",
            },
          };
        }
      }
    } catch {
      // running outside Tauri or cache miss
    }
  }

  let lines: Line[] = [];
  let kind: LyricsResult["kind"] = "none";
  let lastError: string | undefined;
  let usedTransport: "native" | "webview" = "native";
  const queriesTried: string[] = [];
  const allHits: Hit[] = [];
  const seenHitIds = new Set<number>();
  let matchedTrack: string | undefined;
  let matchedArtist: string | undefined;

  const candidates = buildSearchUrls(opts.title, opts.artist, Boolean(opts.isBrowser));
  for (const cand of candidates) {
    queriesTried.push(cand.label);
    const { data, transport, error } = await httpGetJson<Hit[]>(cand.url);
    usedTransport = transport;
    if (error && !data) {
      lastError = error;
      continue;
    }
    if (Array.isArray(data)) {
      for (const h of data) {
        if (h && typeof h.id === "number" && !seenHitIds.has(h.id)) {
          seenHitIds.add(h.id);
          allHits.push(h);
        }
      }
    }
    // Stop early once we have a strong synced hit
    const strong = pickHit(allHits, {
      title: stripFeat(opts.title),
      artist: isLikelyChannelName(opts.artist) ? "" : stripFeat(opts.artist),
      duration: opts.duration > 5 ? opts.duration : undefined,
    });
    if (strong && (hitKind(strong) === "words" || hitKind(strong) === "lines")) {
      break;
    }
  }

  const best = pickHit(allHits, {
    title: stripFeat(opts.title),
    artist: isLikelyChannelName(opts.artist) ? "" : stripFeat(opts.artist),
    duration: opts.duration > 5 ? opts.duration : undefined,
  });

  if (best) {
    matchedTrack = best.trackName;
    matchedArtist = best.artistName;
    const { data: full, error } = await httpGetJson<Hit & { lyricsfile?: string | null }>(
      `${LRCLIB}/get/${best.id}`,
    );
    if (error && !full) lastError = error;
    const rec = full ?? best;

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
    if (!lines.length && rec.syncedLyrics) {
      lines = withWords(parseLrc(rec.syncedLyrics));
      kind = "lines";
    }
    if (!lines.length && rec.plainLyrics) {
      lines = withWords(spreadPlain(rec.plainLyrics, opts.duration || rec.duration || 200));
      kind = "estimated";
    }
  }

  const artUrl = opts.embeddedArt ?? (await fetchCoverFromItunes(opts.title, opts.artist));
  const extracted = artUrl ? await extractColorsFromImage(artUrl) : null;
  const colors = extracted?.colors ?? null;
  const edgeColors = extracted?.edgeColors ?? null;

  const result: LyricsResult = {
    lines,
    kind,
    artUrl,
    colors,
    edgeColors,
    diagnostics: {
      cleanedTitle: opts.title,
      cleanedArtist: opts.artist,
      queriesTried,
      hitCount: allHits.length,
      matchedTrack,
      matchedArtist,
      transport: usedTransport,
      error: lastError,
    },
  };

  // ONLY cache when actual lyrics were found (never poison cache with empty/failed lookups)
  if (lines.length > 0) {
    try {
      await invoke("put_cached_lyrics", { key, value: JSON.stringify(result) });
    } catch {
      // ignore cache write failure
    }
  }
  return result;
}
