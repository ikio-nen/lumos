import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type DragEvent,
  type FormEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  clock,
  guessFromFilename,
  lineAt,
  parseLrc,
  pickHit,
  spreadPlain,
  withWords,
  wordsAt,
  type Hit,
  type Line,
} from "@/lib/lrc";
import { hex, paletteFrom, PRESETS } from "@/lib/palette";

type SpotifyStatus = {
  configured: boolean;
  requiresToken?: boolean;
  accessGranted?: boolean;
  accessEmail?: string | null;
  tokenLabel?: string;
  connected: boolean;
  displayName?: string;
  scopes?: string;
  syncEnabled?: boolean;
  recentlyPlayedEnabled?: boolean;
  libraryAvailable?: boolean;
  libraryEnabled?: boolean;
  devModeLimit?: number;
};

type RecentLocal = { name: string; title: string; artist: string; playedAt: number };
type TrackItem = { id: string; title: string; artist: string; album: string; art: string | null; playedAt?: string; addedAt?: string; url: string | null };
type AlbumItem = { id: string; name: string; artist: string; totalTracks: number; art: string | null; url: string | null };
type PlaylistItem = { id: string; name: string; totalTracks: number; art: string | null; url: string | null };
type LibraryTab = "recent" | "liked" | "albums" | "playlists";

type LyricStyle = "thread" | "sing" | "poster" | "flash" | "neon" | "vinyl";
type BackdropMode = "auto" | "dark" | "haze";
type GlowPreset = "thin" | "medium" | "thick";
type AlignMode = "left" | "center";
type PanelId = null | "styles" | "light" | "lines" | "sources";
type SourceKind = "none" | "local" | "spotify" | "lookup" | "demo";

type StagePrefs = {
  style: LyricStyle;
  mixMode: boolean;
  align: AlignMode;
  lyricScale: number;
  backdropMode: BackdropMode;
  glowPreset: GlowPreset;
  brightness: number;
  palettePreset: string;
  hideIdle: boolean;
  lyricsHidden: boolean;
};

const RECENTS_KEY = "lumos:local-recents";
const PREFS_KEY = "lumos:web-stage-prefs";
const MEDIA_EXT = /\.(mp3|m4a|flac|wav|ogg|oga|opus|mp4|webm)$/i;
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;
const LEAD = 0.12;
const DEFAULT_PALETTE = ["#ff2fb3", "#8f3dff", "#ff5a7a"];

const STYLE_ORDER: LyricStyle[] = ["thread", "sing", "poster", "flash", "neon", "vinyl"];
const STYLE_META: Record<LyricStyle, { label: string; hint: string }> = {
  thread: { label: "Thread", hint: "Grouped 2-and-2 bubbles" },
  sing: { label: "Sing", hint: "Big line, word by word" },
  poster: { label: "Poster", hint: "Bold stacked display type" },
  flash: { label: "Flash", hint: "Single-word kinetic pop" },
  neon: { label: "Neon", hint: "Glowing glass tube script" },
  vinyl: { label: "Vinyl", hint: "Spinning record + lyrics" },
};

const GLOW_THICKNESS: Record<GlowPreset, number> = {
  thin: 10,
  medium: 18,
  thick: 30,
};

const DEFAULT_PREFS: StagePrefs = {
  style: "thread",
  mixMode: false,
  align: "center",
  lyricScale: 1,
  backdropMode: "auto",
  glowPreset: "medium",
  brightness: 1,
  palettePreset: "from the art",
  hideIdle: true,
  lyricsHidden: false,
};

// Short original sample sequence for previewing every lyric style without uploading a file.
const DEMO_LINES: Line[] = withWords([
  { t: 0.4, end: 4.1, text: "Late night glass turns violet on the wall" },
  { t: 4.4, end: 8.2, text: "Slow lights drift across the quiet room" },
  { t: 8.5, end: 12.2, text: "Every bass note rings around the edge" },
  { t: 12.5, end: 16.4, text: "Hold this color till the chorus blooms" },
  { t: 16.8, end: 20.6, text: "Turn the volume up and dim the floor" },
  { t: 20.9, end: 24.8, text: "Neon letters humming through the dark" },
  { t: 25.2, end: 29.0, text: "Watch the record spin into the blue" },
  { t: 29.4, end: 33.4, text: "Every word arrives right on the spark" },
]);
const DEMO_DURATION = 35;
const DEMO_PALETTE = ["#ff2fb3", "#8f3dff", "#45d4ff"];

function readRecents(): RecentLocal[] {
  try {
    const raw = localStorage.getItem(RECENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecent(item: RecentLocal) {
  try {
    const next = [item, ...readRecents().filter((x) => x.name !== item.name)].slice(0, 8);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function readPrefs(): StagePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const p = JSON.parse(raw) as Partial<StagePrefs>;
    const style = STYLE_ORDER.includes(p.style as LyricStyle) ? (p.style as LyricStyle) : DEFAULT_PREFS.style;
    const backdropMode =
      p.backdropMode === "auto" || p.backdropMode === "dark" || p.backdropMode === "haze"
        ? p.backdropMode
        : DEFAULT_PREFS.backdropMode;
    const glowPreset =
      p.glowPreset === "thin" || p.glowPreset === "medium" || p.glowPreset === "thick"
        ? p.glowPreset
        : DEFAULT_PREFS.glowPreset;
    const align = p.align === "left" || p.align === "center" ? p.align : DEFAULT_PREFS.align;
    return {
      style,
      mixMode: Boolean(p.mixMode),
      align,
      lyricScale: typeof p.lyricScale === "number" ? Math.max(0.75, Math.min(1.35, p.lyricScale)) : 1,
      backdropMode,
      glowPreset,
      brightness: typeof p.brightness === "number" ? Math.max(0.3, Math.min(1.3, p.brightness)) : 1,
      palettePreset: typeof p.palettePreset === "string" && p.palettePreset in PRESETS ? p.palettePreset : "from the art",
      hideIdle: typeof p.hideIdle === "boolean" ? p.hideIdle : true,
      lyricsHidden: Boolean(p.lyricsHidden),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function readSyncOffset(title: string, artist: string): number {
  if (!title) return 0;
  try {
    const raw = localStorage.getItem(`lumos:sync:${title}|${artist}`);
    const n = raw ? Number(raw) : 0;
    return Number.isFinite(n) ? Math.max(-10, Math.min(10, n)) : 0;
  } catch {
    return 0;
  }
}

function saveSyncOffset(title: string, artist: string, val: number) {
  if (!title) return;
  try {
    localStorage.setItem(`lumos:sync:${title}|${artist}`, String(Number(val.toFixed(1))));
  } catch {
    // ignore storage errors
  }
}

async function extractPaletteFromUrl(url: string): Promise<string[] | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 28;
        const g = c.getContext("2d");
        if (!g) return resolve(null);
        g.drawImage(img, 0, 0, 28, 28);
        resolve(paletteFrom(g.getImageData(0, 0, 28, 28).data, 3).map(hex));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function fetchLyrics(title: string, artist: string, duration: number): Promise<Line[]> {
  const cleanTitle = title.replace(/\s*[\(\[]\s*(official|lyrics?|audio|video|hd|4k)[^)\]]*[\)\]]/gi, "").trim();
  const cleanArtist = artist.replace(/\s*-\s*topic$/i, "").replace(/\s*vevo$/i, "").trim();
  const queries = [
    cleanTitle && cleanArtist ? `https://lrclib.net/api/v2/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}` : "",
    cleanTitle && cleanArtist ? `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`)}` : "",
    cleanTitle ? `https://lrclib.net/api/v2/search?q=${encodeURIComponent(cleanTitle)}` : "",
    cleanTitle ? `https://lrclib.net/api/search?q=${encodeURIComponent(cleanTitle)}` : "",
  ].filter(Boolean);

  try {
    const allHits: Hit[] = [];
    const seen = new Set<number>();
    for (const url of queries) {
      const res = await fetch(url).catch(() => null);
      if (!res?.ok) continue;
      const hits = (await res.json().catch(() => [])) as Hit[];
      for (const h of hits) {
        if (h && typeof h.id === "number" && !seen.has(h.id)) {
          seen.add(h.id);
          allHits.push(h);
        }
      }
      if (allHits.some((h) => h.syncedLyrics || h.hasSyncedLyrics || h.hasWordSync)) break;
    }

    const best = pickHit(allHits, { title: cleanTitle, artist: cleanArtist, duration: duration > 5 ? duration : undefined });
    if (!best) return [];
    const full = (await fetch(`https://lrclib.net/api/get/${best.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)) as Hit | null;
    const rec = full ?? best;
    if (rec.syncedLyrics) return withWords(parseLrc(rec.syncedLyrics));
    if (rec.plainLyrics) return withWords(spreadPlain(rec.plainLyrics, duration || rec.duration || 200));
    return [];
  } catch {
    return [];
  }
}

function goHome() {
  window.history.pushState({}, "", "/");
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/* Compact inline stroke icons (zero external icon dependency) */
function Ico({ name, size = 16 }: { name: string; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };
  switch (name) {
    case "play":
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <path d="M8 5.5v13l11-6.5z" />
        </svg>
      );
    case "pause":
      return (
        <svg {...common} fill="currentColor" stroke="none">
          <rect x="7" y="5" width="3.8" height="14" rx="1" />
          <rect x="13.2" y="5" width="3.8" height="14" rx="1" />
        </svg>
      );
    case "lines":
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h11M4 18h14" />
        </svg>
      );
    case "spark":
      return (
        <svg {...common}>
          <path d="M12 3l1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7z" />
        </svg>
      );
    case "light":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      );
    case "plus":
      return (
        <svg {...common}>
          <path d="M12 5v14M5 12h14" />
        </svg>
      );
    case "expand":
      return (
        <svg {...common}>
          <path d="M8 3H4v4M16 3h4v4M8 21H4v-4M16 21h4v-4" />
        </svg>
      );
    case "shrink":
      return (
        <svg {...common}>
          <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
        </svg>
      );
    case "close":
      return (
        <svg {...common}>
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      );
    case "back":
      return (
        <svg {...common}>
          <path d="M15 18l-6-6 6-6" />
        </svg>
      );
    case "upload":
      return (
        <svg {...common}>
          <path d="M12 16V4M7 9l5-5 5 5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        </svg>
      );
    default:
      return null;
  }
}

function Dots() {
  return (
    <span className="wl-dots" aria-label="Instrumental">
      <i />
      <i />
      <i />
    </span>
  );
}

function StyleMiniPreview({ id }: { id: LyricStyle }) {
  if (id === "thread") {
    return (
      <div className="wl-mini wl-mini-thread" aria-hidden="true">
        <span className="wl-mb is-l" />
        <span className="wl-mb is-l short" />
        <span className="wl-mb is-r" />
        <span className="wl-mb is-r med" />
      </div>
    );
  }
  if (id === "sing") {
    return (
      <div className="wl-mini wl-mini-sing" aria-hidden="true">
        <span className="wl-ms-line">
          <b>hold</b> <em>this</em> light
        </span>
        <span className="wl-ms-next">till it blooms</span>
      </div>
    );
  }
  if (id === "poster") {
    return (
      <div className="wl-mini wl-mini-poster" aria-hidden="true">
        <span>SLOW</span>
        <span className="accent">LIGHTS</span>
        <span>DRIFT</span>
      </div>
    );
  }
  if (id === "flash") {
    return (
      <div className="wl-mini wl-mini-flash" aria-hidden="true">
        <span>GLOW</span>
      </div>
    );
  }
  if (id === "neon") {
    return (
      <div className="wl-mini wl-mini-neon" aria-hidden="true">
        <span>neon</span>
      </div>
    );
  }
  return (
    <div className="wl-mini wl-mini-vinyl" aria-hidden="true">
      <span className="wl-mv-disc">
        <i />
      </span>
      <span className="wl-mv-lines">
        <b />
        <em />
      </span>
    </div>
  );
}

export function ListenPage({
  onPalette,
  onPlayingChange,
  lowGpu,
  onLowGpuChange,
}: {
  onPalette: (colors: string[]) => void;
  onPlayingChange: (playing: boolean) => void;
  lowGpu: boolean;
  onLowGpuChange: (v: boolean) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceNodeRef = useRef<MediaElementAudioSourceNode | null>(null);
  const freqBufRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const audioBlobUrlRef = useRef<string | null>(null);
  const artBlobUrlRef = useRef<string | null>(null);
  const activeLineElRef = useRef<HTMLButtonElement | null>(null);

  const [prefs, setPrefs] = useState<StagePrefs>(() => readPrefs());
  const [panel, setPanel] = useState<PanelId>(null);
  const [dragging, setDragging] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const [sourceKind, setSourceKind] = useState<SourceKind>("none");
  const sourceKindRef = useRef<SourceKind>("none");
  sourceKindRef.current = sourceKind;
  const [title, setTitle] = useState("No track loaded");
  const [artist, setArtist] = useState("");
  const [coverArt, setCoverArt] = useState<string | null>(null);
  const [artPalette, setArtPalette] = useState<string[]>(DEFAULT_PALETTE);
  const [lines, setLines] = useState<Line[]>([]);
  const linesRef = useRef(lines);
  linesRef.current = lines;

  const [curIdx, setCurIdx] = useState(-1);
  const [sung, setSung] = useState(0);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const durRef = useRef(0);
  durRef.current = dur;
  const [playing, setPlaying] = useState(false);
  const [syncOffset, setSyncOffset] = useState(0);
  const [statusNote, setStatusNote] = useState("Drop a song, preview styles, or connect Spotify.");
  const [recents, setRecents] = useState<RecentLocal[]>(() => readRecents());
  const [manualQuery, setManualQuery] = useState("");

  // Demo clock refs
  const demoPlayingRef = useRef(false);
  const demoPosRef = useRef(0);
  const demoLastRef = useRef(0);

  // Spotify smooth clock interpolation ref
  const spClockRef = useRef<{ pos: number; at: number; dur: number; playing: boolean }>({
    pos: 0,
    at: 0,
    dur: 0,
    playing: false,
  });

  // Glow pulse refs (zero React re-renders per frame)
  const pulseRef = useRef(0.3);
  const lastLineKeyRef = useRef(-99);
  const lastWordKeyRef = useRef(-99);
  const meterFloorRef = useRef(0.18);
  const meterPeakRef = useRef(0.65);
  const meterLevelRef = useRef(0.3);

  // Email + token gate state for Spotify linking
  const [gateEmail, setGateEmail] = useState("");
  const [gateToken, setGateToken] = useState("");
  const [gateBusy, setGateBusy] = useState(false);

  // Spotify OAuth + account library state
  const [sp, setSp] = useState<SpotifyStatus | null>(null);
  const [libTab, setLibTab] = useState<LibraryTab>("recent");
  const [spRecent, setSpRecent] = useState<TrackItem[]>([]);
  const [spLiked, setSpLiked] = useState<TrackItem[]>([]);
  const [spAlbums, setSpAlbums] = useState<AlbumItem[]>([]);
  const [spPlaylists, setSpPlaylists] = useState<PlaylistItem[]>([]);
  const [spError, setSpError] = useState<string | null>(null);
  const [spTrack, setSpTrack] = useState<{ title: string; artist: string; art: string | null; playing: boolean; last?: boolean } | null>(null);

  // Persist stage prefs
  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage errors
    }
  }, [prefs]);

  const updatePref = useCallback(<K extends keyof StagePrefs>(key: K, value: StagePrefs[K]) => {
    setPrefs((prev) => ({ ...prev, [key]: value }));
  }, []);

  // Effective glow palette (album art or preset)
  const activeColors = useMemo(() => {
    if (prefs.palettePreset !== "from the art") {
      const preset = PRESETS[prefs.palettePreset];
      if (preset?.length) return preset;
    }
    return artPalette.length ? artPalette : DEFAULT_PALETTE;
  }, [prefs.palettePreset, artPalette]);

  useEffect(() => {
    onPalette(activeColors);
  }, [activeColors, onPalette]);

  useEffect(() => {
    onPlayingChange(playing);
  }, [playing, onPlayingChange]);

  // Pulse glow whenever line or word advances
  useEffect(() => {
    if (curIdx !== lastLineKeyRef.current) {
      lastLineKeyRef.current = curIdx;
      lastWordKeyRef.current = sung;
      if (curIdx >= 0) pulseRef.current = 1;
      return;
    }
    if (sung !== lastWordKeyRef.current) {
      lastWordKeyRef.current = sung;
      if (sung > 0) pulseRef.current = Math.max(pulseRef.current, 0.58);
    }
  }, [curIdx, sung]);

  // Sync per-song offset when track changes
  useEffect(() => {
    setSyncOffset(sourceKind === "none" ? 0 : readSyncOffset(title, artist));
  }, [title, artist, sourceKind]);

  // Cleanup blob URLs on unmount
  useEffect(() => {
    return () => {
      if (audioBlobUrlRef.current) URL.revokeObjectURL(audioBlobUrlRef.current);
      if (artBlobUrlRef.current) URL.revokeObjectURL(artBlobUrlRef.current);
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close().catch(() => {});
      }
      onPlayingChange(false);
    };
  }, [onPlayingChange]);

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduceMotion);
    return () => document.documentElement.classList.remove("reduce-motion");
  }, [reduceMotion]);

  // Track fullscreen state
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Auto-hide chrome on idle when playing
  useEffect(() => {
    if (!playing || !prefs.hideIdle || panel !== null || dragging) {
      setIdle(false);
      return;
    }
    let timer = window.setTimeout(() => setIdle(true), 3200);
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 3200);
    };
    window.addEventListener("pointermove", wake, { passive: true });
    window.addEventListener("pointerdown", wake, { passive: true });
    window.addEventListener("keydown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [playing, prefs.hideIdle, panel, dragging]);

  // Auto-scroll active line in Lines sheet
  useEffect(() => {
    if (panel === "lines" && activeLineElRef.current) {
      activeLineElRef.current.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [panel, curIdx]);

  const ensureAudioAnalyser = useCallback(() => {
    const el = audioRef.current;
    if (!el || audioCtxRef.current) {
      if (audioCtxRef.current?.state === "suspended") {
        void audioCtxRef.current.resume().catch(() => {});
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const src = ctx.createMediaElementSource(el);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      analyser.smoothingTimeConstant = 0.65;
      src.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      sourceNodeRef.current = src;
      analyserRef.current = analyser;
      freqBufRef.current = new Uint8Array(analyser.frequencyBinCount);
    } catch {
      // fallback to synthetic breathing if Web Audio is blocked
    }
  }, []);

  // Main animation loop: smooth playback clock + audio-reactive --lvl glow variable
  useEffect(() => {
    let raf = 0;
    const loop = (now: number) => {
      // 1. Update lyric clock smoothly
      if (sourceKind === "local" && audioRef.current && !audioRef.current.paused) {
        const t = audioRef.current.currentTime;
        const d = audioRef.current.duration || 0;
        const cur = linesRef.current;
        const eff = t + LEAD + syncOffset;
        const i = lineAt(cur, eff);
        setPos((prev) => (Math.abs(prev - t) > 0.08 ? t : prev));
        if (d && Math.abs(durRef.current - d) > 0.2) setDur(d);
        setCurIdx((prev) => (prev !== i ? i : prev));
        const w = i >= 0 ? wordsAt(cur[i], eff) : 0;
        setSung((prev) => (prev !== w ? w : prev));
      } else if (sourceKind === "demo" && demoPlayingRef.current) {
        const dt = demoLastRef.current ? Math.min(0.25, (now - demoLastRef.current) / 1000) : 0;
        demoLastRef.current = now;
        demoPosRef.current += dt;
        if (demoPosRef.current >= DEMO_DURATION) demoPosRef.current = 0;
        const t = demoPosRef.current;
        const cur = linesRef.current;
        const eff = t + LEAD + syncOffset;
        const i = lineAt(cur, eff);
        setPos((prev) => (Math.abs(prev - t) > 0.08 ? t : prev));
        setCurIdx((prev) => (prev !== i ? i : prev));
        const w = i >= 0 ? wordsAt(cur[i], eff) : 0;
        setSung((prev) => (prev !== w ? w : prev));
      } else if (sourceKind === "spotify" && spClockRef.current.playing) {
        const elapsed = Math.max(0, (performance.now() - spClockRef.current.at) / 1000);
        const t = Math.min(spClockRef.current.dur || Infinity, spClockRef.current.pos + elapsed);
        const cur = linesRef.current;
        const eff = t + LEAD + syncOffset;
        const i = lineAt(cur, eff);
        setPos((prev) => (Math.abs(prev - t) > 0.12 ? t : prev));
        setCurIdx((prev) => (prev !== i ? i : prev));
        const w = i >= 0 ? wordsAt(cur[i], eff) : 0;
        setSung((prev) => (prev !== w ? w : prev));
      } else {
        demoLastRef.current = 0;
      }

      // 2. Drive backlit's --lvl glow variable without triggering React re-renders
      const stage = stageRef.current;
      if (stage) {
        if (lowGpu || reduceMotion) {
          stage.style.setProperty("--lvl", playing ? "0.46" : "0.28");
        } else {
          pulseRef.current *= 0.93;
          let target = playing
            ? 0.36 + 0.14 * Math.sin(now / 760)
            : 0.28 + 0.08 * Math.sin(now / 1400);

          if (sourceKind === "local" && playing && analyserRef.current && freqBufRef.current) {
            analyserRef.current.getByteFrequencyData(freqBufRef.current);
            let sum = 0;
            for (let b = 1; b <= 6; b++) sum += freqBufRef.current[b];
            const bass = sum / (6 * 255);
            meterFloorRef.current = Math.min(bass, meterFloorRef.current * 0.996 + bass * 0.004);
            meterPeakRef.current = Math.max(bass, meterPeakRef.current * 0.992 + bass * 0.008, meterFloorRef.current + 0.15);
            const norm = Math.max(0, Math.min(1, (bass - meterFloorRef.current) / Math.max(0.12, meterPeakRef.current - meterFloorRef.current)));
            const prev = meterLevelRef.current;
            const k = norm > prev ? 0.55 : 0.09;
            meterLevelRef.current = prev + (norm - prev) * k;
            target = meterLevelRef.current;
          }
          const finalLvl = Math.max(0.12, Math.min(1, target * 0.82 + pulseRef.current * 0.32));
          stage.style.setProperty("--lvl", finalLvl.toFixed(3));
        }
      }

      raf = window.requestAnimationFrame(loop);
    };
    raf = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(raf);
  }, [sourceKind, syncOffset, playing, lowGpu, reduceMotion]);

  const loadSpotifyStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/spotify/status");
      if (!res.ok) return;
      const data = (await res.json()) as { ok: boolean } & SpotifyStatus;
      if (data.ok) setSp(data);
    } catch {
      // worker might not be running during pure vite preview
    }
  }, []);

  const loadLibrary = useCallback(async (tab: LibraryTab) => {
    setSpError(null);
    const endpoint =
      tab === "recent"
        ? "/api/spotify/recently-played"
        : tab === "liked"
          ? "/api/spotify/liked-tracks"
          : tab === "albums"
            ? "/api/spotify/albums"
            : "/api/spotify/playlists";
    try {
      const res = await fetch(endpoint);
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (data.error) setSpError(data.error);
        return;
      }
      if (tab === "recent") setSpRecent(data.items ?? []);
      else if (tab === "liked") setSpLiked(data.items ?? []);
      else if (tab === "albums") setSpAlbums(data.items ?? []);
      else setSpPlaylists(data.items ?? []);
    } catch {
      setSpError("Could not load Spotify library.");
    }
  }, []);

  useEffect(() => {
    void loadSpotifyStatus();
    const errParam = new URLSearchParams(window.location.search).get("spotify_error");
    if (errParam) setSpError(`Spotify sign-in returned: ${errParam}`);
  }, [loadSpotifyStatus]);

  async function unlockSpotify(e: FormEvent) {
    e.preventDefault();
    setSpError(null);
    setGateBusy(true);
    try {
      const res = await fetch("/api/token/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: gateEmail.trim(), token: gateToken.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setSpError(data.error || "Invalid email or access token.");
        return;
      }
      setGateToken("");
      await loadSpotifyStatus();
    } catch {
      setSpError("Could not reach the verification API.");
    } finally {
      setGateBusy(false);
    }
  }

  async function lockSession() {
    await fetch("/api/access/logout", { method: "POST" });
    setSp((prev) =>
      prev
        ? {
            ...prev,
            accessGranted: false,
            connected: false,
            syncEnabled: false,
            recentlyPlayedEnabled: false,
            libraryEnabled: false,
          }
        : null,
    );
    setSpTrack(null);
    setSpRecent([]);
    setSpLiked([]);
    setSpAlbums([]);
    setSpPlaylists([]);
    if (sourceKind === "spotify") {
      setPlaying(false);
      spClockRef.current.playing = false;
    }
  }

  // Poll Spotify currently playing ONLY when user explicitly toggled syncEnabled ON
  useEffect(() => {
    if (!sp?.accessGranted || !sp.connected || !sp.syncEnabled) return;
    let active = true;
    let lastKey = "";
    const poll = async () => {
      try {
        const res = await fetch("/api/spotify/now-playing");
        if (res.status === 403) {
          void loadSpotifyStatus();
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok: boolean;
          playing: boolean;
          track: { title: string; artist: string; duration: number; position: number; art: string | null } | null;
          lastTrack?: { title: string; artist: string; art: string | null } | null;
        };
        if (!active || !data.ok || !data.track) {
          if (sourceKindRef.current === "spotify") {
            setPlaying(false);
            spClockRef.current.playing = false;
          }
          const last = data.lastTrack;
          if (active && last) {
            setSpTrack((prev) => prev ?? { title: last.title, artist: last.artist, art: last.art, playing: false, last: true });
          }
          return;
        }
        // A paused Spotify session must not take the stage from a local file that is playing.
        if (!data.playing && audioRef.current && !audioRef.current.paused) {
          lastKey = "";
          return;
        }
        demoPlayingRef.current = false;
        setSourceKind("spotify");
        setPlaying(data.playing);
        spClockRef.current = {
          pos: data.track.position,
          at: performance.now(),
          dur: data.track.duration,
          playing: data.playing,
        };
        setPos(data.track.position);
        setDur(data.track.duration);
        setSpTrack({ title: data.track.title, artist: data.track.artist, art: data.track.art, playing: data.playing });
        const key = `${data.track.title}|${data.track.artist}`;
        if (key !== lastKey) {
          lastKey = key;
          setTitle(data.track.title);
          setArtist(data.track.artist);
          setCoverArt(data.track.art);
          setStatusNote("Synced from Spotify");
          const lyr = await fetchLyrics(data.track.title, data.track.artist, data.track.duration);
          if (!active || key !== lastKey) return;
          linesRef.current = lyr;
          setLines(lyr);
          if (data.track.art) {
            const pal = await extractPaletteFromUrl(data.track.art);
            if (active && key === lastKey && pal) setArtPalette(pal);
          }
        }
        const cur = linesRef.current;
        const eff = data.track.position + LEAD + readSyncOffset(data.track.title, data.track.artist);
        const i = lineAt(cur, eff);
        setCurIdx(i);
        setSung(i >= 0 ? wordsAt(cur[i], eff) : 0);
      } catch {
        // ignore transient poll errors
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 2000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [sp?.accessGranted, sp?.connected, sp?.syncEnabled, loadSpotifyStatus]);

  async function toggleSpotifySetting(
    key: "syncEnabled" | "recentlyPlayedEnabled" | "libraryEnabled",
    value: boolean,
  ) {
    setSpError(null);
    const res = await fetch("/api/spotify/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ [key]: value }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setSpError(data.error || "Could not update toggle.");
      return;
    }
    setSp((prev) => (prev ? { ...prev, [key]: value } : prev));
    if (key === "recentlyPlayedEnabled") {
      if (value) void loadLibrary("recent");
      else setSpRecent([]);
    }
    if (key === "libraryEnabled") {
      if (value) {
        void loadLibrary("liked");
        void loadLibrary("albums");
        void loadLibrary("playlists");
      } else {
        setSpLiked([]);
        setSpAlbums([]);
        setSpPlaylists([]);
      }
    }
  }

  async function unlinkSpotify() {
    await fetch("/api/spotify/unlink", { method: "POST" });
    setSp((prev) =>
      prev
        ? {
            ...prev,
            connected: false,
            syncEnabled: false,
            recentlyPlayedEnabled: false,
            libraryEnabled: false,
          }
        : null,
    );
    setSpTrack(null);
    setSpRecent([]);
    setSpLiked([]);
    setSpAlbums([]);
    setSpPlaylists([]);
    if (sourceKind === "spotify") {
      setPlaying(false);
      spClockRef.current.playing = false;
    }
  }

  const startDemo = useCallback(() => {
    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
    demoPosRef.current = 0;
    demoLastRef.current = 0;
    demoPlayingRef.current = true;
    setSourceKind("demo");
    setTitle("Violet Glass");
    setArtist("Lumos Stage Preview");
    setCoverArt(null);
    setArtPalette(DEMO_PALETTE);
    setLines(DEMO_LINES);
    linesRef.current = DEMO_LINES;
    setDur(DEMO_DURATION);
    setPos(0);
    setCurIdx(0);
    setSung(1);
    setPlaying(true);
    setStatusNote("Sample preview — drop any song to play your own");
    setPanel(null);
  }, []);

  const handleFiles = useCallback(
    async (fileList: File[]) => {
      const media = fileList.find((f) => f.type.startsWith("audio/") || f.type === "video/mp4" || MEDIA_EXT.test(f.name));
      const lrcFile = fileList.find((f) => /\.lrc$/i.test(f.name));
      const imgFile = fileList.find((f) => f.type.startsWith("image/") || IMAGE_EXT.test(f.name));

      if (imgFile) {
        if (artBlobUrlRef.current) URL.revokeObjectURL(artBlobUrlRef.current);
        const artUrl = URL.createObjectURL(imgFile);
        artBlobUrlRef.current = artUrl;
        setCoverArt(artUrl);
        const pal = await extractPaletteFromUrl(artUrl);
        if (pal) setArtPalette(pal);
      }

      if (!media) {
        if (lrcFile) {
          const parsed = withWords(parseLrc(await lrcFile.text()));
          setLines(parsed);
          linesRef.current = parsed;
          setStatusNote(`Using lyrics from ${lrcFile.name}`);
          setPanel(null);
        }
        return;
      }

      demoPlayingRef.current = false;
      spClockRef.current.playing = false;
      if (audioBlobUrlRef.current) URL.revokeObjectURL(audioBlobUrlRef.current);
      const url = URL.createObjectURL(media);
      audioBlobUrlRef.current = url;
      setSourceKind("local");

      if (audioRef.current) {
        audioRef.current.src = url;
        ensureAudioAnalyser();
        void audioRef.current.play().catch(() => {});
      }

      const guess = guessFromFilename(media.name);
      setTitle(guess.title);
      setArtist(guess.artist);
      if (!imgFile) {
        setCoverArt(null);
        setArtPalette(DEFAULT_PALETTE);
      }
      setPos(0);
      setCurIdx(-1);
      setSung(0);
      saveRecent({ name: media.name, title: guess.title, artist: guess.artist, playedAt: Date.now() });
      setRecents(readRecents());
      setPanel(null);

      if (lrcFile) {
        const parsed = withWords(parseLrc(await lrcFile.text()));
        setLines(parsed);
        linesRef.current = parsed;
        setStatusNote(`Using lyrics from ${lrcFile.name}`);
      } else {
        setStatusNote("Finding lyrics…");
        const lyr = await fetchLyrics(guess.title, guess.artist, audioRef.current?.duration || 200);
        setLines(lyr);
        linesRef.current = lyr;
        setStatusNote(lyr.length ? "Synced lyrics from LRCLIB" : "No synced lyrics found for this song.");
      }
    },
    [ensureAudioAnalyser],
  );

  async function handleManualLookup(e?: FormEvent) {
    e?.preventDefault();
    const q = manualQuery.trim();
    if (!q) return;
    setStatusNote("Finding lyrics…");
    const cleaned = q.replace(/https?:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]+).*/, "$1");
    const guess = guessFromFilename(cleaned);
    const lyr = await fetchLyrics(guess.title || cleaned, guess.artist, 200);
    demoPlayingRef.current = false;
    setSourceKind("lookup");
    setTitle(guess.title || q);
    setArtist(guess.artist);
    setLines(lyr);
    linesRef.current = lyr;
    setCurIdx(lyr.length ? 0 : -1);
    setSung(Infinity);
    setStatusNote(lyr.length ? "Synced lyrics from LRCLIB" : "No synced lyrics found. Check the spelling.");
    if (lyr.length) setPanel(null);
  }

  const togglePlay = useCallback(() => {
    if (sourceKind === "local" && audioRef.current) {
      if (audioRef.current.paused) {
        ensureAudioAnalyser();
        void audioRef.current.play().catch(() => {});
      } else {
        audioRef.current.pause();
      }
    } else if (sourceKind === "demo") {
      const next = !demoPlayingRef.current;
      demoPlayingRef.current = next;
      demoLastRef.current = 0;
      setPlaying(next);
    } else if (sourceKind === "none") {
      startDemo();
    }
  }, [sourceKind, ensureAudioAnalyser, startDemo]);

  const nudgeSync = useCallback(
    (delta: number) => {
      setSyncOffset((prev) => {
        const next = Math.max(-10, Math.min(10, Number((prev + delta).toFixed(1))));
        saveSyncOffset(title, artist, next);
        return next;
      });
    },
    [title, artist],
  );

  const toggleFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else {
      void el.requestFullscreen?.().catch(() => {});
    }
  }, []);

  const seekTo = useCallback(
    (targetSec: number) => {
      const clamped = Math.max(0, dur ? Math.min(dur, targetSec) : targetSec);
      if (sourceKind === "local" && audioRef.current) {
        audioRef.current.currentTime = clamped;
        ensureAudioAnalyser();
        void audioRef.current.play().catch(() => {});
        setPos(clamped);
      } else if (sourceKind === "demo") {
        demoPosRef.current = clamped;
        demoLastRef.current = 0;
        setPos(clamped);
        demoPlayingRef.current = true;
        setPlaying(true);
      } else if (sourceKind === "lookup") {
        const i = lineAt(linesRef.current, clamped + LEAD + syncOffset);
        setCurIdx(i);
        setSung(Infinity);
        setPos(clamped);
      }
    },
    [sourceKind, dur, ensureAudioAnalyser, syncOffset],
  );

  const onProgressClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (!dur || sourceKind === "spotify") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(frac * dur);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        if (sourceKind === "local" || sourceKind === "demo" || sourceKind === "none") {
          e.preventDefault();
          togglePlay();
        }
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key === "l" || e.key === "L") {
        e.preventDefault();
        setPanel((p) => (p === "lines" ? null : "lines"));
      } else if (e.key === "s" || e.key === "S") {
        e.preventDefault();
        setPanel((p) => (p === "styles" ? null : "styles"));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        nudgeSync(-0.5);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        nudgeSync(0.5);
      } else if (e.key === "Escape") {
        setPanel((p) => (p !== null ? null : p));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sourceKind, togglePlay, toggleFullscreen, nudgeSync]);

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files];
    if (files.length) void handleFiles(files);
  };

  // Active lyric style (with Mix mode rotating every 4 lines)
  const effectiveStyle: LyricStyle = useMemo(() => {
    if (!prefs.mixMode) return prefs.style;
    const base = STYLE_ORDER.indexOf(prefs.style);
    const step = curIdx >= 0 ? Math.floor(curIdx / 4) : 0;
    return STYLE_ORDER[(Math.max(0, base) + step) % STYLE_ORDER.length];
  }, [prefs.mixMode, prefs.style, curIdx]);

  const glowA = activeColors[0] ?? DEFAULT_PALETTE[0];
  const glowB = activeColors[1] ?? glowA;
  const glowC = activeColors[2] ?? "#f3eef8";
  const glowStops = [...activeColors, activeColors[0] ?? glowA].join(", ");
  const glowThickness = GLOW_THICKNESS[prefs.glowPreset];
  const showHaze = prefs.backdropMode === "haze" || (prefs.backdropMode === "auto" && Boolean(coverArt));

  const stageCss = {
    "--glow-a": glowA,
    "--glow-b": glowB,
    "--glow-c": glowC,
    "--grad": `conic-gradient(from var(--spin), ${glowStops})`,
    "--th": `${glowThickness}px`,
    "--pow": String(prefs.brightness),
    "--lyric-scale": String(prefs.lyricScale),
  } as CSSProperties;

  const curLine = curIdx >= 0 ? lines[curIdx] : null;
  const prevLine = curIdx > 0 ? lines[curIdx - 1] : null;
  const nextLine = curIdx >= 0 ? lines[curIdx + 1] : lines[0] ?? null;
  const progressPct = dur > 0 ? Math.max(0, Math.min(1, pos / dur)) : 0;

  // Build grouped 2-and-2 thread slice (up to 6 visible lines, skipping empty gaps except active)
  const threadItems = useMemo(() => {
    if (curIdx < 0 || !lines.length) return [];
    const shown: { idx: number; line: Line; age: number; isRight: boolean }[] = [];
    for (let i = curIdx; i >= 0 && shown.length < 6; i--) {
      if (lines[i].text || i === curIdx) {
        shown.push({
          idx: i,
          line: lines[i],
          age: shown.length,
          isRight: i % 4 >= 2,
        });
      }
    }
    return shown.reverse();
  }, [lines, curIdx]);

  const renderLyrics = () => {
    if (prefs.lyricsHidden || !lines.length) return null;

    if (curIdx < 0) {
      return (
        <div className={`wl-lyric-wrap is-${prefs.align}`}>
          <div className="wl-waiting">
            <Dots />
            {nextLine?.text && <div className="wl-waiting-next">{nextLine.text}</div>}
          </div>
        </div>
      );
    }

    if (effectiveStyle === "thread") {
      return (
        <div className={`wl-lyric-wrap is-${prefs.align}`} key="style-thread">
          <div className={`wl-thread is-${prefs.align}`}>
            {threadItems.map((item, posInList) => {
              const prev = threadItems[posInList - 1];
              const next = threadItems[posInList + 1];
              const samePrev = prev && prev.isRight === item.isRight;
              const sameNext = next && next.isRight === item.isRight;
              const words = item.line.words ?? [];
              const k = words.length ? Math.max(1, Math.min(words.length, sung)) : 0;
              return (
                <div
                  key={`${item.idx}-${item.line.t}`}
                  className={[
                    "wl-trow",
                    item.isRight ? "is-right" : "is-left",
                    samePrev ? "tight-top" : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                  data-age={item.age}
                >
                  <div
                    className={[
                      "wl-bubble",
                      item.isRight ? "is-right" : "is-left",
                      item.age === 0 ? "is-now" : "",
                      samePrev ? "g-prev" : "",
                      sameNext ? "g-next" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                  >
                    {!item.line.text ? (
                      <Dots />
                    ) : item.age === 0 && words.length ? (
                      words.slice(0, k).map((w, wi) => (
                        <span key={wi} className={`wl-bw-pop${wi === k - 1 ? " is-new" : ""}`}>
                          {w.text}
                        </span>
                      ))
                    ) : (
                      <span className="wl-bt">{item.line.text}</span>
                    )}
                  </div>
                </div>
              );
            })}
            <div className={`wl-thread-chip${prefs.align === "center" ? " is-center" : ""}`}>
              {coverArt ? (
                <img src={coverArt} alt="" className="wl-chip-art" />
              ) : (
                <span className="wl-chip-dot" />
              )}
              <span className="wl-chip-text">
                {title}
                {artist ? ` — ${artist}` : ""}
              </span>
            </div>
          </div>
        </div>
      );
    }

    if (effectiveStyle === "sing") {
      const words = curLine?.words ?? [];
      return (
        <div className={`wl-lyric-wrap is-${prefs.align}`} key="style-sing">
          <div className={`wl-sing is-${prefs.align}`}>
            <div className="wl-sing-line" key={curIdx}>
              {!curLine?.text ? (
                <Dots />
              ) : words.length ? (
                words.map((w, i) => (
                  <span key={i} className={`wl-sw${i < sung ? " is-sung" : ""}`}>
                    {w.text}
                  </span>
                ))
              ) : (
                curLine.text
              )}
            </div>
            {nextLine?.text && (
              <div className="wl-sing-next" key={`n-${curIdx}`}>
                {nextLine.text}
              </div>
            )}
          </div>
        </div>
      );
    }

    if (effectiveStyle === "poster") {
      const words = curLine?.words ?? [];
      return (
        <div className={`wl-lyric-wrap is-${prefs.align}`} key="style-poster">
          <div className={`wl-poster is-${prefs.align}`}>
            <div className="wl-poster-rule">
              <span>{title}</span>
              {artist && <span>{artist}</span>}
            </div>
            {prevLine?.text && <div className="wl-poster-prev">{prevLine.text}</div>}
            <div className="wl-poster-main" key={curIdx}>
              {!curLine?.text ? (
                <Dots />
              ) : words.length ? (
                words.map((w, i) => (
                  <span
                    key={i}
                    className={`wl-pw${i < sung ? " is-sung" : ""}${i === sung - 1 ? " is-now" : ""}`}
                  >
                    {w.text.trim()}
                  </span>
                ))
              ) : (
                curLine.text
              )}
            </div>
            {nextLine?.text && <div className="wl-poster-next">{nextLine.text}</div>}
          </div>
        </div>
      );
    }

    if (effectiveStyle === "flash") {
      const words = curLine?.words ?? [];
      const activeIdx = words.length ? Math.max(0, Math.min(words.length - 1, sung - 1)) : 0;
      const wordText = words.length ? words[activeIdx]?.text.trim() : curLine?.text ?? "";
      const tone = (curIdx + activeIdx) % 3;
      return (
        <div className={`wl-lyric-wrap is-${prefs.align}`} key="style-flash">
          <div className={`wl-flash is-${prefs.align}`}>
            {!curLine?.text ? (
              <Dots />
            ) : (
              <>
                <div
                  key={`${curIdx}-${activeIdx}`}
                  className={`wl-flash-word tone-${tone}`}
                >
                  {wordText || "···"}
                </div>
                <div className="wl-flash-context">
                  {words.length
                    ? words.map((w, i) => (
                        <span key={i} className={i < sung ? "is-lit" : ""}>
                          {w.text}
                        </span>
                      ))
                    : curLine.text}
                </div>
              </>
            )}
          </div>
        </div>
      );
    }

    if (effectiveStyle === "neon") {
      const words = curLine?.words ?? [];
      return (
        <div className={`wl-lyric-wrap is-${prefs.align}`} key="style-neon">
          <div className={`wl-neon is-${prefs.align}`}>
            <div className="wl-neon-wash" aria-hidden="true" />
            {prevLine?.text && <div className="wl-neon-ghost">{prevLine.text}</div>}
            <div className="wl-neon-main" key={curIdx}>
              {!curLine?.text ? (
                <Dots />
              ) : words.length ? (
                words.map((w, i) => (
                  <span
                    key={i}
                    className={`wl-nw${i < sung ? " is-lit" : ""}${i === sung - 1 ? " is-hot" : ""}`}
                  >
                    {w.text}
                  </span>
                ))
              ) : (
                <span className="wl-nw is-lit">{curLine.text}</span>
              )}
            </div>
            {nextLine?.text && <div className="wl-neon-next">{nextLine.text}</div>}
          </div>
        </div>
      );
    }

    // Vinyl: spinning record alongside crisp lyrics
    const words = curLine?.words ?? [];
    return (
      <div className="wl-lyric-wrap is-vinyl" key="style-vinyl">
        <div className={`wl-vinyl${prefs.align === "left" ? " is-left" : ""}`}>
          <div className="wl-disc-wrap" aria-hidden="true">
            <div className={`wl-disc${playing && !reduceMotion ? " is-spinning" : ""}`}>
              <div className="wl-disc-sheen" />
              <div className="wl-disc-label">
                {coverArt ? (
                  <img src={coverArt} alt="" />
                ) : (
                  <div className="wl-disc-label-grad">
                    <span>{(title || "Lumos").slice(0, 18)}</span>
                  </div>
                )}
                <i className="wl-disc-hole" />
              </div>
            </div>
          </div>
          <div className={`wl-vinyl-lyrics is-${prefs.align}`}>
            <div className="wl-vinyl-meta">
              {title}
              {artist ? ` · ${artist}` : ""}
            </div>
            {prevLine?.text && <div className="wl-vinyl-prev">{prevLine.text}</div>}
            <div className="wl-vinyl-cur" key={curIdx}>
              {!curLine?.text ? (
                <Dots />
              ) : words.length ? (
                words.map((w, i) => (
                  <span key={i} className={`wl-sw${i < sung ? " is-sung" : ""}`}>
                    {w.text}
                  </span>
                ))
              ) : (
                curLine.text
              )}
            </div>
            {nextLine?.text && <div className="wl-vinyl-next">{nextLine.text}</div>}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={stageRef}
      className={[
        "wl-stage",
        idle ? "is-idle" : "",
        lowGpu ? "is-low-gpu" : "",
        reduceMotion ? "is-still" : "",
        dragging ? "is-dragging" : "",
      ]
        .filter(Boolean)
        .join(" ")}
      style={stageCss}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {/* Hidden persistent audio element */}
      <audio
        ref={audioRef}
        hidden
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)}
      />

      {/* Backdrop: dark canvas or lush cover haze */}
      <div className={`wl-backdrop${showHaze ? " has-haze" : ""}`} aria-hidden="true">
        {showHaze && coverArt ? (
          <img src={coverArt} alt="" className="wl-haze-img" />
        ) : showHaze ? (
          <div className="wl-haze-aura" />
        ) : null}
        <div className="wl-vignette" />
      </div>

      {/* Backlit 3-layer rotating edge glow (bloom + soft + edge) */}
      <div
        className={`wl-glow${!lowGpu && !reduceMotion ? " is-rotating" : ""}`}
        aria-hidden="true"
      >
        {!lowGpu && (
          <div className="wl-gl wl-bloom">
            <div className="wl-ring" />
          </div>
        )}
        <div className="wl-gl wl-soft">
          <div className="wl-ring" />
        </div>
        <div className="wl-gl wl-edge">
          <div className="wl-ring" />
        </div>
      </div>

      {/* Subtle top chrome (auto-hides on idle) */}
      <header className="wl-topbar">
        <button type="button" className="wl-pill-btn" onClick={goHome} aria-label="Back to Lumos home">
          <Ico name="back" size={14} />
          <img src="/icon.svg" alt="" className="wl-top-logo" />
          <span>Lumos</span>
        </button>

        <div className="wl-top-status">
          {sourceKind === "demo" && <span className="wl-tag">Example preview</span>}
          {sourceKind === "spotify" && (
            <span className="wl-tag is-live">
              <i className="wl-live-dot" />
              Spotify
            </span>
          )}
          <span className="wl-status-text">{statusNote}</span>
        </div>

        <button
          type="button"
          className="wl-pill-btn"
          onClick={() => setPanel((p) => (p === "sources" ? null : "sources"))}
        >
          <Ico name="upload" size={14} />
          <span>Add song</span>
        </button>
      </header>

      {/* Main full-screen lyric stage */}
      <main
        className="wl-center"
        onClick={() => {
          if (panel !== null) setPanel(null);
        }}
      >
        {sourceKind === "none" && !lines.length ? (
          <div className="wl-empty">
            <div className="wl-empty-eyebrow">Web Stage</div>
            <h1>Drop a song into the dark room.</h1>
            <p>
              MP3, M4A, FLAC, WAV, OGG or MP4 with an optional .lrc file — stays right in your
              browser. Or follow Spotify and try all six lyric styles.
            </p>
            <div className="wl-empty-actions">
              <label className="btn btn-primary wl-file-cta">
                <input
                  type="file"
                  accept="audio/*,video/mp4,.lrc,.mp3,.m4a,.flac,.wav,.ogg,.opus,.mp4,image/*"
                  multiple
                  hidden
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const files = [...(e.target.files ?? [])];
                    e.target.value = "";
                    if (files.length) void handleFiles(files);
                  }}
                />
                <Ico name="upload" size={15} />
                Choose audio file
              </label>
              <button type="button" className="btn" onClick={startDemo}>
                <Ico name="play" size={14} />
                Preview styles
              </button>
              <button type="button" className="btn" onClick={() => setPanel("sources")}>
                Spotify &amp; lyrics
              </button>
            </div>
            <form className="wl-empty-lookup" onSubmit={(e) => void handleManualLookup(e)}>
              <input
                className="input"
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Look up lyrics: Artist - Song"
                aria-label="Look up lyrics by artist and song"
              />
              <button type="submit" className="btn btn-sm">
                Find
              </button>
            </form>
          </div>
        ) : prefs.lyricsHidden ? (
          <div className="wl-light-only-note">Light only — lyrics hidden</div>
        ) : lines.length ? (
          renderLyrics()
        ) : (
          <div className="wl-empty wl-empty-compact">
            <div className="wl-empty-eyebrow">{title}</div>
            <h2>{statusNote}</h2>
            <button type="button" className="btn btn-sm" onClick={() => setPanel("sources")}>
              Look up lyrics or attach .lrc
            </button>
          </div>
        )}
      </main>

      {/* Drag-and-drop overlay */}
      {dragging && (
        <div className="wl-drop-overlay" aria-hidden="true">
          <div className="wl-drop-box">
            <Ico name="upload" size={28} />
            <strong>Drop audio, .lrc lyrics, or cover art</strong>
            <span>Nothing leaves your browser.</span>
          </div>
        </div>
      )}

      {/* Horizontal visual Lyric Styles Picker Drawer */}
      {panel === "styles" && (
        <section className="wl-style-drawer" aria-label="Lyric styles">
          <div className="wl-drawer-head">
            <div className="wl-drawer-title">
              <strong>Lyric styles</strong>
              <span>Pick a visual mood or rotate automatically with Mix mode</span>
            </div>
            <button type="button" className="wl-icon-btn" onClick={() => setPanel(null)} aria-label="Close styles">
              <Ico name="close" size={16} />
            </button>
          </div>

          <div className="wl-style-cards">
            {STYLE_ORDER.map((id) => {
              const active = prefs.style === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`wl-style-card${active ? " is-active" : ""}`}
                  onClick={() => updatePref("style", id)}
                >
                  <StyleMiniPreview id={id} />
                  <div className="wl-sc-meta">
                    <strong>{STYLE_META[id].label}</strong>
                    <span>{STYLE_META[id].hint}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="wl-drawer-controls">
            <label className="wl-mix-toggle">
              <input
                type="checkbox"
                checked={prefs.mixMode}
                onChange={(e) => updatePref("mixMode", e.target.checked)}
              />
              <span>Mix: a new style every few lines</span>
            </label>

            <div className="wl-ctrl-group">
              <span className="wl-ctrl-lbl">Backdrop</span>
              <div className="wl-seg">
                {(
                  [
                    ["auto", "Auto"],
                    ["dark", "Dark"],
                    ["haze", "Cover Haze"],
                  ] as [BackdropMode, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    className={prefs.backdropMode === id ? "is-on" : ""}
                    onClick={() => updatePref("backdropMode", id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="wl-ctrl-group wl-ctrl-slider">
              <span className="wl-ctrl-lbl">Size</span>
              <input
                type="range"
                min={0.75}
                max={1.35}
                step={0.05}
                value={prefs.lyricScale}
                onChange={(e) => updatePref("lyricScale", Number(e.target.value))}
                aria-label="Lyric size"
              />
              <span className="wl-ctrl-val">{Math.round(prefs.lyricScale * 100)}%</span>
            </div>

            <div className="wl-ctrl-group">
              <span className="wl-ctrl-lbl">Align</span>
              <div className="wl-seg">
                <button
                  type="button"
                  className={prefs.align === "left" ? "is-on" : ""}
                  onClick={() => updatePref("align", "left")}
                >
                  Left
                </button>
                <button
                  type="button"
                  className={prefs.align === "center" ? "is-on" : ""}
                  onClick={() => updatePref("align", "center")}
                >
                  Center
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Minimal Light & Lyrics Popover */}
      {panel === "light" && (
        <aside className="wl-sheet wl-light-sheet" aria-label="Light and lyrics">
          <div className="wl-sheet-head">
            <h3>Light and lyrics</h3>
            <button type="button" className="wl-icon-btn" onClick={() => setPanel(null)} aria-label="Close">
              <Ico name="close" size={16} />
            </button>
          </div>

          <div className="wl-field-lbl">Colours</div>
          <div className="wl-swatches">
            {Object.entries(PRESETS).map(([name, cols]) => (
              <button
                key={name}
                type="button"
                className={`wl-swatch-btn${prefs.palettePreset === name ? " is-on" : ""}`}
                onClick={() => updatePref("palettePreset", name)}
              >
                <span
                  className="wl-swatch-dot"
                  style={{
                    background: cols.length
                      ? `linear-gradient(135deg, ${cols[0]}, ${cols[1] ?? cols[0]})`
                      : "conic-gradient(#ff2fb3, #8f3dff, #2fa8ff, #b6ff3b, #ff6a2b, #ff2fb3)",
                  }}
                />
                <span>{name === "from the art" ? "Album art" : name[0].toUpperCase() + name.slice(1)}</span>
              </button>
            ))}
          </div>

          <div className="wl-field-lbl">Glow size</div>
          <div className="wl-seg wl-seg-full">
            {(["thin", "medium", "thick"] as GlowPreset[]).map((p) => (
              <button
                key={p}
                type="button"
                className={prefs.glowPreset === p ? "is-on" : ""}
                onClick={() => updatePref("glowPreset", p)}
              >
                {p[0].toUpperCase() + p.slice(1)}
              </button>
            ))}
          </div>

          <div className="wl-range-row">
            <div className="wl-field-lbl">Brightness</div>
            <span className="wl-ctrl-val">{Math.round(prefs.brightness * 100)}%</span>
          </div>
          <input
            type="range"
            className="wl-range"
            min={0.3}
            max={1.3}
            step={0.05}
            value={prefs.brightness}
            onChange={(e) => updatePref("brightness", Number(e.target.value))}
            aria-label="Glow brightness"
          />

          <button
            type="button"
            className="btn btn-sm wl-quick-styles"
            onClick={() => setPanel("styles")}
          >
            <Ico name="spark" size={14} />
            Open visual lyric styles ({STYLE_META[effectiveStyle].label})
          </button>

          <div className="wl-field-lbl">Align</div>
          <div className="wl-seg wl-seg-full">
            <button
              type="button"
              className={prefs.align === "left" ? "is-on" : ""}
              onClick={() => updatePref("align", "left")}
            >
              Left
            </button>
            <button
              type="button"
              className={prefs.align === "center" ? "is-on" : ""}
              onClick={() => updatePref("align", "center")}
            >
              Center
            </button>
          </div>

          <div className="wl-checks">
            <label className="wl-check">
              <span>Hide lyrics, light only</span>
              <input
                type="checkbox"
                checked={prefs.lyricsHidden}
                onChange={(e) => updatePref("lyricsHidden", e.target.checked)}
              />
            </label>
            <label className="wl-check">
              <span>Hide controls while playing</span>
              <input
                type="checkbox"
                checked={prefs.hideIdle}
                onChange={(e) => updatePref("hideIdle", e.target.checked)}
              />
            </label>
            <label className="wl-check">
              <span>Use less graphics power</span>
              <input type="checkbox" checked={lowGpu} onChange={(e) => onLowGpuChange(e.target.checked)} />
            </label>
            <label className="wl-check">
              <span>Reduce motion</span>
              <input type="checkbox" checked={reduceMotion} onChange={(e) => setReduceMotion(e.target.checked)} />
            </label>
          </div>
        </aside>
      )}

      {/* All Lines / Sync Sheet */}
      {panel === "lines" && (
        <aside className="wl-sheet wl-lines-sheet" aria-label="All lyric lines">
          <div className="wl-sheet-head">
            <h3>Lines &amp; sync</h3>
            <button type="button" className="wl-icon-btn" onClick={() => setPanel(null)} aria-label="Close">
              <Ico name="close" size={16} />
            </button>
          </div>
          <div className="wl-sync-row">
            <span>Timing offset</span>
            <div className="wl-sync-pill">
              <button type="button" onClick={() => nudgeSync(-0.5)} aria-label="Delay lyrics half second">
                −
              </button>
              <span>{syncOffset === 0 ? "0.0 s" : `${syncOffset > 0 ? "+" : ""}${syncOffset.toFixed(1)} s`}</span>
              <button type="button" onClick={() => nudgeSync(0.5)} aria-label="Advance lyrics half second">
                +
              </button>
            </div>
          </div>
          <div className="wl-lines-list">
            {lines.length ? (
              lines.map((l, i) => (
                <button
                  key={`${i}-${l.t}`}
                  ref={i === curIdx ? activeLineElRef : null}
                  type="button"
                  className={`wl-line-row${i === curIdx ? " is-on" : ""}`}
                  disabled={sourceKind === "spotify"}
                  onClick={() => seekTo(l.t - syncOffset - LEAD + 0.05)}
                >
                  <span className="wl-line-ts">{clock(l.t)}</span>
                  <span className="wl-line-tx">{l.text || "•••"}</span>
                </button>
              ))
            ) : (
              <div className="wl-empty-list">No lyrics loaded yet. Use Add song to drop an .lrc file or search LRCLIB.</div>
            )}
          </div>
        </aside>
      )}

      {/* Sources Sheet: Local File Drop + Optional Spotify + Manual Lyrics Lookup */}
      {panel === "sources" && (
        <aside className="wl-sheet wl-sources-sheet" aria-label="Sources, Spotify and manual lyrics">
          <div className="wl-sheet-head">
            <h3>Song &amp; Spotify</h3>
            <button type="button" className="wl-icon-btn" onClick={() => setPanel(null)} aria-label="Close">
              <Ico name="close" size={16} />
            </button>
          </div>

          <div className="wl-source-sec">
            <div className="wl-field-lbl">Play your own file</div>
            <label className={`wl-mini-drop${dragging ? " hot" : ""}`}>
              <input
                type="file"
                accept="audio/*,video/mp4,.lrc,.mp3,.m4a,.flac,.wav,.ogg,.opus,.mp4,image/*"
                multiple
                hidden
                onChange={(e: ChangeEvent<HTMLInputElement>) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = "";
                  if (files.length) void handleFiles(files);
                }}
              />
              <strong>Choose or drop a song</strong>
              <span>MP3, M4A, FLAC, WAV, OGG, MP4, optional .lrc &amp; cover image. Nothing is uploaded.</span>
            </label>
            <div className="row" style={{ marginTop: 8 }}>
              <button type="button" className="btn btn-sm" onClick={startDemo}>
                Preview sample track
              </button>
            </div>
            {recents.length > 0 && (
              <div className="wl-recents">
                <div className="wl-field-lbl">Recently played in this browser</div>
                {recents.slice(0, 4).map((r) => (
                  <div key={r.name} className="wl-recent-item">
                    {r.artist ? `${r.title} — ${r.artist}` : r.title}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="wl-source-sec">
            <div className="wl-field-lbl">Find lyrics manually</div>
            <form className="row" onSubmit={(e) => void handleManualLookup(e)}>
              <input
                className="input"
                style={{ flex: 1 }}
                value={manualQuery}
                onChange={(e) => setManualQuery(e.target.value)}
                placeholder="Artist - Song"
                aria-label="Find lyrics by artist and song"
              />
              <button type="submit" className="btn btn-sm btn-primary">
                Find
              </button>
            </form>
          </div>

          <div className="wl-source-sec">
            <div className="row" style={{ marginBottom: 8 }}>
              <div className="wl-field-lbl" style={{ margin: 0 }}>Connect to Spotify</div>
              <span className="badge">Invite only</span>
            </div>
            <div className="wl-notice">
              <strong>Lumos asks Spotify for:</strong>
              <ul>
                <li>The song you&rsquo;re playing and its progress</li>
                <li>Your recently played songs</li>
              </ul>
              <div className="wl-notice-sub">
                Both start switched off. Your Spotify token is stored encrypted, and disconnecting deletes it at once.
              </div>
            </div>

            {spError && (
              <div className="wl-notice warn" style={{ marginTop: 8 }}>
                {spError.includes("403")
                  ? "Spotify blocked this request (Development Mode requires your Spotify email on the app's User Management list, plus an active Premium app owner). Desktop lyrics work directly without Spotify login."
                  : spError}
              </div>
            )}

            {!sp?.accessGranted ? (
              <form onSubmit={unlockSpotify} style={{ marginTop: 10 }}>
                <div className="field">
                  <label htmlFor="gate-email">Invited email</label>
                  <input
                    id="gate-email"
                    type="email"
                    required
                    className="input"
                    value={gateEmail}
                    onChange={(e) => setGateEmail(e.target.value)}
                    placeholder="you@example.com"
                  />
                </div>
                <div className="field">
                  <label htmlFor="gate-token">Access token</label>
                  <input
                    id="gate-token"
                    required
                    className="input mono"
                    value={gateToken}
                    onChange={(e) => setGateToken(e.target.value)}
                    placeholder="lms_..."
                    autoComplete="off"
                  />
                </div>
                <button type="submit" className="btn btn-primary btn-sm" disabled={gateBusy}>
                  {gateBusy ? "Checking" : "Continue"}
                </button>
              </form>
            ) : !sp.connected ? (
              <div style={{ marginTop: 10 }}>
                <div className="row" style={{ marginBottom: 10 }}>
                  <span className="badge ok">{sp.accessEmail ? `Invited as ${sp.accessEmail}` : "Invited"}</span>
                  <span className="spacer" />
                  <button type="button" className="btn btn-sm" onClick={() => void lockSession()}>
                    Sign out
                  </button>
                </div>
                <div className="row">
                  <a
                    className="btn btn-primary btn-sm"
                    href="/api/spotify/connect?returnTo=/listen"
                    onClick={(e) => {
                      if (!sp.configured) {
                        e.preventDefault();
                        setSpError("Spotify linking isn't available on this server right now.");
                      }
                    }}
                  >
                    Connect to Spotify
                  </a>
                  {!sp.configured && <span className="badge warn">Not set up on this server</span>}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: 10 }}>
                <div className="row" style={{ marginBottom: 6 }}>
                  <span className="badge ok">Connected</span>
                  <span className="spacer" />
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => void unlinkSpotify()}>
                    Disconnect
                  </button>
                </div>
                <div className="toggle">
                  <span>Follow the current song</span>
                  <input
                    type="checkbox"
                    checked={Boolean(sp.syncEnabled)}
                    onChange={(e) => void toggleSpotifySetting("syncEnabled", e.target.checked)}
                  />
                </div>
                <div className="toggle">
                  <span>Show recently played songs</span>
                  <input
                    type="checkbox"
                    checked={Boolean(sp.recentlyPlayedEnabled)}
                    onChange={(e) => void toggleSpotifySetting("recentlyPlayedEnabled", e.target.checked)}
                  />
                </div>
                {sp.libraryAvailable && (
                  <div className="toggle">
                    <span>Liked songs, albums &amp; playlists</span>
                    <input
                      type="checkbox"
                      checked={Boolean(sp.libraryEnabled)}
                      onChange={(e) => void toggleSpotifySetting("libraryEnabled", e.target.checked)}
                    />
                  </div>
                )}

                {spTrack && (
                  <div className="wl-sp-card">
                    {spTrack.art && <img src={spTrack.art} alt="" />}
                    <div style={{ minWidth: 0 }}>
                      <div className="wl-sp-state">
                        {spTrack.last ? "Last played" : spTrack.playing ? "Playing now" : "Paused"}
                      </div>
                      <div className="wl-sp-title">{spTrack.title}</div>
                      <div className="wl-sp-artist">{spTrack.artist}</div>
                    </div>
                  </div>
                )}

                {(sp.recentlyPlayedEnabled || sp.libraryEnabled) && (
                  <div style={{ marginTop: 10 }}>
                    <div className="row" style={{ marginBottom: 6 }}>
                      {((sp.libraryAvailable ? ["recent", "liked", "albums", "playlists"] : ["recent"]) as LibraryTab[]).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={`btn btn-sm${libTab === t ? " btn-primary" : ""}`}
                          onClick={() => {
                            setLibTab(t);
                            void loadLibrary(t);
                          }}
                        >
                          {t[0].toUpperCase() + t.slice(1)}
                        </button>
                      ))}
                    </div>
                    <div className="wl-lib-list">
                      {libTab === "recent" &&
                        spRecent.map((x) => (
                          <div key={`${x.id}-${x.playedAt}`}>
                            {x.title} by {x.artist}
                          </div>
                        ))}
                      {libTab === "liked" &&
                        spLiked.map((x) => (
                          <div key={x.id}>
                            {x.title} by {x.artist}
                          </div>
                        ))}
                      {libTab === "albums" &&
                        spAlbums.map((a) => (
                          <div key={a.id}>
                            {a.name} by {a.artist} ({a.totalTracks} songs)
                          </div>
                        ))}
                      {libTab === "playlists" &&
                        spPlaylists.map((p) => (
                          <div key={p.id}>
                            {p.name} ({p.totalTracks} songs)
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}

      {/* Sleek Floating Bottom Dock */}
      <nav className="wl-dock" aria-label="Player controls">
        <button
          type="button"
          className="wl-dock-track"
          onClick={() => setPanel((p) => (p === "sources" ? null : "sources"))}
          title="Change song or Spotify"
        >
          <span className="wl-dock-cover">
            {coverArt ? <img src={coverArt} alt="" /> : <span className="wl-dock-cover-fallback" />}
          </span>
          <span className="wl-dock-meta">
            <strong>{title}</strong>
            <span>{artist || (sourceKind === "none" ? "Drop a song or open Spotify" : statusNote)}</span>
          </span>
        </button>

        <div className="wl-dock-mid">
          <div className="wl-dock-transport">
            {sourceKind === "spotify" ? (
              <span className={`wl-live-pill${playing ? " is-on" : ""}`}>
                <i />
                {playing ? "Live" : "Paused"}
              </span>
            ) : (
              <button
                type="button"
                className="wl-play-btn"
                onClick={togglePlay}
                aria-label={playing ? "Pause" : "Play"}
              >
                <Ico name={playing ? "pause" : "play"} size={16} />
              </button>
            )}
            <span className="wl-clock">
              {clock(pos)}
              {dur > 0 ? ` / ${clock(dur)}` : ""}
            </span>
            {syncOffset !== 0 && (
              <span className="wl-offset-tag">
                {syncOffset > 0 ? `+${syncOffset.toFixed(1)}s` : `${syncOffset.toFixed(1)}s`}
              </span>
            )}
          </div>
          <div
            className={`wl-progress${sourceKind === "spotify" || !dur ? " is-readonly" : ""}`}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={Math.round(dur || 100)}
            aria-valuenow={Math.round(pos)}
            onClick={onProgressClick}
          >
            <span className="wl-progress-track">
              <span className="wl-progress-fill" style={{ transform: `scaleX(${progressPct})` }} />
            </span>
          </div>
        </div>

        <div className="wl-dock-tools">
          <div className="wl-sync-pill" title="Nudge lyric timing (±0.5s, Arrow Left/Right)">
            <button type="button" onClick={() => nudgeSync(-0.5)} aria-label="Delay lyrics 0.5 seconds">
              −
            </button>
            <span>sync</span>
            <button type="button" onClick={() => nudgeSync(0.5)} aria-label="Advance lyrics 0.5 seconds">
              +
            </button>
          </div>

          <button
            type="button"
            className={`wl-tool-pill${panel === "styles" ? " is-on" : ""}`}
            onClick={() => setPanel((p) => (p === "styles" ? null : "styles"))}
            title="Lyric styles (S)"
          >
            <Ico name="spark" size={14} />
            <span>{prefs.mixMode ? `Mix · ${STYLE_META[effectiveStyle].label}` : STYLE_META[prefs.style].label}</span>
          </button>

          <button
            type="button"
            className={`wl-icon-btn${panel === "lines" ? " is-on" : ""}`}
            onClick={() => setPanel((p) => (p === "lines" ? null : "lines"))}
            aria-label="All lyric lines"
            title="All lines (L)"
          >
            <Ico name="lines" size={16} />
          </button>

          <button
            type="button"
            className={`wl-icon-btn${panel === "sources" ? " is-on" : ""}`}
            onClick={() => setPanel((p) => (p === "sources" ? null : "sources"))}
            aria-label="Add song or connect Spotify"
            title="Add song / Spotify"
          >
            <Ico name="plus" size={16} />
          </button>

          <button
            type="button"
            className={`wl-icon-btn${panel === "light" ? " is-on" : ""}`}
            onClick={() => setPanel((p) => (p === "light" ? null : "light"))}
            aria-label="Light and lyrics"
            title="Light & lyrics"
          >
            <Ico name="light" size={16} />
          </button>

          <button
            type="button"
            className="wl-icon-btn"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            title="Fullscreen (F)"
          >
            <Ico name={isFullscreen ? "shrink" : "expand"} size={16} />
          </button>
        </div>
      </nav>
    </div>
  );
}
