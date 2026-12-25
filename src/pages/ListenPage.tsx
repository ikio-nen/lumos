import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import {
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
  libraryAvailable?: boolean;
  libraryEnabled?: boolean;
  devModeLimit?: number;
};

type RecentLocal = { name: string; title: string; artist: string; playedAt: number };
type TrackItem = { id: string; title: string; artist: string; album: string; art: string | null; playedAt?: string; addedAt?: string; url: string | null };
type AlbumItem = { id: string; name: string; artist: string; totalTracks: number; art: string | null; url: string | null };
type PlaylistItem = { id: string; name: string; totalTracks: number; art: string | null; url: string | null };
type LibraryTab = "recent" | "liked" | "albums" | "playlists";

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
  // The Spotify poll reads lyrics through this ref so that loading them does not restart the poll.
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const [curIdx, setCurIdx] = useState(-1);
  const [sung, setSung] = useState(0);
  const [statusNote, setStatusNote] = useState("Choose a file or connect Spotify to start.");
  const [recents, setRecents] = useState<RecentLocal[]>(() => readRecents());
  const [manualQuery, setManualQuery] = useState("");
  const [reduceMotion, setReduceMotion] = useState(false);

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
          lastTrack?: { title: string; artist: string; art: string | null } | null;
        };
        if (!active || !data.ok || !data.track) {
          onPlayingChange(false);
          // Idle: only fill an empty card. Never touch the stage or replace a song seen live.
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
        onPlayingChange(data.playing);
        setSpTrack({ title: data.track.title, artist: data.track.artist, art: data.track.art, playing: data.playing });
        const key = `${data.track.title}|${data.track.artist}`;
        if (key !== lastKey) {
          lastKey = key;
          setTitle(data.track.title);
          setArtist(data.track.artist);
          setStatusNote("Synced from Spotify");
          const lyr = await fetchLyrics(data.track.title, data.track.artist, data.track.duration);
          if (!active || key !== lastKey) return; // song changed while lyrics were loading
          linesRef.current = lyr;
          setLines(lyr);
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
        const cur = linesRef.current;
        const i = lineAt(cur, data.track.position);
        setCurIdx(i);
        setSung(i >= 0 ? wordsAt(cur[i], data.track.position) : 0);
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
  }, [sp?.accessGranted, sp?.connected, sp?.syncEnabled, loadSpotifyStatus, onPalette, onPlayingChange]);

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
    onPlayingChange(false);
  }

  async function handleFiles(fileList: File[]) {
    const media = fileList.find((f) => f.type.startsWith("audio/") || f.type === "video/mp4" || MEDIA_EXT.test(f.name));
    const lrcFile = fileList.find((f) => /\.lrc$/i.test(f.name));

    if (!media) {
      if (lrcFile) {
        setLines(withWords(parseLrc(await lrcFile.text())));
        setStatusNote(`Using lyrics from ${lrcFile.name}`);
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
      setStatusNote(`Using lyrics from ${lrcFile.name}`);
    } else {
      setStatusNote("Finding lyrics");
      const lyr = await fetchLyrics(guess.title, guess.artist, 200);
      setLines(lyr);
      setStatusNote(lyr.length ? "Synced lyrics from LRCLIB" : "No synced lyrics found for this song.");
    }
  }

  async function handleManualLookup() {
    const q = manualQuery.trim();
    if (!q) return;
    setStatusNote("Finding lyrics");
    const cleaned = q.replace(/https?:\/\/open\.spotify\.com\/track\/([a-zA-Z0-9]+).*/, "$1");
    const lyr = await fetchLyrics(cleaned, "", 200);
    setTitle(q);
    setArtist("");
    setLines(lyr);
    setCurIdx(0);
    setSung(Infinity);
    setStatusNote(lyr.length ? "Synced lyrics from LRCLIB" : "No synced lyrics found. Check the spelling.");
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
      <h1 className="section-title">Listen</h1>
      <p className="section-sub">
        Play your own files with synced lyrics, right in the browser. Or connect Spotify to follow what
        you&rsquo;re playing.
      </p>

      <div className="grid-2" style={{ marginBottom: 16 }}>
        <div className="card">
          <h3>Play your own file</h3>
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
            <strong>Choose or drop a song</strong>
            <div style={{ color: "var(--dim)", fontSize: 12.5, marginTop: 6 }}>
              MP3, M4A, FLAC, WAV, OGG or MP4, with an .lrc file if you have one. Nothing is uploaded.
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
                Recently played in this browser
              </div>
              {recents.slice(0, 4).map((r) => (
                <div key={r.name} style={{ fontSize: 12.5, color: "var(--muted)", padding: "2px 0" }}>
                  {r.artist ? `${r.title} by ${r.artist}` : r.title}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="row" style={{ marginBottom: 6 }}>
            <h3 style={{ margin: 0 }}>Connect to Spotify</h3>
            <span className="badge">Invite only</span>
          </div>
          <div className="notice" style={{ fontSize: 12.5, marginBottom: 12 }}>
            <strong>Lumos asks Spotify for:</strong>
            <ul style={{ margin: "6px 0 0 18px", padding: 0, lineHeight: 1.55 }}>
              <li>The song you&rsquo;re playing and its progress</li>
              <li>Your recently played songs</li>
            </ul>
            <div style={{ marginTop: 6, color: "var(--dim)" }}>
              Both start switched off. Your Spotify token is stored encrypted, and disconnecting deletes it at once.
            </div>
          </div>

          {spError && (
            <div className="notice warn" style={{ marginBottom: 10 }}>
              {spError.includes("403")
                ? "Spotify blocked this request (Development Mode requires your Spotify email on the app's User Management list, plus an active Premium app owner). Desktop lyrics work directly without Spotify login."
                : spError}
            </div>
          )}

          {!sp?.accessGranted ? (
            <form onSubmit={unlockSpotify} style={{ marginBottom: 12 }}>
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
              <button type="submit" className="btn btn-primary" disabled={gateBusy}>
                {gateBusy ? "Checking" : "Continue"}
              </button>
            </form>
          ) : !sp.connected ? (
            <div style={{ marginBottom: 12 }}>
              <div className="row" style={{ marginBottom: 10 }}>
                <span className="badge ok">{sp.accessEmail ? `Invited as ${sp.accessEmail}` : "Invited"}</span>
                <span className="spacer" />
                <button className="btn btn-sm" onClick={() => void lockSession()}>
                  Sign out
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
                  Connect to Spotify
                </a>
                {!sp.configured && <span className="badge warn">Not set up on this server</span>}
              </div>
            </div>
          ) : (
            <div style={{ marginBottom: 12 }}>
              <div className="row" style={{ marginBottom: 8 }}>
                <span className="badge ok">Connected</span>
                <span className="spacer" />
                <button className="btn btn-sm btn-danger" onClick={() => void unlinkSpotify()}>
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
                <div
                  className="notice"
                  style={{
                    marginTop: 10,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  {spTrack.art && (
                    <img
                      src={spTrack.art}
                      alt=""
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 8,
                        objectFit: "cover",
                        boxShadow: "0 6px 20px color-mix(in srgb, var(--accent-1) 42%, transparent)",
                      }}
                    />
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--dim)" }}>
                      {spTrack.last ? "Last played" : spTrack.playing ? "Playing now" : "Paused"}
                    </div>
                    <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {spTrack.title}
                    </div>
                    <div style={{ fontSize: 12.5, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {spTrack.artist}
                    </div>
                  </div>
                </div>
              )}

              {(sp.recentlyPlayedEnabled || sp.libraryEnabled) && (
                <div style={{ marginTop: 12 }}>
                  <div className="row" style={{ marginBottom: 8 }}>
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
                  <div style={{ maxHeight: 160, overflowY: "auto", fontSize: 12.5, color: "var(--muted)" }}>
                    {libTab === "recent" &&
                      spRecent.map((x) => (
                        <div key={`${x.id}-${x.playedAt}`} style={{ padding: "3px 0" }}>
                          {x.title} by {x.artist}
                        </div>
                      ))}
                    {libTab === "liked" &&
                      spLiked.map((x) => (
                        <div key={x.id} style={{ padding: "3px 0" }}>
                          {x.title} by {x.artist}
                        </div>
                      ))}
                    {libTab === "albums" &&
                      spAlbums.map((a) => (
                        <div key={a.id} style={{ padding: "3px 0" }}>
                          {a.name} by {a.artist} ({a.totalTracks} songs)
                        </div>
                      ))}
                    {libTab === "playlists" &&
                      spPlaylists.map((p) => (
                        <div key={p.id} style={{ padding: "3px 0" }}>
                          {p.name} ({p.totalTracks} songs)
                        </div>
                      ))}
                  </div>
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
              placeholder="Artist - Song"
              aria-label="Find lyrics by artist and song"
            />
            <button className="btn btn-sm" onClick={() => void handleManualLookup()}>
              Find lyrics
            </button>
          </div>
        </div>
      </div>

      <div className="lyric-stage">
        <div className="mono" style={{ color: "var(--dim)" }}>
          {title}
          {artist ? ` by ${artist}` : ""}. {statusNote}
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
            Use less graphics power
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
