// Screen-edge glow: thin bright rim + soft exponential edge washes + corner pools.
// No spinning conic gradient, no thick masked rings. Beat modulates brightness only (`--lvl`).
// Original implementation matching Lumos overlay fix spec (MIT License).
import type { CSSProperties } from "react";

export function Glow({
  colors,
  edgeColors,
  size,
  power,
  opacity,
  restOpacity,
  lowGpu,
  reduceMotion,
  rotate = true,
}: {
  colors: string[];
  edgeColors?: string[] | null;
  size: number;
  power: number;
  opacity: number;
  restOpacity: number;
  lowGpu: boolean;
  reduceMotion: boolean;
  rotate?: boolean;
}) {
  const c = colors.length ? colors : ["#b06cd9", "#c95b7a", "#e8d8f5"];
  const a = c[0];
  const b = c[1] ?? c[0];
  const rim = c[2] ?? "#f3eef8";

  // Spatial per-edge mapping: [top, bottom, left, right]
  const topCol = edgeColors?.[0] ?? a;
  const bottomCol = edgeColors?.[1] ?? b;
  const leftCol = edgeColors?.[2] ?? a;
  const rightCol = edgeColors?.[3] ?? b;

  // Remapped glowSize (4-18) scales intensity slightly without expanding thickness past spec limits.
  const sizeScale = Math.max(0.65, Math.min(1.25, size / 10));
  const intensity = Math.max(0, Math.min(1.15, opacity * power * sizeScale));

  const style = {
    "--edge-top": topCol,
    "--edge-bottom": bottomCol,
    "--edge-left": leftCol,
    "--edge-right": rightCol,
    "--rim-core": rim,
    "--pow": intensity.toFixed(3),
    "--rest": Math.max(0, Math.min(1, restOpacity)).toFixed(3),
  } as CSSProperties;

  const showCorners = !lowGpu && !reduceMotion;
  const spinOn = rotate && !lowGpu && !reduceMotion;

  return (
    <div
      className={`glow${lowGpu ? " low-gpu" : ""}${reduceMotion ? " still" : ""}${spinOn ? " is-rotating" : ""}`}
      style={style}
      aria-hidden="true"
    >
      <div className="wash wash-t" />
      <div className="wash wash-b" />
      <div className="wash wash-l" />
      <div className="wash wash-r" />
      {showCorners && (
        <>
          <div className="corner corner-tl" />
          <div className="corner corner-tr" />
          <div className="corner corner-bl" />
          <div className="corner corner-br" />
        </>
      )}
      {spinOn && <div className="rim-orbit" />}
      <div className="rim" />
    </div>
  );
}
