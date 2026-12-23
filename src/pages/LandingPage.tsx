import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { navigate } from "../App";

type MoodId = "velvet" | "afterglow" | "glacier" | "emerald" | "silver";
type FontPack = "calm" | "poster" | "mono" | "serif" | "round";
type LyricStyle = "sing" | "poster" | "thread";

type Mood = {
  id: MoodId;
  label: string;
  colors: [string, string, string];
  track: string;
  artist: string;
  bpm: number;
  preview: string;
};

type LoopStep = {
  moodId: MoodId;
  fontPack: FontPack;
  lyricStyle: LyricStyle;
};

const FONT_PACKS: { id: FontPack; label: string }[] = [
  { id: "calm", label: "calm" },
  { id: "poster", label: "poster" },
  { id: "mono", label: "mono" },
  { id: "serif", label: "serif" },
  { id: "round", label: "round" },
];

const LYRIC_STYLES: { id: LyricStyle; label: string }[] = [
  { id: "sing", label: "sing" },
  { id: "poster", label: "poster" },
  { id: "thread", label: "thread" },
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

// Choreographed hero loop (~6s each): Sing calm velvet -> Poster poster glacier -> Thread mono emerald -> Sing serif afterglow
const LOOP_SEQUENCE: LoopStep[] = [
  { moodId: "velvet", fontPack: "calm", lyricStyle: "sing" },
  { moodId: "glacier", fontPack: "poster", lyricStyle: "poster" },
  { moodId: "emerald", fontPack: "mono", lyricStyle: "thread" },
  { moodId: "afterglow", fontPack: "serif", lyricStyle: "sing" },
];

const DEMO_LINES: string[] = [
  "turn the room dark and let edges breathe",
  "every bassline paints a frame around the glass",
  "word by word the chorus lands right on time",
  "no video clutter just the song and the glow",
];

const THREAD_HISTORY: string[] = [
  "keep the screen low and calm",
  "every chorus softens the edge",
  "let the quiet rim breathe",
  "word by word right on time",
];

const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: "Does it get in the way of clicking?",
    a: "No. The overlay is click-through by default, and you can toggle it anytime from the tray or hotkey Ctrl+Shift+L.",
  },
  {
    q: "How does it react to the beat?",
    a: "Brightness breathes softly with playback energy while keeping rim thickness fixed and the centre of your screen clear.",
  },
  {
    q: "Does it record or upload my audio?",
    a: "Never. Levels are measured in memory only to drive brightness. No audio is recorded, saved, or sent anywhere.",
  },
  {
    q: "How do I close it or change fonts?",
    a: "Lumos Controls opens in your taskbar with a Quit button and live font pack picker. You can also press Ctrl+Shift+Q or use the tray icon anytime.",
  },
];

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function LandingPage({
  onPalette,
  onPlayingChange,
}: {
  onPalette: (colors: string[]) => void;
  onPlayingChange: (playing: boolean) => void;
}) {
  const reducedMotion = usePrefersReducedMotion();

  const [token, setToken] = useState("");
  const [loopStepIdx, setLoopStepIdx] = useState(0);
  const [moodIdx, setMoodIdx] = useState(0);
  const [fontPack, setFontPack] = useState<FontPack>("calm");
  const [lyricStyle, setLyricStyle] = useState<LyricStyle>("sing");
  const [autoCycle, setAutoCycle] = useState(() => !reducedMotion);
  const [playing, setPlaying] = useState(() => !reducedMotion);
  const [hovered, setHovered] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [demoOnScreen, setDemoOnScreen] = useState(true);
  const [lineIdx, setLineIdx] = useState(0);
  const [wordIdx, setWordIdx] = useState(2);

  // Comparison slider (0..100% glow-off revealed from left)
  const [splitPct, setSplitPct] = useState(50);
  const [dragging, setDragging] = useState(false);
  const compareRef = useRef<HTMLDivElement>(null);

  // FAQ accordion state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const demoRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const mood = MOODS[moodIdx] ?? MOODS[0];
  const curLine = DEMO_LINES[lineIdx];
  const curWords = curLine.split(" ");
  const nextLine = DEMO_LINES[(lineIdx + 1) % DEMO_LINES.length];

  const loopActive = playing && !hovered && tabVisible && demoOnScreen && !reducedMotion;

  // Sync page edge glow colour with current preset
  useEffect(() => {
    onPalette([...mood.colors]);
  }, [mood, onPalette]);

  useEffect(() => {
    onPlayingChange(loopActive);
    return () => onPlayingChange(false);
  }, [loopActive, onPlayingChange]);

  // Respect prefers-reduced-motion live changes
  useEffect(() => {
    if (reducedMotion) {
      setPlaying(false);
      setAutoCycle(false);
    }
  }, [reducedMotion]);

  // Stop demo loop when tab is hidden
  useEffect(() => {
    const onVis = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  // Stop demo loop when hero demo scrolls off-screen
  useEffect(() => {
    const el = demoRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setDemoOnScreen(entry.isIntersecting);
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Scroll reveals: IntersectionObserver, fade + 16px rise, once only
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const nodes = [...root.querySelectorAll<HTMLElement>("[data-reveal]")];
    if (reducedMotion || typeof IntersectionObserver === "undefined") {
      nodes.forEach((n) => n.classList.add("is-visible"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" },
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [reducedMotion]);

  // Word-by-word lighting tick
  useEffect(() => {
    if (!loopActive) return;
    const msPerWord = Math.round((60_000 / mood.bpm) * 0.58);
    const id = window.setInterval(() => {
      setWordIdx((w) => {
        if (w + 1 < DEMO_LINES[lineIdx].split(" ").length) return w + 1;
        setLineIdx((l) => (l + 1) % DEMO_LINES.length);
        return 0;
      });
    }, msPerWord);
    return () => window.clearInterval(id);
  }, [loopActive, lineIdx, mood.bpm]);

  // Auto-cycle hero demo every ~6s (preset + font pack + lyric style)
  useEffect(() => {
    if (!loopActive || !autoCycle) return;
    const id = window.setInterval(() => {
      setLoopStepIdx((prev) => {
        const nextIdx = (prev + 1) % LOOP_SEQUENCE.length;
        const step = LOOP_SEQUENCE[nextIdx];
        const mIdx = MOODS.findIndex((m) => m.id === step.moodId);
        if (mIdx >= 0) setMoodIdx(mIdx);
        setFontPack(step.fontPack);
        setLyricStyle(step.lyricStyle);
        setWordIdx(1);
        return nextIdx;
      });
    }, 6000);
    return () => window.clearInterval(id);
  }, [loopActive, autoCycle]);

  function selectMoodManual(idx: number) {
    setAutoCycle(false);
    setMoodIdx(idx);
  }

  function selectFontManual(fp: FontPack) {
    setAutoCycle(false);
    setFontPack(fp);
  }

  function selectStyleManual(st: LyricStyle) {
    setAutoCycle(false);
    setLyricStyle(st);
  }

  function resumeAutoLoop() {
    if (reducedMotion) return;
    const nextStep = LOOP_SEQUENCE[loopStepIdx % LOOP_SEQUENCE.length];
    const mIdx = MOODS.findIndex((m) => m.id === nextStep.moodId);
    if (mIdx >= 0) setMoodIdx(mIdx);
    setFontPack(nextStep.fontPack);
    setLyricStyle(nextStep.lyricStyle);
    setAutoCycle(true);
    setPlaying(true);
  }

  function updateSplitFromClientX(clientX: number) {
    const el = compareRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100;
    setSplitPct(Math.max(4, Math.min(96, pct)));
  }

  function onComparePointerDown(e: PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    updateSplitFromClientX(e.clientX);
  }

  function onComparePointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!dragging && !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    updateSplitFromClientX(e.clientX);
  }

  function onComparePointerUp(e: PointerEvent<HTMLDivElement>) {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  }

  function onCompareKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSplitPct((s) => Math.max(4, s - 4));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSplitPct((s) => Math.min(96, s + 4));
    }
  }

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

  // Poster rows (2 words per row)
  const posterRows: { words: string[]; start: number }[] = [];
  const posterWords = curWords.slice(0, 4);
  for (let i = 0; i < posterWords.length; i += 2) {
    posterRows.push({ words: posterWords.slice(i, i + 2), start: i });
  }

  const stateKey = `${mood.id}-${fontPack}-${lyricStyle}`;

  return (
    <div ref={rootRef} className="landing-wrap">
      {/* 1. HERO: wide split, bigger headline, live looping DOM/CSS demo */}
      <section className="hero-split">
        <div className="hero-copy">
          <div className="section-kicker hero-kicker">windows overlay · offline by default</div>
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
                  onClick={() => selectMoodManual(i)}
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
            <div className="mood-strip" role="group" aria-label="Lyric font packs and styles">
              {FONT_PACKS.map((fp) => (
                <button
                  key={fp.id}
                  type="button"
                  className={`mood-chip font-chip${fontPack === fp.id ? " active" : ""}`}
                  onClick={() => selectFontManual(fp.id)}
                  aria-pressed={fontPack === fp.id}
                >
                  {fp.label}
                </button>
              ))}
              <span className="chip-divider" aria-hidden="true" />
              {LYRIC_STYLES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  className={`mood-chip font-chip${lyricStyle === st.id ? " active" : ""}`}
                  onClick={() => selectStyleManual(st.id)}
                  aria-pressed={lyricStyle === st.id}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live auto-playing DOM/CSS demo (no video) */}
        <div
          ref={demoRef}
          className={`live-demo${loopActive ? " is-playing" : ""}`}
          style={demoStyle}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          data-demo-state={stateKey}
        >
          <div className="ld-wash ld-t" aria-hidden="true" />
          <div className="ld-wash ld-b" aria-hidden="true" />
          <div className="ld-wash ld-l" aria-hidden="true" />
          <div className="ld-wash ld-r" aria-hidden="true" />
          <div className="ld-rim" aria-hidden="true" />

          <div className="ld-top-badges">
            <span className="ld-state-pill">
              {lyricStyle} · {fontPack} · {mood.label}
            </span>
            <span className={`ld-state-pill${autoCycle && loopActive ? " is-live" : ""}`}>
              {autoCycle ? (hovered ? "paused (hover)" : loopActive ? "auto loop" : "paused") : "manual"}
            </span>
          </div>

          <div className="ld-win" aria-hidden="true">
            <div className="ld-win-line short" />
            <div className="ld-win-line" />
            <div className="ld-win-line med" />
          </div>

          <div
            key={stateKey}
            className={`ld-lyrics ld-style-${lyricStyle} fp-${fontPack}`}
          >
            {lyricStyle === "sing" && (
              <>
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
              </>
            )}

            {lyricStyle === "poster" && (
              <div className="ld-poster">
                {posterRows.map((row, rIdx) => (
                  <div key={rIdx} className="ld-poster-row">
                    {row.words.map((w, off) => {
                      const j = row.start + off;
                      const active = wordIdx % Math.max(1, posterWords.length);
                      const cls = j < active ? "ld-pword sung" : j === active ? "ld-pword now" : "ld-pword";
                      return (
                        <span key={j} data-text={w} className={cls}>
                          {w}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            {lyricStyle === "thread" && (
              <div className="ld-thread">
                {THREAD_HISTORY.slice(-3).map((ln, k, arr) => {
                  const age = arr.length - k;
                  return (
                    <div key={ln} className="ld-tline" data-age={age}>
                      {ln}
                    </div>
                  );
                })}
                <div className="ld-tline now" data-age={0}>
                  {curWords.slice(0, Math.max(1, Math.min(curWords.length, wordIdx + 1))).map((w, j, arr) => (
                    <span
                      key={j}
                      data-text={w}
                      className={`ld-word${j === arr.length - 1 ? " now" : " sung"}`}
                    >
                      {w}
                    </span>
                  ))}
                </div>
              </div>
            )}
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
            {!autoCycle && !reducedMotion && (
              <button type="button" className="btn btn-sm" onClick={resumeAutoLoop}>
                auto
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPlaying((p) => !p)}
              disabled={reducedMotion}
            >
              {playing ? "pause" : "play"}
            </button>
          </div>
        </div>
      </section>

      {/* 2. DRAG COMPARISON: glow off vs glow on over a pure white document capture */}
      <section className="section-block" data-reveal="true">
        <div className="section-head">
          <div className="section-kicker">01 · before / after</div>
          <h2>bright colour on the rim, pure white in the middle.</h2>
          <p>Drag across the document to compare glow off versus glow on in the active preset.</p>
        </div>

        <div
          ref={compareRef}
          className={`compare-stage${dragging ? " is-dragging" : ""}`}
          style={
            {
              "--split": `${splitPct}%`,
              "--cmp-a": mood.colors[0],
              "--cmp-b": mood.colors[1],
              "--cmp-rim": mood.colors[2],
            } as CSSProperties
          }
          onPointerDown={onComparePointerDown}
          onPointerMove={onComparePointerMove}
          onPointerUp={onComparePointerUp}
          onPointerCancel={onComparePointerUp}
        >
          {/* Base layer: Glow ON */}
          <div className="compare-layer compare-on">
            <WhiteDocScene />
            <div className="cmp-glow-wash cmp-t" aria-hidden="true" />
            <div className="cmp-glow-wash cmp-b" aria-hidden="true" />
            <div className="cmp-glow-wash cmp-l" aria-hidden="true" />
            <div className="cmp-glow-wash cmp-r" aria-hidden="true" />
            <div className="cmp-glow-rim" aria-hidden="true" />
          </div>

          {/* Clipped left layer: Glow OFF */}
          <div
            className="compare-layer compare-off"
            style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
            aria-hidden="true"
          >
            <WhiteDocScene />
          </div>

          <span className="cmp-label cmp-label-left">glow off</span>
          <span className="cmp-label cmp-label-right">glow on · {mood.label}</span>

          <div
            className="cmp-handle"
            style={{ left: `${splitPct}%` }}
            role="slider"
            tabIndex={0}
            aria-label="Compare glow off and glow on"
            aria-valuemin={4}
            aria-valuemax={96}
            aria-valuenow={Math.round(splitPct)}
            onKeyDown={onCompareKeyDown}
          >
            <span className="cmp-knob" aria-hidden="true">
              <span className="cmp-chev">‹</span>
              <span className="cmp-chev">›</span>
            </span>
          </div>
        </div>
      </section>

      {/* 3. FULL-BLEED PRESET CAPTURE edge to edge */}
      <section className="fullbleed-preset" data-reveal="true">
        <img
          key={mood.id}
          src={mood.preview}
          alt={`${mood.label} full-bleed desktop overlay capture`}
          className="fb-img"
        />
        <div className="fb-vignette" aria-hidden="true" />
        <div
          className="fb-rim"
          style={{
            boxShadow: `inset 0 0 2px ${mood.colors[2]}, inset 0 0 22px color-mix(in srgb, ${mood.colors[0]} 65%, transparent)`,
          }}
          aria-hidden="true"
        />
        <div className="fb-overlay">
          <div className="fb-left">
            <div className="section-kicker">02 · real desktop capture</div>
            <h2>five calm moods, or pulled from the cover.</h2>
          </div>
          <div className="fb-right" role="group" aria-label="Switch full-bleed preset">
            {MOODS.map((m, i) => (
              <button
                key={m.id}
                type="button"
                className={`mood-chip${i === moodIdx ? " active" : ""}`}
                onClick={() => selectMoodManual(i)}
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
        </div>
      </section>

      {/* 4. Three lyric styles with staggered scroll reveal */}
      <section className="section-block">
        <div className="section-head" data-reveal="true">
          <div className="section-kicker">03 · lyrics</div>
          <h2>three ways to read the song.</h2>
          <p>No floating clutter. Pick the layout and font pack that fit the room.</p>
        </div>
        <div className="grid-3">
          <div className="card style-tile" data-reveal="true" style={{ "--reveal-delay": "0ms" } as CSSProperties}>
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
          <div className="card style-tile" data-reveal="true" style={{ "--reveal-delay": "70ms" } as CSSProperties}>
            <div className="tile-stage thread-preview fp-mono">
              <span className="tp-line fade-3">every chorus hits the wall</span>
              <span className="tp-line fade-2">keep the screen low and soft</span>
              <span className="tp-line fade-1">turn the room dark</span>
            </div>
            <h3>Thread</h3>
            <p>Left-aligned JetBrains Mono text above your taskbar with soft history fade.</p>
          </div>
          <div className="card style-tile" data-reveal="true" style={{ "--reveal-delay": "140ms" } as CSSProperties}>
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

      {/* 5. Preset thumbnails strip */}
      <section className="section-block" data-reveal="true">
        <div className="preset-gallery">
          {MOODS.map((m, i) => (
            <button
              key={m.id}
              type="button"
              className={`preset-tile${i === moodIdx ? " active" : ""}`}
              style={{ "--reveal-delay": `${i * 55}ms` } as CSSProperties}
              onClick={() => selectMoodManual(i)}
            >
              <img src={m.preview} alt={`${m.label} glow preview`} loading="lazy" />
              <span className="preset-tile-label">{m.label}</span>
            </button>
          ))}
        </div>
      </section>

      {/* 6. How it works + Privacy */}
      <section className="grid-2">
        <div className="card" data-reveal="true" style={{ "--reveal-delay": "0ms" } as CSSProperties}>
          <div className="section-kicker">how it works</div>
          <h3>runs quietly alongside your player.</h3>
          <ol className="step-list">
            <li>Play music in Spotify, your browser, or a local player.</li>
            <li>Lumos follows Windows media controls in the background.</li>
            <li>A thin rim of light and synced lyrics appear. Clicks pass straight through.</li>
          </ol>
        </div>
        <div className="card" data-reveal="true" style={{ "--reveal-delay": "80ms" } as CSSProperties}>
          <div className="section-kicker">private by default</div>
          <h3>zero uploads, zero telemetry.</h3>
          <p>
            Audio levels are measured in memory only to breathe with the beat. Nothing is recorded,
            saved, or uploaded. No account is required, and local audio files never leave your disk.
          </p>
          <p style={{ marginTop: 10 }}>
            Idle glow is off by default so your screen stays calm whenever music stops.
          </p>
        </div>
      </section>

      {/* 7. Token gate placed BELOW the value sections */}
      <section className="gate-section" data-reveal="true">
        <div>
          <div className="section-kicker">windows 10 / 11 · x64</div>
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

      {/* 8. FAQ Accordion (smooth height) */}
      <section className="section-block" data-reveal="true">
        <div className="section-head">
          <div className="section-kicker">04 · faq</div>
          <h2>questions</h2>
        </div>
        <div className="faq-list">
          {FAQ_ITEMS.map((item, i) => {
            const isOpen = openFaq === i;
            return (
              <div key={item.q} className={`card faq-item${isOpen ? " is-open" : ""}`}>
                <button
                  type="button"
                  className="faq-trigger"
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${i}`}
                  onClick={() => setOpenFaq(isOpen ? null : i)}
                >
                  <span>{item.q}</span>
                  <span className="faq-plus" aria-hidden="true">+</span>
                </button>
                <div id={`faq-panel-${i}`} className="faq-panel" role="region">
                  <div className="faq-inner">
                    <p>{item.a}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function WhiteDocScene() {
  return (
    <div className="wdoc-bg" aria-hidden="true">
      <div className="wdoc-chrome">
        <span className="wdoc-dot" />
        <span className="wdoc-dot" />
        <span className="wdoc-dot" />
        <span className="wdoc-tab">notes.md</span>
      </div>
      <div className="wdoc-sheet">
        <div className="wdoc-eyebrow">DOCUMENT CENTRE · #FFFFFF</div>
        <div className="wdoc-h">Clean paper stays completely white.</div>
        <p className="wdoc-p">
          Only the outer edge catches a calm 2px rim and soft wash that fades out well before the
          reading column. Your spreadsheets, code, and docs stay untouched and glare free.
        </p>
        <div className="wdoc-rows">
          <div className="wdoc-row">
            <span className="wdoc-cell short" />
            <span className="wdoc-cell med" />
          </div>
          <div className="wdoc-row">
            <span className="wdoc-cell long" />
            <span className="wdoc-cell short" />
          </div>
          <div className="wdoc-row">
            <span className="wdoc-cell med" />
            <span className="wdoc-cell long" />
          </div>
        </div>
      </div>
    </div>
  );
}
