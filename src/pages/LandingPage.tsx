import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { navigate } from "../App";
import { isDesktop, OS_NAMES, visitorOs, type DesktopOs } from "../lib/platform";

type MoodId = "velvet" | "afterglow" | "glacier" | "emerald" | "silver";
type FontPack =
  | "calm"
  | "poster"
  | "mono"
  | "serif"
  | "round"
  | "bebas"
  | "montserrat"
  | "poppins"
  | "grotesk"
  | "righteous"
  | "caveat"
  | "dela"
  | "marker"
  | "dmsans"
  | "sacramento"
  | "oswald";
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
  { id: "calm", label: "Manrope" },
  { id: "poster", label: "Anton" },
  { id: "mono", label: "JetBrains Mono" },
  { id: "serif", label: "Instrument Serif" },
  { id: "round", label: "Nunito" },
  { id: "bebas", label: "Bebas Neue" },
  { id: "montserrat", label: "Montserrat" },
  { id: "poppins", label: "Poppins" },
  { id: "grotesk", label: "Space Grotesk" },
  { id: "righteous", label: "Righteous" },
  { id: "caveat", label: "Caveat" },
  { id: "dela", label: "Dela Gothic One" },
  { id: "marker", label: "Permanent Marker" },
  { id: "dmsans", label: "DM Sans" },
  { id: "sacramento", label: "Sacramento" },
  { id: "oswald", label: "Oswald" },
];

const LYRIC_STYLES: { id: LyricStyle; label: string }[] = [
  { id: "sing", label: "Sing" },
  { id: "poster", label: "Poster" },
  { id: "thread", label: "Thread" },
];

// Exact retuned palettes shared with the desktop app (saturation <= 0.62).
const MOODS: Mood[] = [
  {
    id: "velvet",
    label: "Velvet",
    colors: ["#b06cd9", "#c95b7a", "#e8d8f5"],
    track: "Midnight glass",
    artist: "quiet session",
    bpm: 92,
    preview: "/previews/velvet.webp",
  },
  {
    id: "afterglow",
    label: "Afterglow",
    colors: ["#f08a5d", "#e3687a", "#fff1e6"],
    track: "Sodium lights",
    artist: "quiet session",
    bpm: 102,
    preview: "/previews/afterglow.webp",
  },
  {
    id: "glacier",
    label: "Glacier",
    colors: ["#569ed6", "#4ab8a8", "#dceefa"],
    track: "Static over water",
    artist: "quiet session",
    bpm: 86,
    preview: "/previews/glacier.webp",
  },
  {
    id: "emerald",
    label: "Emerald",
    colors: ["#49ba96", "#7bbf7f", "#dff5e8"],
    track: "Late rain stereo",
    artist: "quiet session",
    bpm: 90,
    preview: "/previews/emerald.webp",
  },
  {
    id: "silver",
    label: "Silver",
    colors: ["#d8e0ee", "#b2c2db", "#ffffff"],
    track: "Quiet room",
    artist: "quiet session",
    bpm: 80,
    preview: "/previews/silver.webp",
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
    a: "No. Clicks pass through the overlay to the app underneath. You can change that from the tray icon or with Ctrl+Shift+L.",
  },
  {
    q: "How does it react to the beat?",
    a: "The glow gets brighter as the music gets louder. The rim stays the same thickness and the centre of your screen stays clear.",
  },
  {
    q: "Does it record or upload my audio?",
    a: "No. It measures loudness in memory to set the brightness. No audio is recorded, saved, or sent anywhere.",
  },
  {
    q: "Which systems does it run on?",
    a: "Windows 10 and 11, macOS 14.6 or newer on Apple Silicon and Intel, and 64-bit Linux. On Linux it uses X11, or XWayland on Wayland desktops.",
  },
  {
    q: "Why does macOS block it the first time?",
    a: "Lumos isn't notarized by Apple. Open it once, then choose Open Anyway in System Settings → Privacy & Security. The download page has the steps.",
  },
  {
    q: "How do I close it or change fonts?",
    a: "Open the Lumos window. Fonts are under Lyrics, and Quit is at the bottom of Settings. You can also quit with Ctrl+Shift+Q or from the tray icon.",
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

  const os = visitorOs();
  const [loopStepIdx, setLoopStepIdx] = useState(0);
  const [moodIdx, setMoodIdx] = useState(0);
  const [fontPack, setFontPack] = useState<FontPack>("calm");
  const [lyricStyle, setLyricStyle] = useState<LyricStyle>("sing");
  const [autoCycle, setAutoCycle] = useState(() => !reducedMotion);
  const [demoEngaged, setDemoEngaged] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [tabVisible, setTabVisible] = useState(true);
  const [demoOnScreen, setDemoOnScreen] = useState(true);
  const [lineIdx, setLineIdx] = useState(0);
  const [wordIdx, setWordIdx] = useState(2);

  // Comparison slider (0..100% glow-off revealed from left)
  const [splitPct, setSplitPct] = useState(50);
  const [dragging, setDragging] = useState(false);
  const compareRef = useRef<HTMLDivElement>(null);

  // FAQ accordion state (single open)
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  // Platform install guide tab
  const [installOs, setInstallOs] = useState<DesktopOs>(isDesktop(os) ? os : "windows");
  const osTabRefs = useRef<Partial<Record<DesktopOs, HTMLButtonElement | null>>>({});
  const [showAllFonts, setShowAllFonts] = useState(false);

  const FEATURED_FONTS: FontPack[] = ["calm", "poster", "serif", "mono", "round", "grotesk"];
  const visibleFonts = showAllFonts
    ? FONT_PACKS
    : FONT_PACKS.filter((fp) => FEATURED_FONTS.includes(fp.id) || fp.id === fontPack);

  const demoRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const mood = MOODS[moodIdx] ?? MOODS[0];
  const curLine = DEMO_LINES[lineIdx];
  const curWords = curLine.split(" ");
  const nextLine = DEMO_LINES[(lineIdx + 1) % DEMO_LINES.length];

  const loopActive = demoEngaged && playing && !hovered && tabVisible && demoOnScreen && !reducedMotion;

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

  function startDemo() {
    setDemoEngaged(true);
    if (!reducedMotion) {
      setPlaying(true);
      setAutoCycle(true);
    }
    demoRef.current?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "center",
    });
  }

  function onCompareKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 12 : 4;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSplitPct((s) => Math.max(4, s - step));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSplitPct((s) => Math.min(96, s + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSplitPct(4);
    } else if (e.key === "End") {
      e.preventDefault();
      setSplitPct(96);
    }
  }

  const OS_LIST = Object.keys(OS_NAMES) as DesktopOs[];

  function onOsTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, current: DesktopOs) {
    const idx = OS_LIST.indexOf(current);
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % OS_LIST.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + OS_LIST.length) % OS_LIST.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = OS_LIST.length - 1;
    if (nextIdx >= 0) {
      e.preventDefault();
      const target = OS_LIST[nextIdx];
      setInstallOs(target);
      osTabRefs.current[target]?.focus();
    }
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
      {/* 1. HERO: giant wordmark, pill badge, pill buttons, rounded 24px play-overlay demo */}
      <section className="hero-split">
        <div className="hero-copy">
          <span className="hero-badge">
            <span className="hero-badge-dot" aria-hidden="true" />
            v0.3.7 · Windows, macOS &amp; Linux
          </span>
          <h1 className="hero-wordmark">Lumos</h1>
          <p className="hero-tagline">
            Your screen{" "}
            <em className="serif-accent" style={{ color: mood.colors[0] }}>
              glows
            </em>{" "}
            with the{" "}
            <em className="serif-accent" style={{ color: mood.colors[1] }}>
              song
            </em>
          </p>
          <p className="lead">
            A calm rim of colour follows your music, and lyrics light up word by word right on your desktop.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary btn-pill" onClick={() => navigate(isDesktop(os) ? `/download?os=${os}&get` : "/download")}>
              {isDesktop(os) ? `Download for ${OS_NAMES[os]}` : "Download"}
            </button>
            <button type="button" className="btn btn-pill" onClick={() => navigate("/listen")}>
              Try the web player
            </button>
          </div>
          <p className="micro">Free and open source under MIT. Zero audio uploaded.</p>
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
            <div className="mood-strip" role="group" aria-label="Lyric fonts">
              {visibleFonts.map((fp) => (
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
              <button
                type="button"
                className="mood-chip font-chip font-more-chip"
                onClick={() => setShowAllFonts((v) => !v)}
                aria-expanded={showAllFonts}
              >
                {showAllFonts ? "Less" : `+${FONT_PACKS.length - visibleFonts.length} fonts`}
              </button>
            </div>
            <div className="mood-strip" role="group" aria-label="Lyric styles">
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

        {/* Rounded 24px hero media container with centered play pill overlay */}
        <div
          ref={demoRef}
          className={`live-demo${loopActive ? " is-playing" : ""}${demoEngaged ? " is-engaged" : ""}`}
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

          {!demoEngaged && (
            <div className="ld-poster-scrim">
              <button
                type="button"
                className="ld-play-overlay"
                onClick={startDemo}
                aria-label="Play interactive preview"
              >
                <span className="ld-play-icon" aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M8 5.14v13.72c0 .8.87 1.3 1.56.89l11.2-6.86a1.04 1.04 0 0 0 0-1.78L9.56 4.25A1.04 1.04 0 0 0 8 5.14Z" />
                  </svg>
                </span>
                <span>Play preview</span>
              </button>
            </div>
          )}

          <div className="ld-top-badges">
            <span className="ld-state-pill">
              {LYRIC_STYLES.find((st) => st.id === lyricStyle)?.label}, {mood.label}
            </span>
            <span className={`ld-state-pill${autoCycle && loopActive ? " is-live" : ""}`}>
              {!demoEngaged ? "Preview" : loopActive ? "Playing" : "Paused"}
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
            {demoEngaged && (
              <>
                {!autoCycle && !reducedMotion && (
                  <button type="button" className="btn btn-sm btn-pill" onClick={resumeAutoLoop}>
                    Auto
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-pill"
                  onClick={() => setPlaying((p) => !p)}
                  disabled={reducedMotion}
                  aria-pressed={playing}
                >
                  {playing ? "Pause" : "Play"}
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* 2. DRAG COMPARISON: glow off vs glow on over a pure white document capture */}
      <section className="section-block" data-reveal="true">
        <div className="section-head">
          <h2>Colour at the edge, clear in the middle</h2>
          <p>Drag across the document to compare it with the glow off and on.</p>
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

          <span className="cmp-label cmp-label-left">Glow off</span>
          <span className="cmp-label cmp-label-right">Glow on</span>

          <div
            className="cmp-handle"
            style={{ left: `${splitPct}%` }}
            role="slider"
            tabIndex={0}
            aria-label="Compare glow off and glow on"
            aria-orientation="horizontal"
            aria-valuemin={4}
            aria-valuemax={96}
            aria-valuenow={Math.round(splitPct)}
            aria-valuetext={`${Math.round(splitPct)}% glow off`}
            onKeyDown={onCompareKeyDown}
          >
            <span className="cmp-knob" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18l-6-6 6-6" />
                <path d="M15 6l6 6-6 6" />
              </svg>
            </span>
          </div>
        </div>
      </section>

      {/* 3. FULL-BLEED PRESET CAPTURE edge to edge */}
      <section className="fullbleed-preset" data-reveal="true">
        <img
          key={mood.id}
          src={mood.preview}
          alt={`Lyrics on a desktop with the ${mood.label} glow around the screen edge`}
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
            <h2>Five calm moods, or colours from the cover</h2>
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

      {/* 4. Three of the seven lyric styles */}
      <section className="section-block">
        <div className="section-head" data-reveal="true">
          <h2>Fourteen ways to read the song</h2>
          <p>
            Three of them are below. The app also includes Flash, Neon, Vinyl, Scroll, Cutout, Film, Drop, Monolith, Stars, Stack and Convo.{" "}
            <a
              href="/listen"
              className="inline-link"
              onClick={(e) => {
                e.preventDefault();
                navigate("/listen");
              }}
            >
              Try 10 styles in the web player →
            </a>
          </p>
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
            <p>One line at a time, lit word by word, with the next line underneath.</p>
          </div>
          <div className="card style-tile" data-reveal="true" style={{ "--reveal-delay": "75ms" } as CSSProperties}>
            <div className="tile-stage thread-preview fp-mono">
              <span className="tp-line fade-3">every chorus hits the wall</span>
              <span className="tp-line fade-2">keep the screen low and soft</span>
              <span className="tp-line fade-1">turn the room dark</span>
            </div>
            <h3>Thread</h3>
            <p>Past lines stay on screen and fade as the song moves on.</p>
          </div>
          <div className="card style-tile" data-reveal="true" style={{ "--reveal-delay": "150ms" } as CSSProperties}>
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
            <p>Big stacked words, made for full-screen listening.</p>
          </div>
        </div>
      </section>

      {/* The app itself, with a made-up song */}
      <section className="section-block" data-reveal="true">
        <div className="section-head">
          <h2>Everything in one window</h2>
          <p>Change the style, colours and timing, and see the result before it reaches your screen.</p>
        </div>
        <div className="app-shots">
          <img
            src="/app/controls.webp"
            width={1800}
            height={1280}
            loading="lazy"
            alt="Lumos window with a live lyric preview, eight lyric choices, fonts, and a player bar"
          />
          <img
            src="/app/full-screen.webp"
            width={1920}
            height={1200}
            loading="lazy"
            alt="Full-screen lyrics over blurred album artwork, with a coloured glow around the edge"
          />
        </div>
      </section>

      {/* 5. Preset thumbnails strip */}
      <section className="section-block">
        <div className="preset-gallery">
          {MOODS.map((m, i) => (
            <button
              key={m.id}
              type="button"
              className={`preset-tile${i === moodIdx ? " active" : ""}`}
              data-reveal="true"
              style={{ "--reveal-delay": `${i * 75}ms` } as CSSProperties}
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
          <h3>Runs quietly beside your player</h3>
          <ol className="step-list">
            <li>Play music in Spotify, your browser, or a local player.</li>
            <li>Lumos follows your system&rsquo;s media controls in the background.</li>
            <li>A thin rim of light and synced lyrics appear. Clicks pass straight through.</li>
          </ol>
        </div>
        <div className="card" data-reveal="true" style={{ "--reveal-delay": "75ms" } as CSSProperties}>
          <h3>Your audio stays on your computer</h3>
          <p>
            Lumos measures loudness in memory so the glow can follow the music. Nothing is recorded, saved, or
            uploaded. You don&rsquo;t need an account, and local audio files never leave your disk.
          </p>
          <p style={{ marginTop: 10 }}>
            Idle glow is off by default so your screen stays calm whenever music stops.
          </p>
        </div>
      </section>

      {/* Staggered feature highlight cards (middle offset 40px on desktop, stacked on mobile) */}
      <section className="section-block">
        <div className="section-head" data-reveal="true">
          <h2>Built for quiet rooms and loud hooks</h2>
          <p>Monochrome liquid-glass controls keep the focus on the album colours and the words.</p>
        </div>
        <div className="stagger-grid">
          <div className="card stagger-card" data-reveal="true" style={{ "--reveal-delay": "0ms" } as CSSProperties}>
            <span className="stagger-tag">Edge Glow</span>
            <h3>Follows the cover and the beat</h3>
            <p>Dominant colours extract on your machine and crossfade between tracks with subtle beat reactivity and multi-display support.</p>
          </div>
          <div className="card stagger-card is-mid" data-reveal="true" style={{ "--reveal-delay": "75ms" } as CSSProperties}>
            <span className="stagger-tag">Cover Backdrops</span>
            <h3>Six ways to render album art</h3>
            <p>Switch instantly between Glass, Mirror, Microdots, Codestyle text, Headliner poster, and woven Stitch tapestry right inside the player.</p>
          </div>
          <div className="card stagger-card" data-reveal="true" style={{ "--reveal-delay": "150ms" } as CSSProperties}>
            <span className="stagger-tag">Liquid Glass</span>
            <h3>Low CPU, zero clutter</h3>
            <p>WebGL2 optical bevels fall back cleanly to frosted CSS blur, render zero frames while idle, and respect reduced motion and low-GPU mode.</p>
          </div>
        </div>
      </section>

      {/* 7. Repeated Download CTA + Platform Install Tabs above FAQ */}
      <section className="gate-section gate-section-tabs" data-reveal="true">
        <div className="gate-head">
          <div>
            <h2>Download Lumos</h2>
            <p>Windows 10 or 11, macOS 14.6 or newer, or Linux (.deb, .rpm, AppImage, .tar.gz).</p>
          </div>
          <div className="os-tabs" role="tablist" aria-label="Install steps by platform">
            {OS_LIST.map((o) => {
              const selected = installOs === o;
              return (
                <button
                  key={o}
                  ref={(el) => {
                    osTabRefs.current[o] = el;
                  }}
                  id={`os-tab-${o}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="os-panel"
                  tabIndex={selected ? 0 : -1}
                  className={`os-tab${selected ? " is-active" : ""}`}
                  onClick={() => setInstallOs(o)}
                  onKeyDown={(e) => onOsTabKeyDown(e, o)}
                >
                  {OS_NAMES[o]}
                </button>
              );
            })}
          </div>
        </div>
        <div
          id="os-panel"
          className="os-steps"
          role="tabpanel"
          aria-labelledby={`os-tab-${installOs}`}
          tabIndex={0}
        >
          {installOs === "windows" && (
            <p>Run <code>Lumos-Windows-Setup.exe</code>, launch Lumos, and play music in Spotify, Chrome, Edge, or VLC. In-app updates are signed automatically.</p>
          )}
          {installOs === "macos" && (
            <p>Open <code>Lumos-macOS.dmg</code>, drag Lumos to Applications, and allow system audio access in System Settings under Privacy &amp; Security for live beat sync.</p>
          )}
          {installOs === "linux" && (
            <p>Install via <code>.deb</code>, <code>.rpm</code>, <code>.AppImage</code>, or <code>.tar.gz</code> on 64-bit Linux (X11 or XWayland) for real-time audio waveform and overlay glow.</p>
          )}
          <div className="row">
            <button
              type="button"
              className="btn btn-primary btn-pill"
              onClick={() => navigate(`/download?os=${installOs}&get`)}
            >
              Download for {OS_NAMES[installOs]}
            </button>
            <button
              type="button"
              className="btn btn-pill"
              onClick={() => navigate("/listen")}
            >
              Try the web player
            </button>
          </div>
        </div>
      </section>

      {/* 8. FAQ Accordion (single open, rotating icon, smooth height) */}
      <section className="section-block" data-reveal="true">
        <div className="section-head">
          <h2>Questions</h2>
        </div>
        <div className="faq-list">
          {FAQ_ITEMS.map((item, i) => {
            const isOpen = openFaq === i;
            return (
              <div key={item.q} className={`card faq-item${isOpen ? " is-open" : ""}`}>
                <button
                  id={`faq-trigger-${i}`}
                  type="button"
                  className="faq-trigger"
                  aria-expanded={isOpen}
                  aria-controls={`faq-panel-${i}`}
                  onClick={() => setOpenFaq(isOpen ? null : i)}
                >
                  <span>{item.q}</span>
                  <span className="faq-plus" aria-hidden="true">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                      <path d="M12 5v14M5 12h14" />
                    </svg>
                  </span>
                </button>
                <div
                  id={`faq-panel-${i}`}
                  className="faq-panel"
                  role="region"
                  aria-labelledby={`faq-trigger-${i}`}
                  aria-hidden={!isOpen}
                >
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
