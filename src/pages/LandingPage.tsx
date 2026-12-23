import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { navigate } from "../App";

type Mood = {
  id: "velvet" | "afterglow" | "glacier" | "emerald" | "silver";
  label: string;
  colors: [string, string, string];
  track: string;
  artist: string;
  bpm: number;
  preview: string;
};

type FontPack = "calm" | "poster" | "mono" | "serif" | "round";
const FONT_PACKS: { id: FontPack; label: string }[] = [
  { id: "calm", label: "calm" },
  { id: "poster", label: "poster" },
  { id: "mono", label: "mono" },
  { id: "serif", label: "serif" },
  { id: "round", label: "round" },
];

// Exact retuned palettes shared with the desktop app (saturation <= 0.62).
const MOODS: Mood[] = [
  {
    id: "velvet",
    label: "velvet",
    colors: ["#b06cd9", "#c95b7a", "#e8d8f5"],
    track: "midnight glass",
    artist: "quiet session",
    bpm: 92,
    preview: "/previews/velvet.png",
  },
  {
    id: "afterglow",
    label: "afterglow",
    colors: ["#f08a5d", "#e3687a", "#fff1e6"],
    track: "sodium lights",
    artist: "quiet session",
    bpm: 102,
    preview: "/previews/afterglow.png",
  },
  {
    id: "glacier",
    label: "glacier",
    colors: ["#569ed6", "#4ab8a8", "#dceefa"],
    track: "static over water",
    artist: "quiet session",
    bpm: 86,
    preview: "/previews/glacier.png",
  },
  {
    id: "emerald",
    label: "emerald",
    colors: ["#49ba96", "#7bbf7f", "#dff5e8"],
    track: "late rain stereo",
    artist: "quiet session",
    bpm: 90,
    preview: "/previews/emerald.png",
  },
  {
    id: "silver",
    label: "silver",
    colors: ["#d8e0ee", "#b2c2db", "#ffffff"],
    track: "quiet room",
    artist: "quiet session",
    bpm: 80,
    preview: "/previews/silver.png",
  },
];

const DEMO_LINES: string[] = [
  "turn the room dark and let edges breathe",
  "every bassline paints a frame around the glass",
  "word by word the chorus lands right on time",
  "no video clutter just the song and the glow",
];

export function LandingPage({
  onPalette,
  onPlayingChange,
}: {
  onPalette: (colors: string[]) => void;
  onPlayingChange: (playing: boolean) => void;
}) {
  const [token, setToken] = useState("");
  const [moodIdx, setMoodIdx] = useState(0);
  const [fontPack, setFontPack] = useState<FontPack>("calm");
  const [playing, setPlaying] = useState(true);
  const [lineIdx, setLineIdx] = useState(0);
  const [wordIdx, setWordIdx] = useState(2);

  const mood = MOODS[moodIdx] ?? MOODS[0];
  const curWords = DEMO_LINES[lineIdx].split(" ");
  const nextLine = DEMO_LINES[(lineIdx + 1) % DEMO_LINES.length];

  useEffect(() => {
    onPalette([...mood.colors]);
  }, [mood, onPalette]);

  useEffect(() => {
    onPlayingChange(playing);
    return () => onPlayingChange(false);
  }, [playing, onPlayingChange]);

  useEffect(() => {
    if (!playing) return;
    const msPerWord = Math.round((60_000 / mood.bpm) * 0.62);
    const id = window.setInterval(() => {
      setWordIdx((w) => {
        if (w + 1 < DEMO_LINES[lineIdx].split(" ").length) return w + 1;
        setLineIdx((l) => (l + 1) % DEMO_LINES.length);
        return 0;
      });
    }, msPerWord);
    return () => window.clearInterval(id);
  }, [playing, lineIdx, mood.bpm]);

  function onGateSubmit(e: FormEvent) {
    e.preventDefault();
    const t = token.trim();
    navigate(t ? `/download?token=${encodeURIComponent(t)}` : "/download");
  }

  const demoStyle = {
    "--demo-a": mood.colors[0],
    "--demo-b": mood.colors[1],
    "--demo-rim": mood.colors[2],
  } as CSSProperties;

  return (
    <div className="landing-wrap">
      {/* Hero with live demo above the fold, no token form, no jargon */}
      <section className="hero-split">
        <div className="hero-copy">
          <h1 className="hero-title">
            your screen{" "}
            <em className="serif-accent" style={{ color: mood.colors[0] }}>
              glows
            </em>{" "}
            with the{" "}
            <em className="serif-accent" style={{ color: mood.colors[2] }}>
              song
            </em>
            .
          </h1>
          <p className="lead">
            A calm rim of colour follows your music, and lyrics light up word by word right on your desktop.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => navigate("/download")}>
              download for windows
            </button>
            <button type="button" className="btn" onClick={() => navigate("/listen")}>
              try web player
            </button>
          </div>
          <div className="chip-rows">
            <div className="mood-strip" role="group" aria-label="Glow presets">
              {MOODS.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  className={`mood-chip${i === moodIdx ? " active" : ""}`}
                  onClick={() => setMoodIdx(i)}
                  aria-pressed={i === moodIdx}
                >
                  <span
                    className="mood-orb"
                    style={{ background: `linear-gradient(135deg, ${m.colors[0]}, ${m.colors[1]})` }}
                  />
                  {m.label}
                </button>
              ))}
            </div>
            <div className="mood-strip" role="group" aria-label="Lyric font packs">
              {FONT_PACKS.map((fp) => (
                <button
                  key={fp.id}
                  type="button"
                  className={`mood-chip font-chip${fontPack === fp.id ? " active" : ""}`}
                  onClick={() => setFontPack(fp.id)}
                  aria-pressed={fontPack === fp.id}
                >
                  {fp.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live overlay preview frame matching Slice 1 rim + soft edge wash and Slice 2 Sing */}
        <div className={`live-demo${playing ? " is-playing" : ""}`} style={demoStyle}>
          <div className="ld-wash ld-t" aria-hidden="true" />
          <div className="ld-wash ld-b" aria-hidden="true" />
          <div className="ld-wash ld-l" aria-hidden="true" />
          <div className="ld-wash ld-r" aria-hidden="true" />
          <div className="ld-rim" aria-hidden="true" />

          <div className="ld-win" aria-hidden="true">
            <div className="ld-win-line short" />
            <div className="ld-win-line" />
            <div className="ld-win-line med" />
          </div>

          <div className={`ld-lyrics fp-${fontPack}`}>
            <p className="ld-sing">
              {curWords.map((w, i) => (
                <span
                  key={`${lineIdx}-${i}`}
                  data-text={w}
                  className={`ld-word${i < wordIdx ? " sung" : i === wordIdx ? " now" : ""}`}
                >
                  {w}
                </span>
              ))}
            </p>
            <p className="ld-next">{nextLine}</p>
          </div>

          <div className="ld-bar">
            <span
              className="ld-art"
              style={{
                background: `radial-gradient(circle at 30% 30%, ${mood.colors[2]}, ${mood.colors[0]} 55%, ${mood.colors[1]})`,
              }}
              aria-hidden="true"
            />
            <span className="ld-meta">
              <strong>{mood.track}</strong> · {mood.label}
            </span>
            <button type="button" className="btn btn-sm" onClick={() => setPlaying((p) => !p)}>
              {playing ? "pause" : "play"}
            </button>
          </div>
        </div>
      </section>

      {/* Real Slice 1 preset captures */}
      <section className="section-block">
        <div className="section-head">
          <div className="section-kicker">01 · presets</div>
          <h2>five calm moods, or straight from the cover.</h2>
          <p>Captured directly from the desktop overlay on 1080p. Centre stays untouched.</p>
        </div>
        <div className="preset-gallery">
          {MOODS.map((m, i) => (
            <button
              key={m.id}
              type="button"
              className={`preset-tile${i === moodIdx ? " active" : ""}`}
              onClick={() => setMoodIdx(i)}
            >
              <img src={m.preview} alt={`${m.label} glow preview`} loading="lazy" />
              <span className="preset-tile-label">{m.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Three lyric styles */}
      <section className="section-block">
        <div className="section-head">
          <div className="section-kicker">02 · lyrics</div>
          <h2>three ways to read the song.</h2>
          <p>No floating clutter. Pick the layout and font pack that fit the room.</p>
        </div>
        <div className="grid-3">
          <div className="card style-tile">
            <div className="tile-stage sing-preview fp-calm">
              <span className="demo-w sung">turn</span>
              <span className="demo-w sung">the</span>
              <span className="demo-w now" style={{ textShadow: `0 0 18px ${mood.colors[0]}` }}>
                room
              </span>
              <span className="demo-w">dark</span>
            </div>
            <h3>Sing</h3>
            <p>One focused line in Manrope with spring word lighting and next-line context.</p>
          </div>
          <div className="card style-tile">
            <div className="tile-stage thread-preview fp-mono">
              <span className="tp-line fade-3">every chorus hits the wall</span>
              <span className="tp-line fade-2">keep the screen low and soft</span>
              <span className="tp-line fade-1">turn the room dark</span>
            </div>
            <h3>Thread</h3>
            <p>Left-aligned JetBrains Mono text above your taskbar with soft history fade.</p>
          </div>
          <div className="card style-tile">
            <div className="tile-stage poster-preview fp-poster">
              <div>
                <span className="demo-w sung">turn</span> <span className="demo-w sung">the</span>
              </div>
              <div>
                <span className="demo-w now" style={{ textShadow: `0 0 20px ${mood.colors[0]}` }}>
                  room
                </span>{" "}
                <span className="demo-w">dark</span>
              </div>
            </div>
            <h3>Poster</h3>
            <p>Stacked uppercase Anton words for late-night fullscreen listening.</p>
          </div>
        </div>
      </section>

      {/* How it works + Privacy */}
      <section className="grid-2">
        <div className="card">
          <h3>how it works</h3>
          <ol className="step-list">
            <li>Play music in Spotify, your browser, or a local player.</li>
            <li>Lumos quietly follows Windows media controls in the background.</li>
            <li>A thin rim of light and synced lyrics appear. Clicks pass straight through.</li>
          </ol>
        </div>
        <div className="card">
          <h3>private by default</h3>
          <p>
            Audio levels are measured in memory only to breathe with the beat. Nothing is recorded,
            saved, or uploaded. No account is required, and local audio files never leave your disk.
          </p>
          <p style={{ marginTop: 10 }}>
            Idle glow is off by default so your screen stays calm whenever music stops.
          </p>
        </div>
      </section>

      {/* Token gate placed BELOW the value sections */}
      <section className="gate-section">
        <div>
          <h2>ready to download?</h2>
          <p>Enter the invite token sent to your email to unlock the about 1.6 MiB Windows installer.</p>
        </div>
        <form className="pill-form gate-form" onSubmit={onGateSubmit}>
          <input
            className="pill-input"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="enter your access token"
            aria-label="Your access token"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="btn btn-primary">
            unlock download
          </button>
        </form>
      </section>

      {/* FAQ */}
      <section className="section-block">
        <div className="section-head">
          <div className="section-kicker">03 · faq</div>
          <h2>questions</h2>
        </div>
        <div className="grid-2">
          <div className="card">
            <h3>Does it get in the way of clicking?</h3>
            <p>No. The overlay is click-through by default, and you can toggle it anytime from the tray or hotkey.</p>
          </div>
          <div className="card">
            <h3>How does it react to the beat?</h3>
            <p>Brightness breathes softly with playback energy while keeping thickness fixed and the centre of your screen clear.</p>
          </div>
        </div>
      </section>
    </div>
  );
}
