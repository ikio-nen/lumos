// Friendly 5-step interactive first-launch guide / demo so new users know what to click right away.
import { useEffect } from "react";
import { OS_TEXT } from "../lib/platform";
import { Button } from "./ui";

export type TourSection = "lyrics" | "glow" | "fullscreen" | "song" | "settings";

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
}: {
  step: number;
  onStep: (next: number, section?: TourSection) => void;
  onFinish: () => void;
  onShowOverlay: () => void;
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
