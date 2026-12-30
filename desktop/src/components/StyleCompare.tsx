// Same-song draggable comparison split between two cached cover styles.
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useGlassSurface } from "../lib/liquidGlass";
import { ArtCanvasBackdrop, COVER_STYLE_PILLS, type CanvasCoverMode } from "./ArtCanvasBackdrop";
import { Icon } from "./ui";

type ComparableStyle = "glass" | CanvasCoverMode;

function CoverLayer({
  styleId,
  src,
  accentA,
  accentB,
  opacity,
  title,
  artist,
}: {
  styleId: ComparableStyle;
  src: string;
  accentA: string;
  accentB: string;
  opacity: number;
  title: string;
  artist: string;
}) {
  if (styleId === "glass") {
    return (
      <div className="stage-haze-bg is-lush" aria-hidden="true">
        <img src={src} alt="" />
        <div className="stage-haze-scrim" />
      </div>
    );
  }
  return (
    <ArtCanvasBackdrop
      src={src}
      mode={styleId}
      accentA={accentA}
      accentB={accentB}
      opacity={opacity}
      title={title}
      artist={artist}
    />
  );
}

export function StyleCompare({
  src,
  leftStyle,
  rightStyle,
  onLeftChange,
  onRightChange,
  accentA,
  accentB,
  opacity,
  title,
  artist,
  onClose,
  glassDisabled = false,
}: {
  src: string;
  leftStyle: ComparableStyle;
  rightStyle: ComparableStyle;
  onLeftChange: (next: ComparableStyle) => void;
  onRightChange: (next: ComparableStyle) => void;
  accentA: string;
  accentB: string;
  opacity: number;
  title: string;
  artist: string;
  onClose: () => void;
  glassDisabled?: boolean;
}) {
  const [pct, setPct] = useState(50);
  const dragging = useRef(false);
  const handleRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  useGlassSurface(handleRef, { preset: "button", cornerRadius: 999, disabled: glassDisabled }, true);
  useGlassSurface(barRef, { preset: "frosted", cornerRadius: 999, opacity: 0.78, disabled: glassDisabled }, true);

  const updateFromClientX = (clientX: number) => {
    const w = Math.max(1, window.innerWidth);
    setPct(Math.max(8, Math.min(92, (clientX / w) * 100)));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromClientX(e.clientX);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    updateFromClientX(e.clientX);
  };
  const onPointerUp = () => {
    dragging.current = false;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setPct((v) => Math.max(8, v - 5));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setPct((v) => Math.min(92, v + 5));
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div className="scmp-overlay" aria-label="Cover style comparison">
      <div className="scmp-half">
        <CoverLayer
          styleId={rightStyle}
          src={src}
          accentA={accentA}
          accentB={accentB}
          opacity={opacity}
          title={title}
          artist={artist}
        />
      </div>

      <div className="scmp-half" style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}>
        <CoverLayer
          styleId={leftStyle}
          src={src}
          accentA={accentA}
          accentB={accentB}
          opacity={opacity}
          title={title}
          artist={artist}
        />
      </div>

      <div
        className="scmp-divider"
        style={{ left: `${pct}%` }}
        role="slider"
        tabIndex={0}
        aria-label="Compare cover styles"
        aria-valuemin={8}
        aria-valuemax={92}
        aria-valuenow={Math.round(pct)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <div ref={handleRef} className="scmp-handle" aria-hidden="true">
          ‹ ›
        </div>
      </div>

      <div ref={barRef} className="scmp-hud">
        <select
          className="scmp-select"
          aria-label="Left cover style"
          value={leftStyle}
          onChange={(e) => onLeftChange(e.target.value as ComparableStyle)}
        >
          {COVER_STYLE_PILLS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <span className="scmp-vs">vs</span>
        <select
          className="scmp-select"
          aria-label="Right cover style"
          value={rightStyle}
          onChange={(e) => onRightChange(e.target.value as ComparableStyle)}
        >
          {COVER_STYLE_PILLS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <button type="button" className="scmp-done" onClick={onClose} aria-label="Close comparison">
          <Icon name="close" size={14} />
          <span>Done</span>
        </button>
      </div>
    </div>
  );
}
