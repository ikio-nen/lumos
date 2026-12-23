// Cleans messy browser / VLC / YouTube / Spotify SMTC titles before LRCLIB matching.
// MIT License — Lumos Windows (derived from VedSoni-dev/backlit)

const NOISE_SUFFIXES = [
  /\s*[-–—|]\s*youtube(\s+music)?$/i,
  /\s*[-–—|]\s*google\s+chrome$/i,
  /\s*[-–—|]\s*microsoft\s+edge$/i,
  /\s*[-–—|]\s*brave$/i,
  /\s*[-–—|]\s*mozilla\s+firefox$/i,
  /\s*[-–—|]\s*vlc\s+media\s+player$/i,
  /\s*[-–—|]\s*spotify$/i,
  /\s*[-–—|]\s*apple\s+music$/i,
];

const VIDEO_TAGS =
  /\s*[\(\[]\s*(official\s*(music\s*)?(video|audio|lyric(s)?|visualizer|mv)|lyrics?|audio|hd|hq|4k|8k|remaster(ed)?(\s+\d{4})?|topic|vevo|explicit|clean|music\s*video)\s*[\)\]]/gi;

const EXT_TAIL = /\.(mp3|m4a|flac|wav|ogg|oga|opus|mp4|webm|mkv|avi)$/i;

export function cleanMediaMetadata(rawTitle: string, rawArtist: string): {
  title: string;
  artist: string;
} {
  let title = (rawTitle ?? "").trim();
  let artist = (rawArtist ?? "").trim();

  for (const re of NOISE_SUFFIXES) title = title.replace(re, "");
  title = title.replace(EXT_TAIL, "").replace(VIDEO_TAGS, "").replace(/\s{2,}/g, " ").trim();
  artist = artist
    .replace(/\s*-\s*topic$/i, "")
    .replace(/\s*vevo$/i, "")
    .replace(/\s{2,}/g, " ")
    .trim();

  // If SMTC artist is missing or generic browser name, try splitting "Artist - Title"
  const genericArtist =
    !artist || /^(chrome|edge|firefox|brave|vlc|youtube|youtube music)$/i.test(artist);
  if (genericArtist) {
    const parts = title.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) {
      artist = parts[0].trim();
      title = parts.slice(1).join(" - ").trim();
    }
  }

  return { title, artist };
}

export function friendlyPlayerName(sourceId: string | null | undefined): string {
  const s = (sourceId ?? "").toLowerCase();
  if (!s) return "No player";
  if (s.includes("spotify")) return "Spotify";
  if (s.includes("chrome")) return "Chrome";
  if (s.includes("msedge") || s.includes("edge")) return "Edge";
  if (s.includes("firefox")) return "Firefox";
  if (s.includes("brave")) return "Brave";
  if (s.includes("vlc")) return "VLC";
  if (s.includes("applemusic") || s.includes("apple.music") || s.includes("itunes")) return "Apple Music";
  if (s.includes("zunemusic") || s.includes("mediaplayer")) return "Media Player";
  return sourceId!.split(/[!.\\]/).pop() || sourceId!;
}
