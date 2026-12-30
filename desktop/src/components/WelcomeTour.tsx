// Friendly 5-step interactive first-launch guide / demo so new users know what to click right away.
import { useEffect } from "react";
import { OS_TEXT } from "../lib/platform";
import type { GlowMode } from "../types";
import { Button } from "./ui";

export type TourSection = "lyrics" | "glow" | "fullscreen" | "song" | "settings";

const LIGHT_MOVE_CARDS: { id: GlowMode; label: string; hint: string; anim: string }[] = [
  { id: "backlit", label: "Default", hint: "Spins up, then settles smoothly", anim: "default" },
  { id: "pulse", label: "Music Sync", hint: "Turns and blooms with each beat", anim: "beat" },
  { id: "aurora", label: "Idle", hint: "Drifts slowly around the rim", anim: "idle" },
  { id: "cinema", label: "None", hint: "Steady soft wash, no spin", anim: "none" },
];

const STEPS: {
  title: string;
  body: string;
  tip: string;
  section?: TourSection;
  cta?: string;
}[] = [
  {
    title: "Welcome to Lumos",
    body: "Play music in Spotify, Chrome, Edge, or VLC. Lumos catches the song automatically and wraps your screen edges in live colour.",
    tip: "Zero audio is ever recorded or uploaded — everything runs locally in memory.",
    section: "lyrics",
  },
  {
    title: "1. Pick a lyric style",
    body: "Click any style tile above — like Sing, Thread, Poster, Convo, or Stars. You can preview the live motion right in the top bar.",
    tip: "Use the Pin button to keep your favourite style at the top.",
    section: "lyrics",
  },
  {
    title: "2. Choose your lighting",
    body: "Backlit gives you the signature smooth 3-layer spinning ring that breathes with the beat. Try Aurora, Pulse, or Edges for extra movement.",
    tip: "Leave Colour on Album cover so the light shifts with every track automatically.",
    section: "glow",
  },
  {
    title: "3. Go full screen anytime",
    body: `Press ${OS_TEXT.fullScreenKey} (or the Full screen button bottom-right) to hide everything else and fill your monitor with lyrics, artwork, and ambient effects.`,
    tip: "Try Rain, Fireflies, Starfield, or Vinyl — press X in full screen to cycle them.",
    section: "fullscreen",
  },
  {
    title: "You're ready to play",
    body: "Three quick shortcuts to remember whenever you want control:",
    tip: "You can replay this quick guide anytime from the sidebar.",
    cta: "Start using Lumos",
  },
];

export function WelcomeTour({
  step,
  onStep,
  onFinish,
  onShowOverlay,
  glowMode = "backlit",
  onPickGlowMode,
}: {
  step: number;
  onStep: (next: number, section?: TourSection) => void;
  onFinish: () => void;
  onShowOverlay: () => void;
  glowMode?: GlowMode;
  onPickGlowMode?: (mode: GlowMode) => void;
}) {
  const cur = STEPS[Math.max(0, Math.min(STEPS.length - 1, step))];
  const isFirst = step === 0;
  const isLast = step === STEPS.length - 1;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onFinish();
      else if (e.key === "ArrowRight" && !isLast) onStep(step + 1, STEPS[step + 1].section);
      else if (e.key === "ArrowLeft" && !isFirst) onStep(step - 1, STEPS[step - 1].section);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [step, isFirst, isLast, onStep, onFinish]);

  return (
    <div className="tour-backdrop" role="dialog" aria-modal="true" aria-labelledby="tour-title">
      <div className="tour-card">
        <div className="tour-top">
          <div className="tour-dots" aria-hidden="true">
            {STEPS.map((_, i) => (
              <span key={i} className={`tour-dot${i === step ? " is-now" : i < step ? " is-done" : ""}`} />
            ))}
          </div>
          <button type="button" className="tour-skip" onClick={onFinish}>
            Skip
          </button>
        </div>

        <h2 id="tour-title">{cur.title}</h2>
        <p className="tour-body">{cur.body}</p>

        {step === 2 && (
          <div className="tour-moves-grid" role="radiogroup" aria-label="How the light moves">
            {LIGHT_MOVE_CARDS.map((card) => {
              const selected = glowMode === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`tour-move-card is-${card.anim}${selected ? " is-selected" : ""}`}
                  onClick={() => onPickGlowMode?.(card.id)}
                >
                  <span className="tour-move-preview" aria-hidden="true">
                    <i className="tour-move-ring" />
                  </span>
                  <strong>{card.label}</strong>
                  <small>{card.hint}</small>
                </button>
              );
            })}
          </div>
        )}

        {isLast && (
          <div className="tour-keys">
            <div><kbd>{OS_TEXT.fullScreenKey}</kbd><span>Full-screen stage</span></div>
            <div><kbd>Ctrl+Shift+L</kbd><span>Click-through on/off</span></div>
            <div><kbd>Ctrl+Shift+Q</kbd><span>Quit Lumos</span></div>
          </div>
        )}

        <div className="tour-tip">{cur.tip}</div>

        <div className="tour-actions">
          {!isFirst ? (
            <Button kind="quiet" onClick={() => onStep(step - 1, STEPS[step - 1].section)}>
              Back
            </Button>
          ) : (
            <span />
          )}
          <div className="tour-right">
            {isLast && (
              <Button
                onClick={() => {
                  onShowOverlay();
                  onFinish();
                }}
              >
                Turn on overlay
              </Button>
            )}
            <Button
              kind="primary"
              onClick={() => (isLast ? onFinish() : onStep(step + 1, STEPS[step + 1].section))}
            >
              {cur.cta ?? "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
