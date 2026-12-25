// Interactive 2D X-Y drag pad for fine overlay lyric positioning (-45%..+45%).
import { useRef, useState, type PointerEvent } from "react";
import { Button, Slider } from "./ui";

const LIMIT = 45;

export function OverlayXYPad({
  x,
  y,
  disabled = false,
  onChange,
}: {
  x: number;
  y: number;
  disabled?: boolean;
  onChange: (next: { lyricOffsetX: number; lyricOffsetY: number }) => void;
}) {
  const padRef = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);

  const applyPointer = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el || disabled) return;
    const r = el.getBoundingClientRect();
    const nx = ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
    const ny = ((clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
    const nextX = Math.round(Math.max(-LIMIT, Math.min(LIMIT, nx * LIMIT)));
    const nextY = Math.round(Math.max(-LIMIT, Math.min(LIMIT, ny * LIMIT)));
    onChange({ lyricOffsetX: nextX, lyricOffsetY: nextY });
  };

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    applyPointer(e.clientX, e.clientY);
  };

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging || disabled) return;
    applyPointer(e.clientX, e.clientY);
  };

  const onUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const dotLeft = 50 + (Math.max(-LIMIT, Math.min(LIMIT, x)) / LIMIT) * 44;
  const dotTop = 50 + (Math.max(-LIMIT, Math.min(LIMIT, y)) / LIMIT) * 44;
  const shifted = x !== 0 || y !== 0;

  return (
    <div className={`xy-wrap${disabled ? " is-disabled" : ""}`}>
      <div className="xy-top">
        <div
          ref={padRef}
          className={`xy-pad${dragging ? " is-dragging" : ""}`}
          role="application"
          aria-label="Drag to nudge overlay lyrics on the X and Y axes"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <span className="xy-axis-h" aria-hidden="true" />
          <span className="xy-axis-v" aria-hidden="true" />
          <span
            className="xy-dot"
            style={{ left: `${dotLeft}%`, top: `${dotTop}%` }}
            aria-hidden="true"
          />
          <span className="xy-readout" aria-hidden="true">
            X {x > 0 ? `+${x}` : x}% · Y {y > 0 ? `+${y}` : y}%
          </span>
        </div>
        <Button
          kind="quiet"
          disabled={!shifted || disabled}
          onClick={() => onChange({ lyricOffsetX: 0, lyricOffsetY: 0 })}
        >
          Reset
        </Button>
      </div>
      <div className="xy-sliders">
        <Slider
          label="X offset"
          min={-LIMIT}
          max={LIMIT}
          step={1}
          disabled={disabled}
          value={x}
          text={`${x > 0 ? `+${x}` : x}%`}
          onChange={(lyricOffsetX) => onChange({ lyricOffsetX, lyricOffsetY: y })}
        />
        <Slider
          label="Y offset"
          min={-LIMIT}
          max={LIMIT}
          step={1}
          disabled={disabled}
          value={y}
          text={`${y > 0 ? `+${y}` : y}%`}
          onChange={(lyricOffsetY) => onChange({ lyricOffsetX: x, lyricOffsetY })}
        />
      </div>
    </div>
  );
}
