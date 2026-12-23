import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
  fromLyricsfile,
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
import { hex, paletteFrom } from "@/lib/palette";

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
  devModeLimit?: number;
};

type RecentLocal = { name: string; title: string; artist: string; playedAt: number };
type RecentSpotify = { id: string; title: string; artist: string; album: string; art: string | null; playedAt: string; url: string | null };

const RECENTS_KEY = "lumos:local-recents";
const MEDIA_EXT = /\.(mp3|m4a|flac|wav|ogg|oga|opus|mp4|webm)$/i;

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

async function fetchLyrics(title: string, artist: string, duration: number): Promise<Line[]> {
  try {
    const q = `${title} ${artist}`.trim();
    if (!q) return [];
    const res = await fetch(`https://lrclib.net/api/v2/search?q=${encodeURIComponent(q)}`);
    if (!res.ok) return [];
    const hits = (await res.json()) as Hit[];
    const best = pickHit(hits, { title, artist, duration });
    if (!best) return [];
    const full = (await fetch(`https://lrclib.net/api/get/${best.id}`).then((r) => r.json())) as Hit & {
      lyricsfile?: string;
    };
    if (full.syncedLyrics) return withWords(parseLrc(full.syncedLyrics));
    if (full.plainLyrics) return withWords(spreadPlain(full.plainLyrics, duration || full.duration || 200));
    if (full.lyricsfile) return withWords(fromLyricsfile(null));
    return [];
  } catch {
    return [];
  }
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
  const audioRef = useRef<HTMLAudioElement>(null);
  const [dragging, setDragging] = useState(false);
  const [title, setTitle] = useState("No track loaded");
  const [artist, setArtist] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [curIdx, setCurIdx] = useState(-1);
  const [sung, setSung] = useState(0);
  const [statusNote, setStatusNote] = useState("Drop a local file or unlock Spotify below.");
  const [recents, setRecents] = useState<RecentLocal[]>(() => readRecents());
  const [manualQuery, setManualQuery] = useState("");
  const [reduceMotion, setReduceMotion] = useState(false);

  // Email + token gate state for Spotify linking
  const [gateEmail, setGateEmail] = useState("");
  const [gateToken, setGateToken] = useState("");
  const [gateBusy, setGateBusy] = useState(false);

  // Spotify OAuth state
  const [sp, setSp] = useState<SpotifyStatus | null>(null);
  const [spRecent, setSpRecent] = useState<RecentSpotify[]>([]);
  const [spError, setSpError] = useState<string | null>(null);
  const [spTrack, setSpTrack] = useState<{ title: string; artist: string; art: string | null; playing: boolean } | null>(null);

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

  useEffect(() => {
    void loadSpotifyStatus();
    const errParam = new URLSearchParams(window.location.search).get("spotify_error");
    if (errParam) setSpError(`Spotify sign-in returned: ${errParam}`);
  }, [loadSpotifyStatus]);

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-motion", reduceMotion);
    return () => document.documentElement.classList.remove("reduce-motion");
  }, [reduceMotion]);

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
    setSp((prev) => (prev ? { ...prev, accessGranted: false, connected: false, syncEnabled: false } : null));
    setSpTrack(null);
    setSpRecent([]);
    onPlayingChange(false);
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
        };
        if (!active || !data.ok || !data.track) {
          onPlayingChange(false);
          return;
        }
        onPlayingChange(data.playing);
        setSpTrack({ title: data.track.title, artist: data.track.artist, art: data.track.art, playing: data.playing });
        const key = `${data.track.title}|${data.track.artist}`;
        if (key !== lastKey) {
          lastKey = key;
          setTitle(data.track.title);
          setArtist(data.track.artist);
          setStatusNote("Synced from Spotify");
          const lyr = await fetchLyrics(data.track.title, data.track.artist, data.track.duration);
          if (active) setLines(lyr);
          if (data.track.art) {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              const c = document.createElement("canvas");
              c.width = c.height = 24;
              const g = c.getContext("2d");
              if (!g) return;
              g.drawImage(img, 0, 0, 24, 24);
              const pal = paletteFrom(g.getImageData(0, 0, 24, 24).data, 3).map(hex);
              onPalette(pal);
            };
            img.src = data.track.art;
          }
        }
        const i = lineAt(lines, data.track.position);
        setCurIdx(i);
        setSung(i >= 0 ? wordsAt(lines[i], data.track.position) : 0);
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
  }, [sp?.accessGranted, sp?.connected, sp?.syncEnabled, lines, loadSpotifyStatus, onPalette, onPlayingChange]);

  async function toggleSpotifySetting(key: "syncEnabled" | "recentlyPlayedEnabled", value: boolean) {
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
    if (key === "recentlyPlayedEnabled" && value) {
      const r = await fetch("/api/spotify/recently-played").then((x) => x.json());
      if (r.ok && Array.isArray(r.items)) setSpRecent(r.items as RecentSpotify[]);
    }
    if (key === "recentlyPlayedEnabled" && !value) setSpRecent([]);
  }

  async function unlinkSpotify() {
    await fetch("/api/spotify/unlink", { method: "POST" });
    setSp((prev) => (prev ? { ...prev, connected: false, syncEnabled: false, recentlyPlayedEnabled: false } : null));
    setSpTrack(null);
    setSpRecent([]);
    onPlayingChange(false);
  }

  async function handleFiles(fileList: File[]) {
    const media = fileList.find((f) => f.type.startsWith("audio/") || f.type === "video/mp4" || MEDIA_EXT.test(f.name));
    const lrcFile = fileList.find((f) => /\.lrc$/i.test(f.name));

    if (!media) {
      if (lrcFile) {
        setLines(withWords(parseLrc(await lrcFile.text())));
        setStatusNote(`Loaded local lyrics: ${lrcFile.name}`);
      }
      return;
    }

    const url = URL.createObjectURL(media);
    if (audioRef.current) {
      audioRef.current.src = url;
      void audioRef.current.play().catch(() => {});
    }
    const guess = guessFromFilename(media.name);
    setTitle(guess.title);
    setArtist(guess.artist);
    saveRecent({ name: media.name, title: guess.title, artist: guess.artist, playedAt: Date.now() });
    setRecents(readRecents());

    if (lrcFile) {
      setLines(withWords(parseLrc(await lrcFile.text())));
      setStatusNote(`Local media + ${lrcFile.name} (no upload)`);
    } else {
      setStatusNote("Local file playing (no upload) — fetching LRCLIB lyrics...");
      const lyr = await fetchLyrics(guess.title, guess.artist, 200);
      setLines(lyr);
      setStatusNote(lyr.length ? "Local file + LRCLIB lyrics (no upload)" : "Local file playing (no synced lyrics found)");
    }
  }

  async function handleManualLookup() {
    const q = manualQuery.trim();
    if (!q) return;
    setStatusNote("Searching LRCLIB...");
    const cleaned = q.replace(/https?:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]+).*/, "$1");
    const lyr = await fetchLyrics(cleaned, "", 200);
    setTitle(q);
    setArtist("");
    setLines(lyr);
    setCurIdx(0);
    setSung(Infinity);
    setStatusNote(lyr.length ? `Loaded ${lyr.length} lines from LRCLIB` : "No synced lyrics found for that query.");
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const files = [...e.dataTransfer.files];
    if (files.length) void handleFiles(files);
  };

  const curLine = curIdx >= 0 ? lines[curIdx] : null;
  const nextLine = curIdx >= 0 ? lines[curIdx + 1] : lines[0];

  return (
    <div>
      <h1 className="section-title">listen &amp; preview.</h1>
      <p className="section-sub">
        Play local files (MP3, M4A, FLAC, WAV, OGG, MP4 + <span className="mono">.lrc</span>) free
        in your browser with zero uploads. Spotify linking requires the token issued to your email.
      </p>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>Local media (free · no upload)</h3>
          <label
            className={`dropzone${dragging ? " hot" : ""}`}
            style={{ display: "block", marginTop: 12 }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input
              type="file"
              accept="audio/*,video/mp4,.lrc,.mp3,.m4a,.flac,.wav,.ogg,.opus,.mp4"
              multiple
              hidden
              onChange={(e: ChangeEvent<HTMLInputElement>) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length) void handleFiles(files);
              }}
            />
            <strong>Drop audio / MP4 + optional .lrc</strong>
            <div style={{ color: "var(--dim)", fontSize: 12.5, marginTop: 6 }}>
              Stays strictly on your device. Recent list saved locally.
            </div>
          </label>
          <audio
            ref={audioRef}
            controls
            style={{ width: "100%", marginTop: 14 }}
            onPlay={() => onPlayingChange(true)}
            onPause={() => onPlayingChange(false)}
            onTimeUpdate={(e) => {
              const t = e.currentTarget.currentTime;
              const i = lineAt(lines, t + 0.08);
              setCurIdx(i);
              setSung(i >= 0 ? wordsAt(lines[i], t + 0.08) : 0);
            }}
          />
          {recents.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div className="mono" style={{ color: "var(--dim)", marginBottom: 6 }}>
                recent local files (this browser only)
              </div>
              {recents.slice(0, 4).map((r) => (
                <div key={r.name} style={{ fontSize: 12.5, color: "var(--muted)", padding: "2px 0" }}>
                  {r.artist ? `${r.artist} — ${r.title}` : r.title}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="row" style={{ marginBottom: 6 }}>
            <h3 style={{ margin: 0 }}>Spotify Connect</h3>
            <span className="badge">invite only · max 5</span>
          </div>
          <p style={{ fontSize: 13, marginBottom: 12 }}>
            Locked until you enter the access token issued to your email. Scopes:{" "}
            <span className="mono">currently-playing</span> &amp;{" "}
            <span className="mono">recently-played</span> only. Encrypted in D1; toggles default off.
          </p>

          {spError && (
            <div className="notice err" style={{ marginBottom: 10 }}>
              {spError}
            </div>
          )}

          {!sp?.accessGranted ? (
            <form onSubmit={unlockSpotify} style={{ marginBottom: 12 }}>
              <div className="field">
                <label>Invited Email</label>
                <input
                  type="email"
                  required
                  className="input"
                  value={gateEmail}
                  onChange={(e) => setGateEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <div className="field">
                <label>Access Token</label>
                <input
                  required
                  className="input mono"
                  value={gateToken}
                  onChange={(e) => setGateToken(e.target.value)}
                  placeholder="lms_..."
                  autoComplete="off"
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={gateBusy}>
                {gateBusy ? "verifying..." : "unlock spotify link"}
              </button>
            </form>
          ) : !sp.connected ? (
            <div style={{ marginBottom: 12 }}>
              <div className="row" style={{ marginBottom: 10 }}>
                <span className="badge ok">unlocked{sp.accessEmail ? ` · ${sp.accessEmail}` : ""}</span>
                <span className="spacer" />
                <button className="btn btn-sm" onClick={() => void lockSession()}>
                  lock
                </button>
              </div>
              <div className="row">
                <a
                  className="btn btn-primary"
                  href="/api/spotify/connect?returnTo=/listen"
                  onClick={(e) => {
                    if (!sp.configured) {
                      e.preventDefault();
                      setSpError(
                        "Set SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, and TOKEN_SECRET via wrangler secret first.",
                      );
                    }
                  }}
                >
                  connect spotify
                </a>
                {!sp.configured && <span className="badge warn">env not set</span>}
              </div>
            </div>
          ) : (
            <div style={{ marginBottom: 12 }}>
              <div className="row" style={{ marginBottom: 8 }}>
                <span className="badge ok">connected</span>
                <span className="spacer" />
                <button className="btn btn-sm btn-danger" onClick={() => void unlinkSpotify()}>
                  unlink &amp; delete tokens
                </button>
              </div>
              <div className="toggle">
                <span>Currently playing sync (default off)</span>
                <input
                  type="checkbox"
                  checked={Boolean(sp.syncEnabled)}
                  onChange={(e) => void toggleSpotifySetting("syncEnabled", e.target.checked)}
                />
              </div>
              <div className="toggle">
                <span>Recently played list (default off)</span>
                <input
                  type="checkbox"
                  checked={Boolean(sp.recentlyPlayedEnabled)}
                  onChange={(e) => void toggleSpotifySetting("recentlyPlayedEnabled", e.target.checked)}
                />
              </div>
              {spTrack && (
                <div className="notice" style={{ marginTop: 10 }}>
                  {spTrack.playing ? "Playing" : "Paused"}: <strong>{spTrack.title}</strong> —{" "}
                  {spTrack.artist}
                </div>
              )}
              {spRecent.length > 0 && (
                <div style={{ marginTop: 10, fontSize: 12.5, color: "var(--muted)" }}>
                  {spRecent.slice(0, 4).map((x) => (
                    <div key={`${x.id}-${x.playedAt}`}>
                      {x.artist} — {x.title}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="row" style={{ marginTop: 10 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              placeholder="Manual fallback: Artist - Title or link"
            />
            <button className="btn btn-sm" onClick={() => void handleManualLookup()}>
              lyrics
            </button>
          </div>
        </div>
      </div>

      <div className="lyric-stage">
        <div className="mono" style={{ color: "var(--dim)" }}>
          {title}
          {artist ? ` · ${artist}` : ""} — {statusNote}
        </div>
        <div className="lyric-cur">
          {curLine ? (
            curLine.words?.length ? (
              curLine.words.map((w, i) => (
                <span key={i} className={`lyric-word${i < sung ? " on" : ""}`}>
                  {w.text}
                </span>
              ))
            ) : (
              curLine.text || "•••"
            )
          ) : (
            <span style={{ color: "var(--dim)" }}>Waiting for playback</span>
          )}
        </div>
        {nextLine?.text && <div className="lyric-next">{nextLine.text}</div>}
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <div className="row">
          <label className="row" style={{ cursor: "pointer", fontSize: 13.5 }}>
            <input type="checkbox" checked={lowGpu} onChange={(e) => onLowGpuChange(e.target.checked)} />
            Game mode (low GPU glow)
          </label>
          <label className="row" style={{ cursor: "pointer", fontSize: 13.5 }}>
            <input
              type="checkbox"
              checked={reduceMotion}
              onChange={(e) => setReduceMotion(e.target.checked)}
            />
            Reduce motion
          </label>
        </div>
      </div>
    </div>
  );
}
