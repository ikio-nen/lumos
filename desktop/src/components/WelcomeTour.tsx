// Upgraded onboarding overlay with grain-gradient backdrop, progress dashes,
// 2x2 glowing rectangular border "How the light moves" preview cards, and Continue/Back glass pills.
import { useEffect } from "react";
import { OS_TEXT } from "../lib/platform";
import type { GlowMode } from "../types";

export type TourSection = "lyrics" | "glow" | "fullscreen" | "song" | "settings";

const LIGHT_MOVE_CARDS: { id: GlowMode; label: string; hint: string; anim: string }[] = [
  { id: "backlit", label: "Default", hint: "Spins up, then settles smoothly", anim: "default" },
  { id: "pulse", label: "Music Sync", hint: "Turns and blooms with each beat", anim: "beat" },
  { id: "aurora", label: "Idle", hint: "Drifts slowly around the rim", anim: "idle" },
  { id: "cinema", label: "None", hint: "Steady soft wash, no spin", anim: "none" },
];

const STEPS: {
  eyebrow: string;
  title: string;
  body: string;
  tip: string;
  section?: TourSection;
  cta?: string;
}[] = [
  {
    eyebrow: "Welcome",
    title: "Meet Lumos",
    body: "Play music in Spotify, Chrome, Edge, or VLC. Lumos catches the song automatically and wraps your screen edges in live colour.",
    tip: "Zero audio is ever recorded or uploaded — everything runs locally in memory.",
    section: "lyrics",
  },
  {
    eyebrow: "Lyrics",
    title: "Pick a lyric style",
    body: "Choose from Sing, Thread, Poster, Neon, Vinyl, Film, Convo, or Stars. Pin your favourites and swap fonts anytime from the Style pill.",
    tip: "Press S anytime in the player to open the visual lyric style bar.",
    section: "lyrics",
  },
  {
    eyebrow: "Lighting",
    title: "Choose how the light moves",
    body: "Pick how your screen edges breathe with the music. You can fine-tune thickness, brightness, and album color overrides inside Settings.",
    tip: "Default gives the calm signature backlit wash that follows your cover automatically.",
    section: "glow",
  },
  {
    eyebrow: "Stage",
    title: "Go full screen anytime",
    body: `Press ${OS_TEXT.fullScreenKey} to fill your monitor with synced lyrics, cached cover styles, and ambient effects — or try Lock player for a minimal clock.`,
    tip: "Drag the Compare handle between any two cover styles on the same song.",
    section: "fullscreen",
  },
  {
    eyebrow: "Ready",
    title: "You're ready to play",
    body: "Three global shortcuts work from anywhere on your computer:",
    tip: "Replay this quick guide anytime from Settings.",
    cta: "Start listening",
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
      <div className="tour-grain" aria-hidden="true" />
      <div className={`tour-card${step === 2 ? " is-wide" : ""}`}>
        <div className="tour-top">
          <div className="tour-dashes" aria-label={`Step ${step + 1} of ${STEPS.length}`}>
            {STEPS.map((_, i) => (
              <span
                key={i}
                className={`tour-dash${i === step ? " is-now" : i < step ? " is-done" : ""}`}
                aria-hidden="true"
              />
            ))}
          </div>
          <button type="button" className="tour-pill-skip" onClick={onFinish}>
            Skip
          </button>
        </div>

        <div className="tour-layout">
          <div className="tour-copy">
            <span className="tour-eyebrow">{cur.eyebrow}</span>
            <h2 id="tour-title">{cur.title}</h2>
            <p className="tour-body">{cur.body}</p>

            {isLast && (
              <div className="tour-keys">
                <div>
                  <kbd>Ctrl+Shift+B</kbd>
                  <span>Show or hide overlay</span>
                </div>
                <div>
                  <kbd>Ctrl+Shift+L</kbd>
                  <span>Click-through on/off</span>
                </div>
                <div>
                  <kbd>Ctrl+Shift+Q</kbd>
                  <span>Quit Lumos</span>
                </div>
              </div>
            )}

            <div className="tour-tip">{cur.tip}</div>
          </div>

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
                      <em className="tour-move-label">{card.label}</em>
                    </span>
                    <strong>{card.label}</strong>
                    <small>{card.hint}</small>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="tour-actions">
          {!isFirst ? (
            <button
              type="button"
              className="tour-pill-btn is-back"
              onClick={() => onStep(step - 1, STEPS[step - 1].section)}
            >
              Back
            </button>
          ) : (
            <span />
          )}
          <div className="tour-right">
            {isLast && (
              <button
                type="button"
                className="tour-pill-btn is-back"
                onClick={() => {
                  onShowOverlay();
                  onFinish();
                }}
              >
                Show overlay
              </button>
            )}
            <button
              type="button"
              className="tour-pill-btn is-continue"
              onClick={() => (isLast ? onFinish() : onStep(step + 1, STEPS[step + 1].section))}
            >
              {cur.cta ?? "Continue"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
