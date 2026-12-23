import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { emit, listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { parseBlob } from "music-metadata";
import { Glow } from "./components/Glow";
import { Lyrics } from "./components/Lyrics";
import { clock, guessFromFilename, lineAt, parseLrc, withWords, wordsAt, type Line } from "./lib/lrc";
import { PRESETS } from "./lib/palette";
import { lookupLyricsAndArt } from "./lib/lrclib";
import { cleanMediaMetadata, friendlyPlayerName } from "./lib/titleClean";
import { DEFAULT_SETTINGS, migrateSettings, type AppSettings, type MonitorInfo, type NowPlayingPayload } from "./types";

const LOCAL_AUDIO_EXT = /\.(mp3|m4a|flac|wav|ogg|oga|opus|mp4|webm)$/i;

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
  const [np, setNp] = useState<NowPlayingPayload | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [artColors, setArtColors] = useState<string[] | null>(null);
  const [artEdgeColors, setArtEdgeColors] = useState<string[] | null>(null);
  const [restOpacity, setRestOpacity] = useState(0);
  const [idx, setIdx] = useState(-1);
  const [sung, setSung] = useState(0);
  const [wordProgress, setWordProgress] = useState(0);
  const [localOverride, setLocalOverride] = useState<LocalTrackEvent | null>(null);

  const npRef = useRef<NowPlayingPayload | null>(null);
  const localRef = useRef<LocalTrackEvent | null>(null);
  const localAnchorRef = useRef<{ pos: number; at: number }>({ pos: 0, at: 0 });
  const linesRef = useRef<Line[]>([]);
  const settingsRef = useRef<AppSettings>(DEFAULT_SETTINGS);
  const audioLevelRef = useRef(0.0);
  const lastLookupKey = useRef("");
  const lastPlayingAtRef = useRef<number>(0);
  const pausedSinceRef = useRef<number | null>(null);

  settingsRef.current = settings;
  linesRef.current = lines;
  npRef.current = np;
  localRef.current = localOverride;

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
      setNp(e.payload);
      if (e.payload.playing && e.payload.title) {
        setLocalOverride(null);
      }
    });
    const unlistenLocal = listen<LocalTrackEvent | null>("local-track", (e) => {
      setLocalOverride(e.payload);
      if (e.payload) {
        localAnchorRef.current = { pos: e.payload.position, at: performance.now() };
        setLines(e.payload.lines);
        if (e.payload.colors) setArtColors(e.payload.colors);
        setArtEdgeColors(null);
      }
    });

    return () => {
      void unlistenSettings.then((f) => f());
      void unlistenLevel.then((f) => f());
      void unlistenNp.then((f) => f());
      void unlistenLocal.then((f) => f());
    };
  }, []);

  // Fetch LRCLIB lyrics + album palette whenever SMTC song changes
  useEffect(() => {
    if (!np || !np.title || localOverride) return;
    const cleaned = cleanMediaMetadata(np.title, np.artist);
    const key = `${cleaned.artist}|${cleaned.title}`.toLowerCase();
    if (key === lastLookupKey.current) return;
    lastLookupKey.current = key;

    let cancelled = false;
    setLines([]);
    setIdx(-1);
    setSung(0);

    void lookupLyricsAndArt({
      title: cleaned.title,
      artist: cleaned.artist,
      duration: np.duration,
      embeddedArt: np.thumbnailDataUrl,
    }).then((res) => {
      if (cancelled) return;
      setLines(res.lines);
      if (res.colors?.length) setArtColors(res.colors);
      setArtEdgeColors(res.edgeColors?.length === 4 ? res.edgeColors : null);
    });

    return () => {
      cancelled = true;
    };
  }, [np, localOverride]);

  // 60fps smooth sync loop (WASAPI level brightness pulse, attack ~60ms / release ~280ms, rest states)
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
        const delta = isPlaying ? Math.max(0, Math.min(20, (nowMs - p.updatedAtMs) / 1000)) : 0;
        pos = p.position + delta;
      }

      // Rest state rules:
      // - Playing: full rest opacity (1.0)
      // - Paused: hold at 0.35 for 10s, then fade out to 0
      // - Stopped / nothing playing for 3s: fade to 0
      // - Ambient idle (if explicitly enabled): max 0.15, no beat modulation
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

      // Attack ~60ms, release ~280ms; clamped [0, 1]; disabled in reduce-motion / game mode / idle.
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
        const nextT =
          line.words[wCount]?.t ?? line.end ?? curLines[i + 1]?.t ?? w.t + 0.45;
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
  }, []);

  // Esc hides overlay when focused (non-click-through mode)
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

  const activeTitle = localOverride?.title || (np?.title ? cleanMediaMetadata(np.title, np.artist).title : "");
  const activeArtist = localOverride?.artist || (np?.title ? cleanMediaMetadata(np.title, np.artist).artist : "");
  const meta =
    settings.showChip && activeTitle
      ? `♪ ${activeTitle}${activeArtist ? ` · ${activeArtist}` : ""}`
      : undefined;

  return (
    <div ref={rootRef} className="overlay-root">
      {!settings.clickThrough && (
        <div className="interactive-hint">
          Click-through OFF · press Ctrl+Shift+L to pass clicks through · Esc to hide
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
            accent={glowColors[0]}
          />
        )}
      </div>
    </div>
  );
}

function ControlsView() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [np, setNp] = useState<NowPlayingPayload | null>(null);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [audioLvl, setAudioLvl] = useState(0);
  const [localStatus, setLocalStatus] = useState("Drop MP3 / M4A / FLAC / WAV / OGG / MP4 + .lrc");
  const audioRef = useRef<HTMLAudioElement>(null);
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
    void invoke<NowPlayingPayload | null>("get_now_playing").then((p) => {
      if (p) setNp(p);
    }).catch(() => {});
    void invoke<MonitorInfo[]>("list_monitors").then(setMonitors).catch(() => {});

    const unlistenNp = listen<NowPlayingPayload>("now-playing", (e) => setNp(e.payload));
    const unlistenLvl = listen<number>("audio-level", (e) => setAudioLvl(e.payload));
    const unlistenSettings = listen<Partial<AppSettings>>("settings-changed", (e) =>
      setSettings(migrateSettings(e.payload)),
    );

    return () => {
      void unlistenNp.then((f) => f());
      void unlistenLvl.then((f) => f());
      void unlistenSettings.then((f) => f());
    };
  }, []);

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
      } else if (key === "monitorIndex") {
        await invoke("move_to_monitor", { index: value }).catch(() => {});
      }
    },
    [settings],
  );

  async function handleLocalFiles(files: File[]) {
    const media = files.find((f) => f.type.startsWith("audio/") || LOCAL_AUDIO_EXT.test(f.name));
    const lrcFile = files.find((f) => /\.lrc$/i.test(f.name));
    if (!media && lrcFile && localMetaRef.current) {
      const parsed = withWords(parseLrc(await lrcFile.text()));
      localMetaRef.current.lines = parsed;
      setLocalStatus(`Loaded ${lrcFile.name}`);
      await emit("local-track", {
        ...localMetaRef.current,
        position: audioRef.current?.currentTime ?? 0,
        playing: !(audioRef.current?.paused ?? true),
      });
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

    let lines: Line[] = [];
    let colors: string[] | null = null;
    if (lrcFile) {
      lines = withWords(parseLrc(await lrcFile.text()));
      const res = await lookupLyricsAndArt({ title, artist, duration, embeddedArt });
      colors = res.colors;
    } else {
      const res = await lookupLyricsAndArt({ title, artist, duration, embeddedArt });
      lines = res.lines;
      colors = res.colors;
    }

    localMetaRef.current = { title, artist, duration, lines, artUrl: embeddedArt, colors };
    const url = URL.createObjectURL(media);
    if (audioRef.current) {
      audioRef.current.src = url;
      void audioRef.current.play().catch(() => {});
    }
    setLocalStatus(`Playing local: ${title}`);
    await emit("local-track", {
      ...localMetaRef.current,
      position: 0,
      playing: true,
    });
  }

  const cleaned = np?.title ? cleanMediaMetadata(np.title, np.artist) : null;

  return (
    <div className="controls-root">
      <div className="controls-head">
        <h1>lumos. windows</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="c-btn primary" onClick={() => void invoke("set_overlay_visible", { visible: true })}>
            Show Overlay
          </button>
          <button className="c-btn" onClick={() => void invoke("quit_app")}>
            Quit
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>Now Playing (SMTC)</h2>
        {cleaned ? (
          <div className="np-meta">
            {np?.thumbnailDataUrl ? (
              <img className="np-art" src={np.thumbnailDataUrl} alt="" />
            ) : (
              <div className="np-art" />
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{cleaned.title}</div>
              <div className="mono-sm">{cleaned.artist || np?.album || "Unknown artist"}</div>
              <div className="mono-sm" style={{ marginTop: 4 }}>
                <span className={`badge-pill${np?.playing ? " live" : ""}`}>
                  {friendlyPlayerName(np?.sourceApp)} · {np?.playing ? "Playing" : "Paused"}
                </span>{" "}
                {clock(np?.position ?? 0)} / {clock(np?.duration ?? 0)} · WASAPI {Math.round(audioLvl * 100)}%
              </div>
            </div>
          </div>
        ) : (
          <div className="mono-sm">Play Spotify, Chrome/YouTube, or VLC to detect automatically.</div>
        )}
      </div>

      <div className="panel">
        <h2>Local File Player (no upload)</h2>
        <label
          className="drop-box"
          onDragOver={(e: DragEvent) => e.preventDefault()}
          onDrop={(e: DragEvent) => {
            e.preventDefault();
            void handleLocalFiles([...e.dataTransfer.files]);
          }}
        >
          <input
            type="file"
            accept="audio/*,video/mp4,.lrc,.mp3,.m4a,.flac,.wav,.ogg,.opus,.mp4"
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
          style={{ width: "100%", marginTop: 10, height: 34 }}
          onPlay={(e) => {
            if (localMetaRef.current) {
              void emit("local-track", {
                ...localMetaRef.current,
                position: e.currentTarget.currentTime,
                playing: true,
              });
            }
          }}
          onPause={(e) => {
            if (localMetaRef.current) {
              void emit("local-track", {
                ...localMetaRef.current,
                position: e.currentTarget.currentTime,
                playing: false,
              });
            }
          }}
          onSeeked={(e) => {
            if (localMetaRef.current) {
              void emit("local-track", {
                ...localMetaRef.current,
                position: e.currentTarget.currentTime,
                playing: !e.currentTarget.paused,
              });
            }
          }}
        />
      </div>

      <div className="panel">
        <h2>Overlay &amp; Glow</h2>
        <div className="ctrl-row">
          <span>Click-through (Ctrl+Shift+L)</span>
          <input
            type="checkbox"
            checked={settings.clickThrough}
            onChange={(e) => void patchSetting("clickThrough", e.target.checked)}
          />
        </div>
        <div className="ctrl-row">
          <span>Always on top</span>
          <input
            type="checkbox"
            checked={settings.alwaysOnTop}
            onChange={(e) => void patchSetting("alwaysOnTop", e.target.checked)}
          />
        </div>
        <div className="ctrl-row">
          <span>Monitor</span>
          <select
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
        <div className="ctrl-row">
          <span>Palette</span>
          <select
            value={settings.palette}
            onChange={(e) => void patchSetting("palette", e.target.value)}
          >
            {Object.keys(PRESETS).map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="ctrl-row">
          <span>Opacity ({Math.round(settings.opacity * 100)}%)</span>
          <input
            type="range"
            min="0.2"
            max="1"
            step="0.05"
            value={settings.opacity}
            onChange={(e) => void patchSetting("opacity", Number(e.target.value))}
          />
        </div>
        <div className="ctrl-row">
          <span>Glow intensity ({settings.glowSize})</span>
          <input
            type="range"
            min="4"
            max="18"
            step="1"
            value={settings.glowSize}
            onChange={(e) => void patchSetting("glowSize", Number(e.target.value))}
          />
        </div>
        <div className="ctrl-row">
          <span>Lyric style</span>
          <select
            value={settings.lyricStyle}
            onChange={(e) => void patchSetting("lyricStyle", e.target.value as AppSettings["lyricStyle"])}
          >
            <option value="sing">sing</option>
            <option value="thread">thread</option>
            <option value="poster">poster</option>
            <option value="off">off</option>
          </select>
        </div>
        <div className="ctrl-row">
          <span>Font pack</span>
          <select
            value={settings.fontPack}
            onChange={(e) => void patchSetting("fontPack", e.target.value as AppSettings["fontPack"])}
          >
            <option value="auto">auto (by style)</option>
            <option value="calm">calm (Manrope)</option>
            <option value="poster">poster (Anton)</option>
            <option value="mono">mono (JetBrains Mono)</option>
            <option value="serif">serif (Instrument Serif)</option>
            <option value="round">round (Nunito)</option>
          </select>
        </div>
        <div className="ctrl-row">
          <span>Lyric position</span>
          <select
            value={settings.lyricPosition}
            onChange={(e) =>
              void patchSetting("lyricPosition", e.target.value as AppSettings["lyricPosition"])
            }
          >
            <option value="top">top</option>
            <option value="center">center</option>
            <option value="bottom">bottom</option>
          </select>
        </div>
        <div className="ctrl-row">
          <span>Lyric size ({Math.round(settings.lyricSize * 100)}%)</span>
          <input
            type="range"
            min="0.6"
            max="1.5"
            step="0.05"
            value={settings.lyricSize}
            onChange={(e) => void patchSetting("lyricSize", Number(e.target.value))}
          />
        </div>
        <div className="ctrl-row">
          <span>Sync nudge ({settings.syncOffsetMs} ms)</span>
          <input
            type="range"
            min="-2000"
            max="2000"
            step="50"
            value={settings.syncOffsetMs}
            onChange={(e) => void patchSetting("syncOffsetMs", Number(e.target.value))}
          />
        </div>
      </div>

      <div className="panel">
        <h2>System &amp; Accessibility</h2>
        <div className="ctrl-row">
          <span>Ambient idle glow</span>
          <input
            type="checkbox"
            checked={settings.ambientIdle}
            onChange={(e) => void patchSetting("ambientIdle", e.target.checked)}
          />
        </div>
        <div className="ctrl-row">
          <span>Game mode (low GPU)</span>
          <input
            type="checkbox"
            checked={settings.gameModeLowGpu}
            onChange={(e) => void patchSetting("gameModeLowGpu", e.target.checked)}
          />
        </div>
        <div className="ctrl-row">
          <span>Reduce motion</span>
          <input
            type="checkbox"
            checked={settings.reduceMotion}
            onChange={(e) => void patchSetting("reduceMotion", e.target.checked)}
          />
        </div>
        <div className="ctrl-row">
          <span>Start with Windows</span>
          <input
            type="checkbox"
            checked={settings.autostart}
            onChange={(e) => void patchSetting("autostart", e.target.checked)}
          />
        </div>
        <div className="ctrl-row">
          <span className="mono-sm">Ctrl+Shift+B overlay · Ctrl+Shift+L click-through · Ctrl+Shift+Q quit</span>
          <button className="c-btn" onClick={() => void invoke("clear_cache_cmd")}>
            Clear cache
          </button>
        </div>
      </div>
    </div>
  );
}
