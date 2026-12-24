import tauriConf from "../src-tauri/tauri.conf.json";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { parseBlob } from "music-metadata";
import { Glow } from "./components/Glow";
import { Lyrics } from "./components/Lyrics";
import { ChordsStrip } from "./components/ChordsPanel";
import { StyleBrowser } from "./components/StyleBrowser";
import { StatusPanel } from "./components/StatusPanel";
import { StageEffects, TEXTURE_OPTIONS, type StageTexture } from "./components/StageEffects";
import { ArtCanvasBackdrop } from "./components/ArtCanvasBackdrop";
import { parseChordPro, type ParsedChordSheet } from "./lib/chords";
import { clock, guessFromFilename, lineAt, parseLrc, withWords, wordsAt, type Line } from "./lib/lrc";
import { PRESETS } from "./lib/palette";
import { fetchCoverFromItunes, lookupLyricsAndArt, type LyricsDiagnostics } from "./lib/lrclib";
import { cleanMediaMetadata, friendlyPlayerName, isBrowserPlayer } from "./lib/titleClean";
import {
  DEFAULT_SETTINGS,
  migrateSettings,
  type AppSettings,
  type FontPack,
  type LyricStyle,
  type MonitorInfo,
  type NowPlayingPayload,
  type SmtcStatus,
} from "./types";

type LyricColorMode = "tint" | "white" | "gradient" | "cycle" | "prism";
const COLOR_MODE_OPTIONS: { id: LyricColorMode; label: string }[] = [
  { id: "tint", label: "tint" },
  { id: "white", label: "white" },
  { id: "gradient", label: "gradient" },
  { id: "cycle", label: "cycle" },
  { id: "prism", label: "prism" },
];

type StageBgMode = "glass" | "mirror" | "halftone" | "ascii" | "off";
const BG_MODE_OPTIONS: { id: StageBgMode; label: string; desc: string }[] = [
  { id: "glass", label: "glass", desc: "Frosted panel" },
  { id: "mirror", label: "mirror", desc: "Full-bleed art" },
  { id: "halftone", label: "dots", desc: "Dot matrix" },
  { id: "ascii", label: "code", desc: "ASCII grid" },
  { id: "off", label: "black", desc: "Pure dark" },
];

const CURRENT_APP_VERSION = tauriConf.version;

const POSITION_GRID: { id: AppSettings["lyricPosition"]; label: string; glyph: string }[] = [
  { id: "top-left", label: "top left", glyph: "↖" },
  { id: "top", label: "top center", glyph: "↑" },
  { id: "top-right", label: "top right", glyph: "↗" },
  { id: "left", label: "middle left", glyph: "←" },
  { id: "center", label: "center", glyph: "•" },
  { id: "right", label: "middle right", glyph: "→" },
  { id: "bottom-left", label: "bottom left", glyph: "↙" },
  { id: "bottom", label: "bottom center", glyph: "↓" },
  { id: "bottom-right", label: "bottom right", glyph: "↘" },
];

function isNewerVersion(remote: string, local: string): boolean {
  const r = remote.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const l = local.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    const rv = r[i] ?? 0;
    const lv = l[i] ?? 0;
    if (rv > lv) return true;
    if (rv < lv) return false;
  }
  return false;
}

const LOCAL_AUDIO_EXT = /\.(mp3|m4a|flac|wav|ogg|oga|opus|mp4|webm)$/i;

const STYLE_OPTIONS: { id: LyricStyle; label: string; desc: string }[] = [
  { id: "sing", label: "sing", desc: "Focused line" },
  { id: "thread", label: "thread", desc: "Side history" },
  { id: "poster", label: "poster", desc: "Stacked big" },
  { id: "monolith", label: "monolith", desc: "Rising wall" },
  { id: "constellation", label: "stars", desc: "Random map" },
  { id: "stack", label: "stack", desc: "Random cards" },
  { id: "convo", label: "convo", desc: "Insta DMs" },
  { id: "off", label: "off", desc: "Glow only" },
];

const FONT_OPTIONS: { id: FontPack; label: string; sample: string }[] = [
  { id: "auto", label: "auto", sample: "Auto" },
  { id: "calm", label: "calm", sample: "Aa" },
  { id: "poster", label: "poster", sample: "AA" },
  { id: "mono", label: "mono", sample: "01" },
  { id: "serif", label: "serif", sample: "Aa" },
  { id: "round", label: "round", sample: "Aa" },
];

const PRESET_LIST = Object.entries(PRESETS).map(([id, colors]) => ({
  id,
  label: id === "from the art" ? "art" : id,
  colors: colors.length ? colors : ["#b06cd9", "#569ed6", "#e8d8f5"],
}));

type LocalTrackEvent = {
  title: string;
  artist: string;
  duration: number;
  position: number;
  playing: boolean;
  lines: Line[];
  artUrl: string | null;
  colors: string[] | null;
};

function useSyncedPlayback(
  np: NowPlayingPayload | null,
  localOverride: LocalTrackEvent | null,
  lines: Line[],
  settings: AppSettings,
  audioLevelRef: React.MutableRefObject<number>,
  rootRef: React.RefObject<HTMLDivElement | null>,
) {
  const [idx, setIdx] = useState(-1);
  const [sung, setSung] = useState(0);
  const [wordProgress, setWordProgress] = useState(0);
  const [restOpacity, setRestOpacity] = useState(0);

  const npRef = useRef(np);
  const localRef = useRef(localOverride);
  const localAnchorRef = useRef<{ pos: number; at: number }>({ pos: 0, at: 0 });
  const linesRef = useRef(lines);
  const settingsRef = useRef(settings);
  const lastPlayingAtRef = useRef(0);
  const pausedSinceRef = useRef<number | null>(null);

  npRef.current = np;
  localRef.current = localOverride;
  linesRef.current = lines;
  settingsRef.current = settings;

  useEffect(() => {
    if (localOverride) {
      localAnchorRef.current = { pos: localOverride.position, at: performance.now() };
    }
  }, [localOverride]);

  useEffect(() => {
    let raf = 0;
    let lastIdx = -1;
    let lastSung = 0;
    let lastProg = -1;
    let lastRest = -1;
    let lastPerf = performance.now();
    let smoothLvl = 0;

    const tick = () => {
      const s = settingsRef.current;
      const nowMs = Date.now();
      const nowPerf = performance.now();
      const dtSec = Math.max(0.001, Math.min(0.1, (nowPerf - lastPerf) / 1000));
      lastPerf = nowPerf;
      let pos = 0;
      let isPlaying = false;
      let hasTrack = false;

      if (localRef.current) {
        const l = localRef.current;
        hasTrack = Boolean(l.title);
        isPlaying = l.playing;
        pos = l.playing
          ? localAnchorRef.current.pos + (nowPerf - localAnchorRef.current.at) / 1000
          : localAnchorRef.current.pos;
      } else if (npRef.current) {
        const p = npRef.current;
        hasTrack = Boolean(p.title);
        isPlaying = p.playing;
        const delta = isPlaying ? Math.max(0, Math.min(600, (nowMs - p.updatedAtMs) / 1000)) : 0;
        pos = p.duration > 0 ? Math.min(p.duration, p.position + delta) : p.position + delta;
      }

      let desiredRest = 0;
      if (isPlaying) {
        lastPlayingAtRef.current = nowMs;
        pausedSinceRef.current = null;
        desiredRest = 1.0;
      } else if (hasTrack) {
        if (pausedSinceRef.current === null) pausedSinceRef.current = nowMs;
        const pausedMs = nowMs - pausedSinceRef.current;
        desiredRest = pausedMs < 10_000 ? 0.35 : s.ambientIdle ? 0.15 : 0;
      } else {
        pausedSinceRef.current = null;
        const idleMs = lastPlayingAtRef.current ? nowMs - lastPlayingAtRef.current : 99_999;
        desiredRest = idleMs < 3_000 ? 0.45 : s.ambientIdle ? 0.15 : 0;
      }
      if (desiredRest !== lastRest) {
        lastRest = desiredRest;
        setRestOpacity(desiredRest);
      }

      const modulate = isPlaying && !s.reduceMotion && !s.gameModeLowGpu;
      const targetLvl = modulate ? Math.max(0, Math.min(1, audioLevelRef.current)) : 0.35;
      const tau = targetLvl > smoothLvl ? 0.06 : 0.28;
      const alpha = 1 - Math.exp(-dtSec / tau);
      smoothLvl += (targetLvl - smoothLvl) * alpha;
      rootRef.current?.style.setProperty("--lvl", smoothLvl.toFixed(3));

      const t = pos + s.syncOffsetMs / 1000 + 0.08;
      const curLines = linesRef.current;
      const i = lineAt(curLines, t);
      if (i !== lastIdx) {
        lastIdx = i;
        setIdx(i);
      }

      const line = i >= 0 ? curLines[i] : undefined;
      const wCount = line ? wordsAt(line, t) : 0;
      if (wCount !== lastSung) {
        lastSung = wCount;
        setSung(wCount);
      }

      let wp = 0;
      if (line?.words?.length && wCount > 0 && wCount <= line.words.length) {
        const w = line.words[wCount - 1];
        const nextT = line.words[wCount]?.t ?? line.end ?? curLines[i + 1]?.t ?? w.t + 0.45;
        const span = Math.max(0.12, nextT - w.t);
        wp = Math.max(0, Math.min(1, (t - w.t) / span));
      }
      const rounded = Math.round(wp * 20) / 20;
      if (rounded !== lastProg) {
        lastProg = rounded;
        setWordProgress(rounded);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioLevelRef, rootRef]);

  return { idx, sung, wordProgress, restOpacity };
}

export default function App() {
  const [winLabel] = useState<string>(() => {
    try {
      return getCurrentWindow().label;
    } catch {
      return "controls";
    }
  });

  return winLabel === "controls" ? <ControlsView /> : <OverlayView />;
}

function OverlayView() {
  const rootRef = useRef<HTMLDivElement>(null);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<"styles" | "status" | "glow" | "font" | "system">("styles");
  const [smtcStatus, setSmtcStatus] = useState<SmtcStatus | null>(null);
  const [lyricsKind, setLyricsKind] = useState<"words" | "lines" | "estimated" | "none" | "loading">("none");
  const [lyricsDiag, setLyricsDiag] = useState<LyricsDiagnostics | null>(null);
  const [np, setNp] = useState<NowPlayingPayload | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [artColors, setArtColors] = useState<string[] | null>(null);
  const [artEdgeColors, setArtEdgeColors] = useState<string[] | null>(null);
  const [cleanArtUrl, setCleanArtUrl] = useState<string | null>(null);
  const [localOverride, setLocalOverride] = useState<LocalTrackEvent | null>(null);
  const audioLevelRef = useRef(0.0);
  const lastLookupKey = useRef("");

  useEffect(() => {
    void invoke<Partial<AppSettings>>("get_settings")
      .then((s) => setSettings(migrateSettings(s)))
      .catch(() => {});

    const unlistenSettings = listen<Partial<AppSettings>>("settings-changed", (e) => {
      setSettings(migrateSettings(e.payload));
    });
    const unlistenLevel = listen<number>("audio-level", (e) => {
      audioLevelRef.current = Math.max(0, Math.min(1, e.payload));
    });
    const unlistenNp = listen<NowPlayingPayload>("now-playing", (e) => {
      setNp((prev) => {
        const sameTrack =
          prev &&
          prev.title === e.payload.title &&
          prev.artist === e.payload.artist &&
          prev.sourceApp === e.payload.sourceApp;
        return {
          ...e.payload,
          thumbnailDataUrl: e.payload.thumbnailDataUrl ?? (sameTrack ? prev.thumbnailDataUrl : null),
        };
      });
      if (e.payload.playing && e.payload.title) setLocalOverride(null);
    });
    const unlistenLocal = listen<LocalTrackEvent | null>("local-track", (e) => {
      setLocalOverride(e.payload);
      if (e.payload) {
        setLines(e.payload.lines);
        if (e.payload.colors) setArtColors(e.payload.colors);
        setArtEdgeColors(null);
      }
    });
    const unlistenManual = listen<{ lines: Line[]; colors?: string[] | null }>(
      "manual-lyrics-override",
      (e) => {
        setLines(e.payload.lines);
        if (e.payload.colors?.length) setArtColors(e.payload.colors);
      },
    );

    return () => {
      void unlistenSettings.then((f) => f());
      void unlistenLevel.then((f) => f());
      void unlistenNp.then((f) => f());
      void unlistenLocal.then((f) => f());
      void unlistenManual.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (!np || !np.title || localOverride) return;
    const cleaned = cleanMediaMetadata(np.title, np.artist);
    const key = `${cleaned.artist}|${cleaned.title}`.toLowerCase();
    if (key === lastLookupKey.current) return;
    lastLookupKey.current = key;
    setLines([]);
    setCleanArtUrl(null);
    void lookupLyricsAndArt({
      title: cleaned.title,
      artist: cleaned.artist,
      duration: np.duration,
      embeddedArt: np.thumbnailDataUrl,
      isBrowser: isBrowserPlayer(np.sourceApp),
    }).then((res) => {
      if (lastLookupKey.current !== key) return;
      setLines(res.lines);
      if (res.colors?.length) setArtColors(res.colors);
      setArtEdgeColors(res.edgeColors?.length === 4 ? res.edgeColors : null);
      if (res.artUrl && /^https?:\/\//i.test(res.artUrl)) {
        setCleanArtUrl(res.artUrl);
      }
    });
    // Spotify's Windows SMTC thumbnail bakes a large logo bar under the cover; fetch clean 500x500 art.
    if (/spotify/i.test(np.sourceApp ?? "")) {
      void fetchCoverFromItunes(cleaned.title, cleaned.artist).then((url) => {
        if (lastLookupKey.current === key && url) setCleanArtUrl(url);
      });
    }
  }, [np, localOverride]);

  const { idx, sung, wordProgress, restOpacity } = useSyncedPlayback(
    np,
    localOverride,
    lines,
    settings,
    audioLevelRef,
    rootRef,
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void invoke("set_overlay_visible", { visible: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const glowColors =
    settings.palette === "from the art"
      ? artColors ?? PRESETS.velvet
      : PRESETS[settings.palette] ?? PRESETS.velvet;
  const edgeColors = settings.palette === "from the art" ? artEdgeColors : null;

  const activeTitle =
    localOverride?.title || (np?.title ? cleanMediaMetadata(np.title, np.artist).title : "");
  const activeArtist =
    localOverride?.artist || (np?.title ? cleanMediaMetadata(np.title, np.artist).artist : "");
  const meta =
    settings.showChip && activeTitle
      ? `♪ ${activeTitle}${activeArtist ? ` · ${activeArtist}` : ""}`
      : undefined;

  const customLyricVars = !settings.matchCoverColors
    ? ({
        "--lyric-text-override": settings.lyricColorText,
        "--lyric-accent": settings.lyricColorHighlight,
        "--lyric-secondary-override": settings.lyricColorSecondary,
      } as CSSProperties)
    : ({} as CSSProperties);

  return (
    <div ref={rootRef} className={`overlay-root${!settings.matchCoverColors ? " custom-lyric-colors" : ""}`} style={customLyricVars}>
      {!settings.clickThrough && (
        <div className="interactive-hint">
          Click-through OFF · Ctrl+Shift+L to pass clicks through · Esc to hide
        </div>
      )}
      <Glow
        colors={glowColors}
        edgeColors={edgeColors}
        size={settings.glowSize}
        power={settings.glowPower}
        opacity={settings.opacity}
        restOpacity={restOpacity}
        lowGpu={settings.gameModeLowGpu}
        reduceMotion={settings.reduceMotion}
      />
      <div className="overlay-stage">
        {lines.length > 0 && (
          <Lyrics
            lines={lines}
            index={idx}
            sung={sung}
            wordProgress={wordProgress}
            style={settings.lyricStyle}
            fontPack={settings.fontPack}
            scale={settings.lyricSize}
            position={settings.lyricPosition}
            meta={meta}
            accent={settings.matchCoverColors ? glowColors[0] : settings.lyricColorHighlight}
          />
        )}
      </div>
    </div>
  );
}

function ControlsView() {
  const stageRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioLevelRef = useRef(0.0);
  const lastLookupKey = useRef("");
  const idleTimerRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = useState<"styles" | "status" | "glow" | "font" | "system">("styles");
  const [smtcStatus, setSmtcStatus] = useState<SmtcStatus | null>(null);
  const [lyricsKind, setLyricsKind] = useState<"words" | "lines" | "estimated" | "none" | "loading">("none");
  const [lyricsDiag, setLyricsDiag] = useState<LyricsDiagnostics | null>(null);
  const [np, setNp] = useState<NowPlayingPayload | null>(null);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [audioLvl, setAudioLvl] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [artColors, setArtColors] = useState<string[] | null>(null);
  const [artEdgeColors, setArtEdgeColors] = useState<string[] | null>(null);
  const [cleanArtUrl, setCleanArtUrl] = useState<string | null>(null);
  const [localOverride, setLocalOverride] = useState<LocalTrackEvent | null>(null);
  const [localStatus, setLocalStatus] = useState("Drop audio + .lrc here (stays on disk)");
  const [overlayShown, setOverlayShown] = useState(true);
  const wasOverlayShownRef = useRef(true);
  const [stageMode, setStageMode] = useState(false);
  const [stageGlow, setStageGlow] = useState(true);
  const [rotateGlow, setRotateGlow] = useState(() => {
    try {
      return localStorage.getItem("lumos:rotateGlow") !== "0";
    } catch {
      return true;
    }
  });
  const toggleRotateGlow = useCallback(() => {
    setRotateGlow((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("lumos:rotateGlow", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);
  const [stageBgMode, setStageBgMode] = useState<StageBgMode>(() => {
    try {
      const v = localStorage.getItem("lumos:stageBgMode") as StageBgMode | null;
      if (v && BG_MODE_OPTIONS.some((o) => o.id === v)) return v;
    } catch {}
    return "glass";
  });
  const [customColorsOn, setCustomColorsOn] = useState(false);
  const [customPrimary, setCustomPrimary] = useState("#b06cd9");
  const [customSecondary, setCustomSecondary] = useState("#569ed6");
  const [showChords, setShowChords] = useState(() => {
    try {
      return localStorage.getItem("lumos:showChords") === "1";
    } catch {
      return false;
    }
  });
  const [chordSheet, setChordSheet] = useState<ParsedChordSheet | null>(null);
  const [chordDraft, setChordDraft] = useState("");
  const [lyricColorMode, setLyricColorMode] = useState<LyricColorMode>(() => {
    try {
      const v = localStorage.getItem("lumos:lyricColorMode") as LyricColorMode | null;
      if (v && COLOR_MODE_OPTIONS.some((o) => o.id === v)) return v;
    } catch {}
    return "tint";
  });
  const [stageTexture, setStageTexture] = useState<StageTexture>(() => {
    try {
      const v = localStorage.getItem("lumos:stageTexture") as StageTexture | null;
      if (v && TEXTURE_OPTIONS.some((o) => o.id === v)) return v;
    } catch {}
    return "rain";
  });
  const [hudVisible, setHudVisible] = useState(true);
  const [updateInfo, setUpdateInfo] = useState<{
    latestVersion: string;
    releaseNotes: string;
    available: boolean;
    checkedAt: number;
  } | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [updateEmail, setUpdateEmail] = useState(() => {
    try {
      return localStorage.getItem("lumos:updateEmail") ?? "";
    } catch {
      return "";
    }
  });
  const [updateToken, setUpdateToken] = useState("");

  const portalOrigin = (() => {
    try {
      return new URL(settings.portalUrl || "https://lumos.745482.xyz").origin;
    } catch {
      return "https://lumos.745482.xyz";
    }
  })();

  const checkForUpdates = useCallback(async () => {
    setUpdateBusy(true);
    setUpdateMsg(null);
    try {
      const raw = await invoke<string>("http_get_json", { url: `${portalOrigin}/api/config` });
      const data = JSON.parse(raw) as { latestVersion?: string; releaseNotes?: string };
      const latest = data.latestVersion || CURRENT_APP_VERSION;
      const available = isNewerVersion(latest, CURRENT_APP_VERSION);
      setUpdateInfo({
        latestVersion: latest,
        releaseNotes: data.releaseNotes ?? "",
        available,
        checkedAt: Date.now(),
      });
      setUpdateMsg(available ? `New version v${latest} is ready.` : `You're up to date (v${CURRENT_APP_VERSION}).`);
    } catch (err) {
      setUpdateMsg(`Could not check updates: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setUpdateBusy(false);
    }
  }, [portalOrigin]);

  const installHotUpdate = useCallback(async () => {
    setUpdateBusy(true);
    setUpdateMsg("Verifying token & downloading update...");
    try {
      if (updateEmail.trim()) {
        localStorage.setItem("lumos:updateEmail", updateEmail.trim());
      }
      const savedPath = await invoke<string>("download_and_run_update", {
        baseUrl: portalOrigin,
        token: updateToken.trim(),
        email: updateEmail.trim(),
      });
      setUpdateMsg(`Launched installer: ${savedPath}. Close Lumos to finish updating.`);
    } catch (err) {
      setUpdateMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setUpdateBusy(false);
    }
  }, [portalOrigin, updateToken, updateEmail]);

  useEffect(() => {
    void checkForUpdates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectColorMode = useCallback((mode: LyricColorMode) => {
    setLyricColorMode(mode);
    try {
      localStorage.setItem("lumos:lyricColorMode", mode);
    } catch {}
  }, []);

  const cycleColorMode = useCallback(() => {
    const order = COLOR_MODE_OPTIONS.map((o) => o.id);
    const next = order[(order.indexOf(lyricColorMode) + 1) % order.length];
    selectColorMode(next);
  }, [lyricColorMode, selectColorMode]);

  const selectTexture = useCallback((tx: StageTexture) => {
    setStageTexture(tx);
    try {
      localStorage.setItem("lumos:stageTexture", tx);
    } catch {}
  }, []);

  const cycleTexture = useCallback(() => {
    const order = TEXTURE_OPTIONS.map((o) => o.id);
    const next = order[(order.indexOf(stageTexture) + 1) % order.length];
    selectTexture(next);
  }, [stageTexture, selectTexture]);

  const toggleShowChords = useCallback(() => {
    setShowChords((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("lumos:showChords", next ? "1" : "0");
      } catch {}
      return next;
    });
  }, []);

  const selectBgMode = useCallback((mode: StageBgMode) => {
    setStageBgMode(mode);
    try {
      localStorage.setItem("lumos:stageBgMode", mode);
    } catch {}
  }, []);

  const toggleStageBgArt = useCallback(() => {
    const order = BG_MODE_OPTIONS.map((o) => o.id);
    const next = order[(order.indexOf(stageBgMode) + 1) % order.length];
    selectBgMode(next);
  }, [stageBgMode, selectBgMode]);

  const toggleLyricTint = useCallback(() => {
    cycleColorMode();
  }, [cycleColorMode]);

  const handleMediaAction = useCallback(
    async (action: "prev" | "toggle" | "next") => {
      if (localOverride && audioRef.current) {
        if (action === "toggle") {
          if (audioRef.current.paused) void audioRef.current.play().catch(() => {});
          else audioRef.current.pause();
        } else if (action === "prev") {
          audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 10);
        } else if (action === "next") {
          audioRef.current.currentTime = Math.min(
            audioRef.current.duration || 0,
            audioRef.current.currentTime + 10,
          );
        }
        return;
      }
      await invoke("smtc_control", { action }).catch(() => {});
    },
    [localOverride],
  );

  const localMetaRef = useRef<{
    title: string;
    artist: string;
    duration: number;
    lines: Line[];
    artUrl: string | null;
    colors: string[] | null;
  } | null>(null);

  useEffect(() => {
    void invoke<Partial<AppSettings>>("get_settings")
      .then((s) => setSettings(migrateSettings(s)))
      .catch(() => {});
    void invoke<NowPlayingPayload | null>("get_now_playing")
      .then((p) => {
        if (p) setNp(p);
      })
      .catch(() => {});
    void invoke<MonitorInfo[]>("list_monitors").then(setMonitors).catch(() => {});
    void invoke<SmtcStatus>("get_smtc_status").then(setSmtcStatus).catch(() => {});

    const unlistenNp = listen<NowPlayingPayload>("now-playing", (e) => {
      setNp((prev) => {
        const sameTrack =
          prev &&
          prev.title === e.payload.title &&
          prev.artist === e.payload.artist &&
          prev.sourceApp === e.payload.sourceApp;
        return {
          ...e.payload,
          thumbnailDataUrl: e.payload.thumbnailDataUrl ?? (sameTrack ? prev.thumbnailDataUrl : null),
        };
      });
      if (e.payload.playing && e.payload.title) setLocalOverride(null);
    });
    const unlistenLvl = listen<number>("audio-level", (e) => {
      audioLevelRef.current = Math.max(0, Math.min(1, e.payload));
      setAudioLvl(e.payload);
    });
    const unlistenSettings = listen<Partial<AppSettings>>("settings-changed", (e) =>
      setSettings(migrateSettings(e.payload)),
    );

    return () => {
      void unlistenNp.then((f) => f());
      void unlistenLvl.then((f) => f());
      void unlistenSettings.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (activeTab === "status" || np?.sourceApp) {
      void invoke<SmtcStatus>("get_smtc_status").then(setSmtcStatus).catch(() => {});
    }
  }, [activeTab, np?.sourceApp]);

  const runLyricsLookup = useCallback(
    (title: string, artist: string, duration: number, embeddedArt: string | null, isBrowser: boolean, bypassCache = false) => {
      const key = `${artist}|${title}`.toLowerCase();
      setLyricsKind("loading");
      void lookupLyricsAndArt({
        title,
        artist,
        duration,
        embeddedArt,
        isBrowser,
        bypassCache,
      }).then((res) => {
        if (lastLookupKey.current !== key && !bypassCache) return;
        setLines(res.lines);
        setLyricsKind(res.kind);
        setLyricsDiag(res.diagnostics ?? null);
        if (res.colors?.length) setArtColors(res.colors);
        setArtEdgeColors(res.edgeColors?.length === 4 ? res.edgeColors : null);
        if (res.artUrl && /^https?:\/\//i.test(res.artUrl)) {
          setCleanArtUrl(res.artUrl);
        }
        if (bypassCache) {
          void emit("manual-lyrics-override", { lines: res.lines, colors: res.colors }).catch(() => {});
        }
      });
    },
    [],
  );

  // Fetch synced lyrics + palette for Stage Mode (pure blackout lyrics screen)
  useEffect(() => {
    if (!np || !np.title || localOverride) return;
    const cleaned = cleanMediaMetadata(np.title, np.artist);
    const key = `${cleaned.artist}|${cleaned.title}`.toLowerCase();
    if (key === lastLookupKey.current) return;
    lastLookupKey.current = key;
    setLines([]);
    setCleanArtUrl(null);
    if (settings.resetSyncOnNextSong && settings.syncOffsetMs !== 0) {
      const next = { ...settings, syncOffsetMs: 0 };
      setSettings(next);
      void invoke("save_settings", { settings: next }).catch(() => {});
    }
    runLyricsLookup(
      cleaned.title,
      cleaned.artist,
      np.duration,
      np.thumbnailDataUrl,
      isBrowserPlayer(np.sourceApp),
    );
    // Spotify's Windows SMTC thumbnail bakes a large logo bar under the cover; fetch clean 500x500 art.
    if (/spotify/i.test(np.sourceApp ?? "")) {
      void fetchCoverFromItunes(cleaned.title, cleaned.artist).then((url) => {
        if (lastLookupKey.current === key && url) setCleanArtUrl(url);
      });
    }
  }, [np, localOverride, runLyricsLookup, settings]);

  const { idx, sung, wordProgress, restOpacity } = useSyncedPlayback(
    np,
    localOverride,
    lines,
    settings,
    audioLevelRef,
    stageRef,
  );

  // Automatically scan fetched lyrics for inline ChordPro chords unless the user pasted/dropped a sheet.
  useEffect(() => {
    if (chordDraft.trim() || !lines.length) return;
    const auto = parseChordPro(lines.map((l) => l.text).join("\n"));
    setChordSheet(auto.chords.length > 0 ? auto : null);
  }, [lines, chordDraft]);

  const patchSetting = useCallback(
    async <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
      const next = { ...settings, [key]: value };
      setSettings(next);
      await invoke("save_settings", { settings: next }).catch(() => {});
      if (key === "clickThrough") {
        await invoke("set_click_through", { enabled: value }).catch(() => {});
      } else if (key === "alwaysOnTop") {
        await invoke("set_always_on_top", { enabled: value }).catch(() => {});
      } else if (key === "autostart") {
        await invoke("set_autostart", { enabled: value }).catch(() => {});
      } else if (key === "keepAwake") {
        await invoke("set_keep_awake", { enabled: value }).catch(() => {});
      } else if (key === "monitorIndex") {
        await invoke("move_to_monitor", { index: value }).catch(() => {});
      }
    },
    [settings],
  );

  const nudgeSync = useCallback(
    (deltaMs: number) => {
      const next = Math.max(-5000, Math.min(5000, settings.syncOffsetMs + deltaMs));
      void patchSetting("syncOffsetMs", next);
    },
    [settings.syncOffsetMs, patchSetting],
  );

  const fmtOffset = (ms: number) => `${ms > 0 ? "+" : ""}${(ms / 1000).toFixed(1)}s`;

  const enterOrExitStage = useCallback(async (enable: boolean) => {
    setStageMode(enable);
    setHudVisible(true);
    if (enable) {
      // Hide the transparent floating overlay so lyrics never render twice under F11 Stage Mode.
      wasOverlayShownRef.current = overlayShown;
      void invoke("set_overlay_visible", { visible: false }).catch(() => {});
    } else if (wasOverlayShownRef.current) {
      void invoke("set_overlay_visible", { visible: true }).catch(() => {});
    }
    try {
      await getCurrentWindow().setFullscreen(enable);
    } catch {
      // Also works in browser preview where Tauri API is unavailable
    }
  }, [overlayShown]);

  const pokeHud = useCallback(() => {
    setHudVisible(true);
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    if (stageMode) {
      idleTimerRef.current = window.setTimeout(() => setHudVisible(false), 2600);
    }
  }, [stageMode]);

  useEffect(() => {
    if (stageMode) {
      pokeHud();
    } else if (idleTimerRef.current) {
      window.clearTimeout(idleTimerRef.current);
      setHudVisible(true);
    }
    return () => {
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    };
  }, [stageMode, pokeHud]);

  // Global hotkeys inside Controls / Stage window: F11 fullscreen, Esc exit, 1/2/3 styles, F fonts, G glow
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F11") {
        e.preventDefault();
        void enterOrExitStage(!stageMode);
        return;
      }
      if (!stageMode) return;
      if (e.key === "Escape") {
        e.preventDefault();
        void enterOrExitStage(false);
      } else if (e.key === "1") {
        void patchSetting("lyricStyle", "sing");
        pokeHud();
      } else if (e.key === "2") {
        void patchSetting("lyricStyle", "thread");
        pokeHud();
      } else if (e.key === "3") {
        void patchSetting("lyricStyle", "poster");
        pokeHud();
      } else if (e.key === "4") {
        void patchSetting("lyricStyle", "monolith");
        pokeHud();
      } else if (e.key === "5") {
        void patchSetting("lyricStyle", "constellation");
        pokeHud();
      } else if (e.key === "6") {
        void patchSetting("lyricStyle", "stack");
        pokeHud();
      } else if (e.key === "7") {
        void patchSetting("lyricStyle", "convo");
        pokeHud();
      } else if (e.key.toLowerCase() === "f") {
        const order: FontPack[] = ["calm", "poster", "mono", "serif", "round"];
        const cur = order.indexOf(settings.fontPack);
        void patchSetting("fontPack", order[(cur + 1) % order.length]);
        pokeHud();
      } else if (e.key.toLowerCase() === "g") {
        setStageGlow((g) => !g);
        pokeHud();
      } else if (e.key.toLowerCase() === "b") {
        toggleStageBgArt();
        pokeHud();
      } else if (e.key.toLowerCase() === "c") {
        toggleShowChords();
        pokeHud();
      } else if (e.key.toLowerCase() === "t" || e.key.toLowerCase() === "v") {
        cycleColorMode();
        pokeHud();
      } else if (e.key.toLowerCase() === "x") {
        cycleTexture();
        pokeHud();
      } else if (e.key === " ") {
        e.preventDefault();
        void handleMediaAction("toggle");
        pokeHud();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        void handleMediaAction("prev");
        pokeHud();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        void handleMediaAction("next");
        pokeHud();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stageMode, settings.fontPack, enterOrExitStage, patchSetting, pokeHud, toggleStageBgArt, toggleShowChords, cycleColorMode, cycleTexture, handleMediaAction]);

  async function handleLocalFiles(files: File[]) {
    const media = files.find((f) => f.type.startsWith("audio/") || LOCAL_AUDIO_EXT.test(f.name));
    const lrcFile = files.find((f) => /\.lrc$/i.test(f.name));
    const chordFile = files.find((f) => /\.(cho|chopro|crd|chordpro)$/i.test(f.name));
    if (chordFile) {
      const txt = await chordFile.text();
      setChordDraft(txt);
      setChordSheet(parseChordPro(txt));
      setShowChords(true);
      setLocalStatus(`Loaded chords: ${chordFile.name}`);
      if (!media && !lrcFile) return;
    }
    if (!media && lrcFile && localMetaRef.current) {
      const parsed = withWords(parseLrc(await lrcFile.text()));
      localMetaRef.current.lines = parsed;
      setLines(parsed);
      setLocalStatus(`Loaded ${lrcFile.name}`);
      const payload: LocalTrackEvent = {
        ...localMetaRef.current,
        position: audioRef.current?.currentTime ?? 0,
        playing: !(audioRef.current?.paused ?? true),
      };
      setLocalOverride(payload);
      await emit("local-track", payload).catch(() => {});
      return;
    }
    if (!media) return;

    const guess = guessFromFilename(media.name);
    let title = guess.title;
    let artist = guess.artist;
    let duration = 0;
    let embeddedArt: string | null = null;
    try {
      const tags = await parseBlob(media, { duration: true, skipPostHeaders: true });
      title = tags.common.title?.trim() || title;
      artist = tags.common.artist?.trim() || artist;
      duration = tags.format.duration ?? 0;
      const pic = tags.common.picture?.[0];
      if (pic) {
        embeddedArt = URL.createObjectURL(
          new Blob([new Uint8Array(pic.data)], { type: pic.format || "image/jpeg" }),
        );
      }
    } catch {
      // fall back to filename guess
    }

    let nextLines: Line[] = [];
    let colors: string[] | null = null;
    if (lrcFile) {
      nextLines = withWords(parseLrc(await lrcFile.text()));
      const res = await lookupLyricsAndArt({ title, artist, duration, embeddedArt });
      colors = res.colors;
    } else {
      const res = await lookupLyricsAndArt({ title, artist, duration, embeddedArt });
      nextLines = res.lines;
      colors = res.colors;
    }

    localMetaRef.current = { title, artist, duration, lines: nextLines, artUrl: embeddedArt, colors };
    setLines(nextLines);
    if (colors) setArtColors(colors);
    const url = URL.createObjectURL(media);
    if (audioRef.current) {
      audioRef.current.src = url;
      void audioRef.current.play().catch(() => {});
    }
    setLocalStatus(`Playing local: ${title}`);
    const payload: LocalTrackEvent = {
      ...localMetaRef.current,
      position: 0,
      playing: true,
    };
    setLocalOverride(payload);
    await emit("local-track", payload).catch(() => {});
  }

  const glowColors = customColorsOn
    ? [customPrimary, customSecondary, "#f4f2ee"]
    : settings.palette === "from the art"
      ? artColors ?? PRESETS.velvet
      : PRESETS[settings.palette] ?? PRESETS.velvet;
  const edgeColors = !customColorsOn && settings.palette === "from the art" ? artEdgeColors : null;

  const cleaned = np?.title ? cleanMediaMetadata(np.title, np.artist) : null;
  const activeTitle = localOverride?.title || cleaned?.title || "";
  const activeArtist = localOverride?.artist || cleaned?.artist || np?.album || "";
  const activeArt = localOverride?.artUrl || cleanArtUrl || np?.thumbnailDataUrl || null;
  const activePlaying = localOverride ? localOverride.playing : Boolean(np?.playing);
  const progressPct =
    np && np.duration > 0 ? Math.max(0, Math.min(100, (np.position / np.duration) * 100)) : 0;

  const themeVars = {
    "--c-a": glowColors[0] ?? "#b06cd9",
    "--c-b": glowColors[1] ?? "#c95b7a",
    "--c-rim": glowColors[2] ?? "#e8d8f5",
    ...(!settings.matchCoverColors
      ? {
          "--lyric-text-override": settings.lyricColorText,
          "--lyric-secondary-override": settings.lyricColorSecondary,
        }
      : {}),
  } as CSSProperties;

  // ---------- F11 FULLSCREEN BLACKOUT LYRICS STAGE MODE ----------
  if (stageMode) {
    const effectiveStyle: LyricStyle = settings.lyricStyle === "off" ? "sing" : settings.lyricStyle;
    const cyclePalette = [glowColors[0], glowColors[1], glowColors[2], "#7ec8ff", "#ff9e7d", "#8ef0c0"];
    const lineColor = cyclePalette[Math.max(0, idx) % cyclePalette.length] ?? glowColors[0];
    const stageStyle = {
      ...themeVars,
      "--lyric-cycle": lineColor,
      "--stage-bg-opacity": settings.stageBgOpacity,
    } as CSSProperties;
    return (
      <div
        ref={stageRef}
        className={`stage-blackout${hudVisible ? " hud-on" : ""} lcm-${lyricColorMode}${!settings.matchCoverColors ? " custom-lyric-colors" : ""}`}
        style={stageStyle}
        onMouseMove={pokeHud}
        onClick={pokeHud}
      >
        {activeArt && stageBgMode === "glass" && (
          <>
            <div className="stage-bg-art" aria-hidden="true">
              <img key={activeArt} src={activeArt} alt="" />
              <div className="stage-bg-scrim" />
            </div>
            <div
              className={`stage-glass-panel${effectiveStyle === "thread" ? " is-right" : ""}`}
              aria-hidden="true"
            >
              <img src={activeArt} alt="" />
            </div>
          </>
        )}
        {activeArt && stageBgMode === "mirror" && (
          <div className="stage-mirror-bg" aria-hidden="true">
            <img className="m-side m-left" src={activeArt} alt="" />
            <img className="m-center" src={activeArt} alt="" />
            <img className="m-side m-right" src={activeArt} alt="" />
            <div className="stage-mirror-scrim" />
          </div>
        )}
        {activeArt && (stageBgMode === "halftone" || stageBgMode === "ascii") && (
          <ArtCanvasBackdrop
            src={activeArt}
            mode={stageBgMode}
            accentA={glowColors[0] ?? "#b06cd9"}
            accentB={glowColors[1] ?? "#569ed6"}
            opacity={settings.stageBgOpacity}
          />
        )}
        <StageEffects
          texture={stageTexture}
          accent={glowColors[0] ?? "#b06cd9"}
          active={!settings.reduceMotion && !settings.gameModeLowGpu}
        />
        {stageGlow && (
          <Glow
            colors={glowColors}
            edgeColors={edgeColors}
            size={settings.glowSize}
            power={settings.glowPower}
            opacity={settings.opacity}
            restOpacity={Math.max(activePlaying ? 1 : 0.4, restOpacity)}
            lowGpu={settings.gameModeLowGpu}
            reduceMotion={settings.reduceMotion}
            rotate={rotateGlow}
          />
        )}
        <div
          className={`stage-orb-aura${activePlaying ? " is-playing" : ""}`}
          aria-hidden="true"
        />

        <div className="stage-top-hud">
          <div className="stage-track-pill">
            {activeArt ? (
              <img
                className={`stage-art-disc${activePlaying ? " is-spinning" : ""}`}
                src={activeArt}
                alt=""
              />
            ) : (
              <span className={`stage-art-disc fallback${activePlaying ? " is-spinning" : ""}`} />
            )}
            <div>
              <strong>{activeTitle || "Waiting for music"}</strong>
              <span>{activeArtist || "Play Spotify, Chrome, or a local file"}</span>
            </div>
          </div>
          <div className="stage-top-actions">
            <button
              type="button"
              className={`d-chip${showChords ? " active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleShowChords();
              }}
            >
              chords
            </button>
            <button
              type="button"
              className={`d-chip${stageBgMode !== "off" ? " active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                toggleStageBgArt();
              }}
            >
              bg: {BG_MODE_OPTIONS.find((o) => o.id === stageBgMode)?.label ?? stageBgMode}
            </button>
            {stageBgMode !== "off" && (
              <label
                className="stage-bg-op-pill"
                onClick={(e) => e.stopPropagation()}
                title="Full-screen background opacity"
              >
                <span>bg {Math.round(settings.stageBgOpacity * 100)}%</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={settings.stageBgOpacity}
                  onInput={(e) =>
                    void patchSetting("stageBgOpacity", Number((e.target as HTMLInputElement).value))
                  }
                  onChange={(e) => void patchSetting("stageBgOpacity", Number(e.target.value))}
                />
              </label>
            )}
            <button
              type="button"
              className={`d-chip${lyricColorMode !== "white" ? " active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                cycleColorMode();
              }}
            >
              colour: {lyricColorMode}
            </button>
            <button
              type="button"
              className={`d-chip${stageTexture !== "none" ? " active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                cycleTexture();
              }}
            >
              fx: {stageTexture === "none" ? "clean" : stageTexture}
            </button>
            <button
              type="button"
              className={`d-chip${stageGlow ? " active" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                setStageGlow((g) => !g);
              }}
            >
              glow {stageGlow ? "on" : "off"}
            </button>
            <button
              type="button"
              className="d-chip primary"
              onClick={(e) => {
                e.stopPropagation();
                void enterOrExitStage(false);
              }}
            >
              exit f11
            </button>
          </div>
        </div>

        {showChords && (
          <aside className="stage-chords-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="stage-chords-head">
              <span className="d-kicker" style={{ margin: 0 }}>guitar chords</span>
              <button type="button" className="d-chip" style={{ height: 24 }} onClick={toggleShowChords}>
                close
              </button>
            </div>
            <ChordsStrip sheet={chordSheet} title={activeTitle} artist={activeArtist} compact />
          </aside>
        )}

        <div className="stage-canvas">
          {lines.length > 0 ? (
            <Lyrics
              lines={lines}
              index={idx}
              sung={sung}
              wordProgress={wordProgress}
              style={effectiveStyle}
              fontPack={settings.fontPack}
              scale={Math.max(1.0, settings.lyricSize * 1.15)}
              position={effectiveStyle === "thread" ? "bottom" : "center"}
              accent={settings.matchCoverColors ? glowColors[0] : settings.lyricColorHighlight}
            />
          ) : (
            <div className="stage-empty">
              <div className="stage-empty-kicker">stage mode · f11</div>
              <p className="stage-empty-title">
                pure black, just the <em>song</em>.
              </p>
              <span className="stage-empty-sub">
                {activeTitle
                  ? `Looking up synced lyrics for ${activeTitle}...`
                  : "Play anything in Spotify, your browser, or drop a local track in Controls."}
              </span>
            </div>
          )}
        </div>

        <div
          className="stage-bottom-wrap"
          onClick={(e) => e.stopPropagation()}
        >
          {activeTitle && (
            <div className="stage-transport">
              <button
                type="button"
                className="tr-btn"
                aria-label="Previous track"
                onClick={() => void handleMediaAction("prev")}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                  <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                </svg>
              </button>
              <button
                type="button"
                className="tr-btn tr-play"
                aria-label={activePlaying ? "Pause" : "Play"}
                onClick={() => void handleMediaAction("toggle")}
              >
                {activePlaying ? (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                    <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
              </button>
              <button
                type="button"
                className="tr-btn"
                aria-label="Next track"
                onClick={() => void handleMediaAction("next")}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                  <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
                </svg>
              </button>
              <span className="tr-time">{clock(np?.position ?? 0)}</span>
              <div className="tr-progress">
                <div className="tr-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <span className="tr-time">{clock(np?.duration ?? 0)}</span>
              <span className="stage-sep" aria-hidden="true" />
              <div className="sync-match" role="group" aria-label="Lyrics timing match">
                <button
                  type="button"
                  className="sync-btn"
                  title="Delay lyrics 0.5s"
                  onClick={() => nudgeSync(-500)}
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  className={`sync-val${settings.syncOffsetMs !== 0 ? " is-set" : ""}`}
                  title="Reset lyrics timing to 0.0s"
                  onClick={() => void patchSetting("syncOffsetMs", 0)}
                >
                  {fmtOffset(settings.syncOffsetMs)}
                </button>
                <button
                  type="button"
                  className="sync-btn"
                  title="Advance lyrics 0.5s"
                  onClick={() => nudgeSync(500)}
                >
                  +0.5s
                </button>
              </div>
            </div>
          )}

          <div className="stage-bottom-hud">
            <div className="stage-group" role="group" aria-label="Lyric mode">
              {STYLE_OPTIONS.filter((s) => s.id !== "off").map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`d-chip${effectiveStyle === st.id ? " active" : ""}`}
                  onClick={() => void patchSetting("lyricStyle", st.id)}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <span className="stage-sep" aria-hidden="true" />
            <div className="stage-group" role="group" aria-label="Font pack">
              {FONT_OPTIONS.filter((f) => f.id !== "auto").map((fp) => (
                <button
                  key={fp.id}
                  type="button"
                  className={`d-chip${settings.fontPack === fp.id ? " active" : ""}`}
                  onClick={() => void patchSetting("fontPack", fp.id)}
                >
                  {fp.label}
                </button>
              ))}
            </div>
            <span className="stage-sep" aria-hidden="true" />
            <div className="stage-group" role="group" aria-label="Mood preset">
              {PRESET_LIST.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`d-chip orb-only${settings.palette === p.id ? " active" : ""}`}
                  title={p.id}
                  onClick={() => void patchSetting("palette", p.id)}
                >
                  <span
                    className="d-orb"
                    style={{ background: `linear-gradient(135deg, ${p.colors[0]}, ${p.colors[1]})` }}
                  />
                </button>
              ))}
            </div>
            <span className="stage-hint">space · c chords · b bg · v colour · x fx · 1-6 style · f font</span>
          </div>
        </div>
      </div>
    );
  }

  // ---------- WEBSITE-GRADE CONTROLS DASHBOARD ----------
  return (
    <div className="desk-root" style={themeVars}>
      <div className="desk-rim-top" aria-hidden="true" />
      <div className="desk-inner">
        <header className="desk-header">
          <div className="desk-brand">
            <span className="desk-logo-mark" aria-hidden="true" />
            <span>
              lumos. <em>windows</em>
            </span>
          </div>
          <div className="desk-head-actions">
            {updateInfo?.available && (
              <button
                type="button"
                className="d-btn update-badge"
                onClick={() => setActiveTab("system")}
              >
                update v{updateInfo.latestVersion}
              </button>
            )}
            <button
              type="button"
              className="d-btn primary"
              onClick={() => void enterOrExitStage(true)}
            >
              fullscreen lyrics (F11)
            </button>
            <button
              type="button"
              className="d-btn"
              onClick={() => {
                const next = !overlayShown;
                setOverlayShown(next);
                void invoke("set_overlay_visible", { visible: next }).catch(() => {});
              }}
            >
              {overlayShown ? "hide overlay" : "show overlay"}
            </button>
            <button
              type="button"
              className="d-btn danger"
              onClick={() => void invoke("quit_app").catch(() => {})}
            >
              quit
            </button>
          </div>
        </header>

        {/* Now Playing hero card */}
        <section className="d-card np-card">
          <div className="d-kicker">now playing · smtc</div>
          {activeTitle ? (
            <div className="np-body">
              {activeArt ? (
                <img className="np-cover" src={activeArt} alt="" />
              ) : (
                <div
                  className="np-cover np-cover-fallback"
                  style={{
                    background: `radial-gradient(circle at 30% 30%, ${glowColors[2]}, ${glowColors[0]} 55%, ${glowColors[1]})`,
                  }}
                />
              )}
              <div className="np-info">
                <div className="np-title">{activeTitle}</div>
                <div className="np-artist">{activeArtist || "Unknown artist"}</div>
                <div className="np-tags">
                  <span className={`d-badge${activePlaying ? " live" : ""}`}>
                    {friendlyPlayerName(np?.sourceApp)} · {activePlaying ? "playing" : "paused"}
                  </span>
                  <span className="d-mono">
                    {clock(np?.position ?? 0)} / {clock(np?.duration ?? 0)}
                  </span>
                  <span className="d-mono">beat {Math.round(audioLvl * 100)}%</span>
                </div>
                <div className="np-progress">
                  <div className="np-progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
                <div className="np-controls">
                  <button
                    type="button"
                    className="tr-btn sm"
                    aria-label="Previous track"
                    onClick={() => void handleMediaAction("prev")}
                  >
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                      <path d="M6 6h2v12H6zm3.5 6 8.5 6V6z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="tr-btn tr-play sm"
                    aria-label={activePlaying ? "Pause" : "Play"}
                    onClick={() => void handleMediaAction("toggle")}
                  >
                    {activePlaying ? (
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                        <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                      </svg>
                    ) : (
                      <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                        <path d="M8 5v14l11-7z" />
                      </svg>
                    )}
                  </button>
                  <button
                    type="button"
                    className="tr-btn sm"
                    aria-label="Next track"
                    onClick={() => void handleMediaAction("next")}
                  >
                    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true">
                      <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className={`d-chip${lyricColorMode !== "white" ? " active" : ""}`}
                    onClick={toggleLyricTint}
                    style={{ marginLeft: "auto", height: 26 }}
                  >
                    colour: {lyricColorMode}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="np-empty">
              <p>Play Spotify, Chrome/YouTube, or VLC and Lumos follows automatically.</p>
              <button
                type="button"
                className="d-chip"
                onClick={() => void enterOrExitStage(true)}
              >
                preview stage mode (F11)
              </button>
            </div>
          )}
        </section>

        {/* Segmented tab navigation (live Style Browser / Status Checklist / Glow & Colors / Font & Size / System) */}
        <nav className="desk-tabs" role="tablist" aria-label="Controls sections">
          {(
            [
              ["styles", "styles"],
              ["status", lyricsKind === "none" && activeTitle ? "status !" : "status"],
              ["glow", "glow & colors"],
              ["font", "font & size"],
              ["system", "system"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={`desk-tab${activeTab === id ? " active" : ""}`}
              onClick={() => setActiveTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        {activeTab === "styles" && (
          <section className="d-card">
            <div className="d-kicker">live style browser</div>
            <StyleBrowser
              options={STYLE_OPTIONS}
              selected={settings.lyricStyle}
              fontPack={settings.fontPack}
              lines={lines}
              accentA={glowColors[0] ?? "#b06cd9"}
              accentB={glowColors[1] ?? "#569ed6"}
              artUrl={activeArt}
              onSelect={(st) => void patchSetting("lyricStyle", st)}
            />

            <div className="d-divider" />

            <div className="d-kicker">stage backdrop art (hotkey b)</div>
            <div className="style-grid" role="group" aria-label="Stage backdrop">
              {BG_MODE_OPTIONS.map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  className={`d-style-card${stageBgMode === bm.id ? " active" : ""}`}
                  onClick={() => selectBgMode(bm.id)}
                >
                  <strong>{bm.label}</strong>
                  <span>{bm.desc}</span>
                </button>
              ))}
            </div>
            <div className="d-slider-row" style={{ marginTop: 14 }}>
              <div className="row-between">
                <span className="d-kicker" style={{ margin: 0 }}>full-screen bg opacity</span>
                <span className="d-mono">{Math.round(settings.stageBgOpacity * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={settings.stageBgOpacity}
                onInput={(e) =>
                  void patchSetting("stageBgOpacity", Number((e.target as HTMLInputElement).value))
                }
                onChange={(e) => void patchSetting("stageBgOpacity", Number(e.target.value))}
              />
            </div>

            <div className="d-divider" />

            <div className="d-kicker">stage texture &amp; atmosphere (f11)</div>
            <div className="style-grid" role="group" aria-label="Stage texture">
              {TEXTURE_OPTIONS.map((tx) => (
                <button
                  key={tx.id}
                  type="button"
                  className={`d-style-card${stageTexture === tx.id ? " active" : ""}`}
                  onClick={() => selectTexture(tx.id)}
                >
                  <strong>{tx.label}</strong>
                  <span>{tx.desc}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {activeTab === "status" && (
          <StatusPanel
            np={np}
            smtcStatus={smtcStatus}
            lyricsKind={lyricsKind}
            diagnostics={lyricsDiag}
            syncOffsetMs={settings.syncOffsetMs}
            resetSyncOnNextSong={settings.resetSyncOnNextSong}
            portalUrl={settings.portalUrl}
            onPortalUrlChange={(url) => void patchSetting("portalUrl", url)}
            onNudgeSync={nudgeSync}
            onResetSync={() => void patchSetting("syncOffsetMs", 0)}
            onToggleResetOnNext={(v) => void patchSetting("resetSyncOnNextSong", v)}
            onRecheck={() => {
              void invoke<SmtcStatus>("get_smtc_status").then(setSmtcStatus).catch(() => {});
              if (np?.title) {
                const c = cleanMediaMetadata(np.title, np.artist);
                runLyricsLookup(c.title, c.artist, np.duration, np.thumbnailDataUrl, isBrowserPlayer(np.sourceApp), true);
              }
            }}
            onManualSearch={(query) => {
              const parts = query.split(/\s+[-–—]\s+/);
              const artist = parts.length >= 2 ? parts[0].trim() : "";
              const title = parts.length >= 2 ? parts.slice(1).join(" - ").trim() : query.trim();
              runLyricsLookup(title, artist, np?.duration ?? 0, np?.thumbnailDataUrl ?? null, true, true);
            }}
            onOpenSpotifyConnect={() => {
              void invoke("open_external_url", { url: settings.portalUrl }).catch(() => {});
            }}
          />
        )}

        {activeTab === "glow" && (
          <section className="d-card">
            <div className="d-kicker">glow mood</div>
            <div className="chip-grid" role="group" aria-label="Glow presets">
              {PRESET_LIST.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`d-chip${settings.palette === p.id ? " active" : ""}`}
                  onClick={() => void patchSetting("palette", p.id)}
                >
                  <span
                    className="d-orb"
                    style={{ background: `linear-gradient(135deg, ${p.colors[0]}, ${p.colors[1]})` }}
                  />
                  {p.label}
                </button>
              ))}
            </div>

            <div className="d-divider" />

            <div className="custom-color-row">
              <label className="custom-color-toggle">
                <input
                  type="checkbox"
                  checked={customColorsOn}
                  onChange={(e) => setCustomColorsOn(e.target.checked)}
                />
                <span>Custom 2-colour rim override</span>
              </label>
              {customColorsOn && (
                <div className="custom-pickers">
                  <label>
                    <span>Primary</span>
                    <input
                      type="color"
                      value={customPrimary}
                      onChange={(e) => setCustomPrimary(e.target.value)}
                    />
                  </label>
                  <label>
                    <span>Secondary</span>
                    <input
                      type="color"
                      value={customSecondary}
                      onChange={(e) => setCustomSecondary(e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="d-divider" />

            <div className="row-between" style={{ marginBottom: 10 }}>
              <div className="d-kicker" style={{ margin: 0 }}>
                match the album cover
              </div>
              <button
                type="button"
                className="d-chip"
                onClick={() => {
                  void patchSetting("matchCoverColors", true);
                  void patchSetting("lyricColorText", "#ffffff");
                  void patchSetting("lyricColorHighlight", "#e8b4ff");
                  void patchSetting("lyricColorSecondary", "#b9b4c4");
                }}
              >
                reset colors
              </button>
            </div>
            <ToggleRow
              label="Match album cover colours"
              sub="Turn off to pick custom lyric colors"
              checked={settings.matchCoverColors}
              onChange={(v) => void patchSetting("matchCoverColors", v)}
            />
            {!settings.matchCoverColors && (
              <div className="custom-pickers" style={{ marginTop: 10 }}>
                <label>
                  <span>Lyric text</span>
                  <input
                    type="color"
                    value={settings.lyricColorText}
                    onChange={(e) => void patchSetting("lyricColorText", e.target.value)}
                  />
                </label>
                <label>
                  <span>Highlight</span>
                  <input
                    type="color"
                    value={settings.lyricColorHighlight}
                    onChange={(e) => void patchSetting("lyricColorHighlight", e.target.value)}
                  />
                </label>
                <label>
                  <span>Secondary</span>
                  <input
                    type="color"
                    value={settings.lyricColorSecondary}
                    onChange={(e) => void patchSetting("lyricColorSecondary", e.target.value)}
                  />
                </label>
              </div>
            )}

            <div className="d-divider" />

            <div className="d-slider-row">
              <div className="d-slider-head">
                <span>Overlay opacity</span>
                <span className="d-mono">{Math.round(settings.opacity * 100)}%</span>
              </div>
              <input
                type="range"
                className="d-range"
                min="0.2"
                max="1"
                step="0.05"
                value={settings.opacity}
                onChange={(e) => void patchSetting("opacity", Number(e.target.value))}
              />
            </div>

            <div className="d-slider-row">
              <div className="d-slider-head">
                <span>Edge glow strength</span>
                <span className="d-mono">{settings.glowSize}</span>
              </div>
              <input
                type="range"
                className="d-range"
                min="4"
                max="18"
                step="1"
                value={settings.glowSize}
                onChange={(e) => void patchSetting("glowSize", Number(e.target.value))}
              />
            </div>

            <ToggleRow
              label="Rotating edge gradient"
              sub="Smooth 18s orbit around rim"
              checked={rotateGlow}
              onChange={toggleRotateGlow}
            />
          </section>
        )}

        {activeTab === "font" && (
          <section className="d-card">
            <div className="d-kicker">font pack (offline ofl)</div>
            <div className="font-grid" role="group" aria-label="Font packs">
              {FONT_OPTIONS.map((fp) => (
                <button
                  key={fp.id}
                  type="button"
                  className={`d-font-card fp-${fp.id === "auto" ? "calm" : fp.id}${
                    settings.fontPack === fp.id ? " active" : ""
                  }`}
                  onClick={() => void patchSetting("fontPack", fp.id)}
                >
                  <span className="d-font-sample">{fp.sample}</span>
                  <span className="d-font-label">{fp.label}</span>
                </button>
              ))}
            </div>

            <div className="d-divider" />

            <div className="d-slider-row">
              <div className="d-slider-head">
                <span>Lyric scale</span>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span className="d-mono">{Math.round(settings.lyricSize * 100)}%</span>
                  <button
                    type="button"
                    className="d-chip"
                    style={{ height: 22 }}
                    onClick={() => void patchSetting("lyricSize", 1.0)}
                  >
                    reset
                  </button>
                </div>
              </div>
              <input
                type="range"
                className="d-range"
                min="0.6"
                max="1.5"
                step="0.05"
                value={settings.lyricSize}
                onChange={(e) => void patchSetting("lyricSize", Number(e.target.value))}
              />
            </div>

            <div className="pos-row">
              <div>
                <div className="d-kicker" style={{ margin: 0 }}>lyric position</div>
                <div className="d-mono" style={{ marginTop: 4 }}>
                  {POSITION_GRID.find((p) => p.id === settings.lyricPosition)?.label ?? settings.lyricPosition}
                </div>
              </div>
              <div className="pos-grid" role="group" aria-label="Lyric screen position">
                {POSITION_GRID.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    title={p.label}
                    aria-label={p.label}
                    className={`pos-cell${settings.lyricPosition === p.id ? " active" : ""}`}
                    onClick={() => void patchSetting("lyricPosition", p.id)}
                  >
                    {p.glyph}
                  </button>
                ))}
              </div>
            </div>

            <div className="d-divider" />

            <div className="d-kicker">lyric colour while playing</div>
            <div className="chip-grid" role="group" aria-label="Lyric colour mode">
              {COLOR_MODE_OPTIONS.map((cm) => (
                <button
                  key={cm.id}
                  type="button"
                  className={`d-chip${lyricColorMode === cm.id ? " active" : ""}`}
                  onClick={() => selectColorMode(cm.id)}
                >
                  {cm.label}
                </button>
              ))}
            </div>
          </section>
        )}

        {activeTab === "system" && (
          <>
            <section className="d-card">
              <div className="d-kicker">local player (no upload)</div>
              <label
                className="d-dropzone"
                onDragOver={(e: DragEvent) => e.preventDefault()}
                onDrop={(e: DragEvent) => {
                  e.preventDefault();
                  void handleLocalFiles([...e.dataTransfer.files]);
                }}
              >
                <input
                  type="file"
                  accept="audio/*,video/mp4,.lrc,.cho,.chopro,.crd,.chordpro,.mp3,.m4a,.flac,.wav,.ogg,.opus,.mp4"
                  multiple
                  hidden
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    const f = [...(e.target.files ?? [])];
                    e.target.value = "";
                    if (f.length) void handleLocalFiles(f);
                  }}
                />
                {localStatus}
              </label>
              <audio
                ref={audioRef}
                controls
                className="d-audio"
                onPlay={(e) => {
                  if (localMetaRef.current) {
                    const p: LocalTrackEvent = {
                      ...localMetaRef.current,
                      position: e.currentTarget.currentTime,
                      playing: true,
                    };
                    setLocalOverride(p);
                    void emit("local-track", p).catch(() => {});
                  }
                }}
                onPause={(e) => {
                  if (localMetaRef.current) {
                    const p: LocalTrackEvent = {
                      ...localMetaRef.current,
                      position: e.currentTarget.currentTime,
                      playing: false,
                    };
                    setLocalOverride(p);
                    void emit("local-track", p).catch(() => {});
                  }
                }}
                onSeeked={(e) => {
                  if (localMetaRef.current) {
                    const p: LocalTrackEvent = {
                      ...localMetaRef.current,
                      position: e.currentTarget.currentTime,
                      playing: !e.currentTarget.paused,
                    };
                    setLocalOverride(p);
                    void emit("local-track", p).catch(() => {});
                  }
                }}
              />
            </section>

            <section className="d-card">
              <div className="row-between">
                <div className="d-kicker" style={{ margin: 0 }}>guitar chords</div>
                <button
                  type="button"
                  className={`d-chip${showChords ? " active" : ""}`}
                  style={{ height: 26 }}
                  onClick={toggleShowChords}
                >
                  {showChords ? "on (C)" : "off"}
                </button>
              </div>
              {showChords && (
                <div style={{ marginTop: 12 }}>
                  <ChordsStrip sheet={chordSheet} title={activeTitle} artist={activeArtist} />
                  <textarea
                    className="d-textarea"
                    rows={3}
                    value={chordDraft}
                    onChange={(e) => {
                      const v = e.target.value;
                      setChordDraft(v);
                      setChordSheet(v.trim() ? parseChordPro(v) : null);
                    }}
                    placeholder={"Paste ChordPro or chords (e.g. [Am]Today is gonna [F]be the [G]day)"}
                  />
                </div>
              )}
            </section>

            <section className="d-card">
              <div className="d-kicker">screen &amp; system</div>
              <div className="d-select-row">
                <span>Monitor</span>
                <select
                  className="d-select"
                  value={settings.monitorIndex}
                  onChange={(e) => void patchSetting("monitorIndex", Number(e.target.value))}
                >
                  {monitors.map((m) => (
                    <option key={m.index} value={m.index}>
                      {m.name} ({m.width}×{m.height}){m.primary ? " ★" : ""}
                    </option>
                  ))}
                </select>
              </div>
              <ToggleRow
                label="Keep screen awake"
                sub="Prevents Windows sleep while Lumos is open"
                checked={settings.keepAwake}
                onChange={(v) => void patchSetting("keepAwake", v)}
              />
              <ToggleRow
                label="Click-through overlay"
                sub="Ctrl+Shift+L"
                checked={settings.clickThrough}
                onChange={(v) => void patchSetting("clickThrough", v)}
              />
              <ToggleRow
                label="Always on top"
                checked={settings.alwaysOnTop}
                onChange={(v) => void patchSetting("alwaysOnTop", v)}
              />
              <ToggleRow
                label="Ambient idle glow"
                sub="Off keeps screen dark"
                checked={settings.ambientIdle}
                onChange={(v) => void patchSetting("ambientIdle", v)}
              />
              <ToggleRow
                label="Game mode (low GPU)"
                checked={settings.gameModeLowGpu}
                onChange={(v) => void patchSetting("gameModeLowGpu", v)}
              />
              <ToggleRow
                label="Reduce motion"
                checked={settings.reduceMotion}
                onChange={(v) => void patchSetting("reduceMotion", v)}
              />
              <ToggleRow
                label="Start with Windows"
                checked={settings.autostart}
                onChange={(v) => void patchSetting("autostart", v)}
              />

              <div className="d-hotkey-foot">
                <span className="d-mono">
                  F11 stage · Ctrl+Shift+B overlay · Ctrl+Shift+L click · Ctrl+Shift+Q quit
                </span>
                <button
                  type="button"
                  className="d-chip"
                  onClick={() => void invoke("clear_cache_cmd").catch(() => {})}
                >
                  clear cache
                </button>
              </div>
            </section>

            <section className="d-card">
              <div className="row-between" style={{ marginBottom: 10 }}>
                <div>
                  <div className="d-kicker" style={{ margin: 0 }}>hot update · in-app installer</div>
                  <div className="d-mono" style={{ marginTop: 3 }}>
                    Installed: v{CURRENT_APP_VERSION}
                    {updateInfo ? ` · Latest: v${updateInfo.latestVersion}` : ""}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="d-chip"
                    disabled={updateBusy}
                    onClick={() => void checkForUpdates()}
                  >
                    {updateBusy ? "checking..." : "check now"}
                  </button>
                  <button
                    type="button"
                    className="d-chip"
                    onClick={() =>
                      void invoke("open_external_url", { url: `${portalOrigin}/download` }).catch(() => {})
                    }
                  >
                    open site
                  </button>
                </div>
              </div>

              {updateMsg && (
                <div className={`update-status${updateInfo?.available ? " is-new" : ""}`}>
                  {updateMsg}
                </div>
              )}

              {updateInfo?.releaseNotes && (
                <div className="d-mono" style={{ marginTop: 6, marginBottom: 10 }}>
                  {updateInfo.releaseNotes}
                </div>
              )}

              <div className="update-form">
                <input
                  className="d-text-input"
                  type="email"
                  value={updateEmail}
                  onChange={(e) => setUpdateEmail(e.target.value)}
                  placeholder="Email bound to your token"
                />
                <input
                  className="d-text-input"
                  type="password"
                  value={updateToken}
                  onChange={(e) => setUpdateToken(e.target.value)}
                  placeholder="Access token (downloads & launches setup directly)"
                />
                <button
                  type="button"
                  className="d-btn primary"
                  disabled={updateBusy || updateToken.trim().length < 8}
                  onClick={() => void installHotUpdate()}
                >
                  download &amp; install
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  sub,
  checked,
  onChange,
}: {
  label: string;
  sub?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="d-toggle-row"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="d-toggle-text">
        <span>{label}</span>
        {sub && <span className="d-mono">{sub}</span>}
      </span>
      <span className={`d-switch${checked ? " on" : ""}`} aria-hidden="true">
        <span className="d-switch-thumb" />
      </span>
    </button>
  );
}
