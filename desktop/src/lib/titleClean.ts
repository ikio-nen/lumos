// Cleans messy browser (Edge/Chrome/Firefox/Brave), YouTube, VLC, and Spotify SMTC titles
// before LRCLIB matching. Generates ordered search candidates including swapped & title-only
// fallbacks for stubborn Edge/YouTube tab titles.
// MIT License — Lumos Windows (derived from VedSoni-dev/backlit)

const NOISE_SUFFIXES = [
  /\s*[-–—|•·]\s*youtube(\s+music)?$/i,
  /\s*[-–—|•·]\s*google\s+chrome$/i,
  /\s*[-–—|•·]\s*microsoft\s+edge$/i,
  /\s*[-–—|•·]\s*brave$/i,
  /\s*[-–—|•·]\s*mozilla\s+firefox$/i,
  /\s*[-–—|•·]\s*opera(\s+gx)?$/i,
  /\s*[-–—|•·]\s*vlc\s+media\s+player$/i,
  /\s*[-–—|•·]\s*spotify$/i,
  /\s*[-–—|•·]\s*apple\s+music$/i,
  /\s*[-–—|•·]\s*soundcloud$/i,
  /\s*[-–—|•·]\s*music\s+video$/i,
  /\s*[-–—|•·]\s*official\s+(music\s*)?(video|audio|lyric(s)?(\s*video)?|visualizer|mv)$/i,
];

const VIDEO_TAGS =
  /\s*[\(\[]\s*(official\s*(music\s*)?(video|audio|lyric(s)?(\s*video)?|visualizer|mv|hd|4k)|lyric(s)?(\s*video)?|audio(\s*only)?|visualizer|music\s*video|full\s*(song|video|audio)|hd|hq|4k|8k|60fps|remaster(ed)?(\s+\d{4})?|topic|vevo|explicit|clean|version|live(\s+at\s+[^)\]]+)?|slowed(\s*\+\s*reverb)?|reverb|sped\s*up|nightcore|8d\s*audio|bass\s*boosted|karaoke|instrumental|cover|remix|original(\s*mix)?|prod\.?\s*[^)\]]+|dir\.?\s*[^)\]]+|shot\s*by\s*[^)\]]+|from\s+["“']?[^)\]]+)\s*[\)\]]/gi;

const LEADING_UNREAD = /^\(\d{1,4}\+?\)\s+/;
const LEADING_EMOJI = /^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u;
const EXT_TAIL = /\.(mp3|m4a|flac|wav|ogg|oga|opus|mp4|webm|mkv|avi)$/i;

const GENERIC_ARTISTS =
  /^(chrome|google chrome|edge|microsoft edge|msedge|firefox|brave|opera|vlc|youtube|youtube music|soundcloud|web|unknown|unknown artist|various artists|music|vevo|official)$/i;

const CHANNEL_NOISE =
  /\b(vevo|official|records|recordings|music\s*group|entertainment|production(s)?|studio(s)?|tv|channel|media|lyrics?|vibes|sounds|t-series|sony\s*music|zee\s*music|yrf|saregama|tips\s*official|colors\s*show|genius|npr\s*music|kexp|tiny\s*desk|worldstar|lyrical\s*lemonade|trap\s*nation|ncs|nocopyrightsounds|monstercat)\b/i;

export function isLikelyChannelName(artist: string): boolean {
  const a = artist.trim();
  if (!a) return true;
  if (GENERIC_ARTISTS.test(a)) return true;
  if (/-\s*topic$/i.test(a)) return true;
  if (CHANNEL_NOISE.test(a)) return true;
  return false;
}

export function stripFeat(s: string): string {
  return s
    .replace(/\s*[\(\[]\s*(feat\.?|ft\.?|featuring|with|prod\.?\s*by)\s+[^)\]]+[\)\]]/gi, "")
    .replace(/\s+(feat\.?|ft\.?|featuring)\s+.*$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function cleanMediaMetadata(rawTitle: string, rawArtist: string): {
  title: string;
  artist: string;
  wasBrowserSplit: boolean;
} {
  let title = (rawTitle ?? "").replace(LEADING_UNREAD, "").trim();
  let artist = (rawArtist ?? "").trim();
  let wasBrowserSplit = false;

  // Run suffix strip twice in case Edge reports "Song - Artist - YouTube - Microsoft Edge"
  for (let pass = 0; pass < 2; pass++) {
    for (const re of NOISE_SUFFIXES) title = title.replace(re, "");
    title = title.trim();
  }

  title = title
    .replace(EXT_TAIL, "")
    .replace(VIDEO_TAGS, "")
    .replace(LEADING_EMOJI, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  artist = artist
    .replace(/\s*-\s*topic$/i, "")
    .replace(/\s*vevo$/i, "")
    .replace(/\s*\(official\)$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Drop channel-only pipes / bullets from YouTube titles (e.g. "Artist - Song | Official Video | Label")
  if (title.includes("|") || title.includes("•")) {
    const segments = title
      .split(/\s*[|•]\s*/)
      .map((s) => s.trim())
      .filter((s) => s && !CHANNEL_NOISE.test(s) && !/^(official|lyrics?|audio|video|mv|hd|4k|full song)/i.test(s));
    if (segments.length > 0) {
      // Pick segment containing " - " if any, otherwise first meaningful segment
      title = segments.find((s) => /\s+[-–—]\s+/.test(s)) ?? segments[0];
    }
  }

  // If SMTC artist is missing, generic browser name, or likely a YouTube label/channel, split "Artist - Title"
  if (isLikelyChannelName(artist) || /\s+[-–—]\s+/.test(title)) {
    const parts = title.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) {
      const left = parts[0].trim();
      const right = parts.slice(1).join(" - ").trim();
      // Only override artist if left side looks short/reasonable and current artist is weak/channel-like
      if (isLikelyChannelName(artist) && left.length > 0 && right.length > 0) {
        artist = left;
        title = right;
        wasBrowserSplit = true;
      } else if (!artist) {
        artist = left;
        title = right;
        wasBrowserSplit = true;
      }
    }
  }

  if (GENERIC_ARTISTS.test(artist)) artist = "";

  // Strip surrounding quotes sometimes present in YouTube Music/Edge tabs
  title = title.replace(/^["“”'‘’]+|["“”'‘’]+$/g, "").trim();

  return { title, artist, wasBrowserSplit };
}

export function friendlyPlayerName(sourceId: string | null | undefined): string {
  const s = (sourceId ?? "").toLowerCase();
  if (!s) return "No player";
  if (s.includes("spotify")) return "Spotify";
  if (s.includes("chromium")) return "Chromium";
  if (s.includes("chrome")) return "Chrome";
  if (s.includes("safari")) return "Safari";
  if (s.includes("thebrowser")) return "Arc";
  if (s.includes("edge") || s.includes("edgmac")) return "Edge";
  if (s.includes("firefox")) return "Firefox";
  if (s.includes("brave")) return "Brave";
  if (s.includes("opera")) return "Opera";
  if (s.includes("vlc")) return "VLC";
  if (s.includes("applemusic") || s.includes("apple.music") || s.includes("itunes")) return "Apple Music";
  if (s.includes("zunemusic") || s.includes("mediaplayer")) return "Media Player";
  return sourceId!.split(/[!.\\]/).pop() || sourceId!;
}

export function isBrowserPlayer(sourceId: string | null | undefined): boolean {
  const s = (sourceId ?? "").toLowerCase();
  return /edge|edgmac|chrom|firefox|brave|opera|safari|thebrowser|vivaldi/.test(s);
}
