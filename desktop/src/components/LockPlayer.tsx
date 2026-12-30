// Dedicated Lock Player view: fullscreen album art, huge clock, circular glass controls, vertical pill slider.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { useGlassSurface } from "../lib/liquidGlass";
import type { Playback } from "./Player";
import { Icon } from "./ui";

function formatClock(now: Date) {
  const h = String(now.getHours()).padStart(2, "0");
  const m = String(now.getMinutes()).padStart(2, "0");
  return `${h}:${m}`;
}

function formatDate(now: Date) {
  return now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
}

export function LockPlayer({
  player,
  brightness,
  onBrightnessChange,
  onUnlock,
  glassDisabled = false,
}: {
  player: Playback;
  brightness: number;
  onBrightnessChange: (next: number) => void;
  onUnlock: () => void;
  glassDisabled?: boolean;
}) {
  const [now, setNow] = useState(() => new Date());
  const unlockRef = useRef<HTMLButtonElement>(null);
  const prevRef = useRef<HTMLButtonElement>(null);
  const playRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const sliderRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  useGlassSurface(unlockRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, true);
  useGlassSurface(prevRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, true);
  useGlassSurface(playRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, true);
  useGlassSurface(nextRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, true);
  useGlassSurface(sliderRef, { preset: "clear", cornerRadius: 999, disabled: glassDisabled }, true);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onUnlock();
      } else if (e.key === " " && !(e.target as HTMLElement)?.closest?.("button")) {
        e.preventDefault();
        player.act("toggle");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onUnlock, player]);

  const pct = Math.max(0, Math.min(100, ((brightness - 0.15) / (1 - 0.15)) * 100));

  const setFromPointer = (clientY: number) => {
    const el = sliderRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / Math.max(1, rect.height)));
    onBrightnessChange(Math.round((0.15 + ratio * 0.85) * 100) / 100);
  };

  const onSliderDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setFromPointer(e.clientY);
  };
  const onSliderMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    setFromPointer(e.clientY);
  };
  const onSliderUp = () => {
    dragging.current = false;
  };
  const onSliderKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      onBrightnessChange(Math.min(1, Math.round((brightness + 0.05) * 100) / 100));
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      onBrightnessChange(Math.max(0.15, Math.round((brightness - 0.05) * 100) / 100));
    }
  };

  return (
    <div className="lock-player" role="region" aria-label="Lock player">
      {player.art ? (
        <img
          className="lock-art"
          src={player.art}
          alt=""
          style={{ opacity: Math.max(0.28, brightness) }}
        />
      ) : (
        <div className="lock-art lock-art-fallback" aria-hidden="true" />
      )}
      <div className="lock-scrim" aria-hidden="true" />

      <div className="lock-top">
        <button ref={unlockRef} type="button" className="pf-pill lock-unlock" onClick={onUnlock}>
          <Icon name="unlock" size={15} />
          <span>Unlock</span>
        </button>
      </div>

      <div className="lock-center">
        <p className="lock-date">{formatDate(now)}</p>
        <time className="lock-clock">{formatClock(now)}</time>
        <div className="lock-meta">
          <strong>{player.title || "Nothing playing"}</strong>
          <span>{player.artist || (player.title ? "Unknown artist" : "Press play to begin")}</span>
        </div>

        <div className="lock-controls" role="group" aria-label="Playback controls">
          <button
            ref={prevRef}
            type="button"
            className="lock-circle"
            aria-label="Previous"
            disabled={!player.title}
            onClick={() => player.act("prev")}
          >
            <Icon name="prev" size={20} />
          </button>
          <button
            ref={playRef}
            type="button"
            className="lock-circle is-main"
            aria-label={player.playing ? "Pause" : "Play"}
            disabled={!player.title}
            onClick={() => player.act("toggle")}
          >
            <Icon name={player.playing ? "pause" : "play"} size={24} />
          </button>
          <button
            ref={nextRef}
            type="button"
            className="lock-circle"
            aria-label="Next"
            disabled={!player.title}
            onClick={() => player.act("next")}
          >
            <Icon name="next" size={20} />
          </button>
        </div>
      </div>

      <div className="lock-vslider-wrap">
        <div
          ref={sliderRef}
          className="lock-vslider"
          role="slider"
          tabIndex={0}
          aria-label="Cover brightness"
          aria-orientation="vertical"
          aria-valuemin={15}
          aria-valuemax={100}
          aria-valuenow={Math.round(brightness * 100)}
          style={{ "--lock-fill": `${pct}%` } as CSSProperties}
          onPointerDown={onSliderDown}
          onPointerMove={onSliderMove}
          onPointerUp={onSliderUp}
          onKeyDown={onSliderKey}
        >
          <span className="lock-vslider-fill" aria-hidden="true" />
        </div>
        <span className="lock-vslider-label" aria-hidden="true">
          {Math.round(brightness * 100)}%
        </span>
      </div>
    </div>
  );
}
