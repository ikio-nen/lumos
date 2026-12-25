// Living screen-edge glow with 6 customizable lighting modes driven by real-time
// 3-band audio energy (--bass, --mid, --treble, --beat).
// Original implementation inspired by MIT backlit & audio-reactive shader patterns.
import type { CSSProperties } from "react";
import type { GlowMode } from "../types";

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
  mode = "aurora",
  motionSpeed = 1.0,
  spread = 1.1,
  beatReact = 1.0,
  cornerGlow = true,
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
  mode?: GlowMode;
  motionSpeed?: number;
  spread?: number;
  beatReact?: number;
  cornerGlow?: boolean;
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

  const sizeScale = Math.max(0.65, Math.min(1.4, size / 10));
  const intensity = Math.max(0, Math.min(1.3, opacity * power * sizeScale));
  const safeSpeed = Math.max(0.25, Math.min(2.5, motionSpeed));
  const safeSpread = Math.max(0.6, Math.min(1.8, spread));

  const style = {
    "--edge-top": topCol,
    "--edge-bottom": bottomCol,
    "--edge-left": leftCol,
    "--edge-right": rightCol,
    "--rim-core": rim,
    "--pow": intensity.toFixed(3),
    "--rest": Math.max(0, Math.min(1, restOpacity)).toFixed(3),
    "--glow-speed": `${(18 / safeSpeed).toFixed(2)}s`,
    "--glow-speed-fast": `${(9 / safeSpeed).toFixed(2)}s`,
    "--glow-spread": safeSpread.toFixed(2),
    "--beat-gain": Math.max(0, Math.min(1.5, beatReact)).toFixed(2),
  } as CSSProperties;

  const showCorners = cornerGlow && !lowGpu && !reduceMotion;
  const animate = !lowGpu && !reduceMotion;
  const spinOn = (rotate || mode === "aurora" || mode === "prism") && animate;

  return (
    <div
      className={`glow glow-${mode}${lowGpu ? " low-gpu" : ""}${reduceMotion ? " still" : ""}${spinOn ? " is-rotating" : ""}${animate ? " is-live" : ""}`}
      style={style}
      aria-hidden="true"
    >
      <div className="wash wash-t" />
      <div className="wash wash-b" />
      <div className="wash wash-l" />
      <div className="wash wash-r" />
      {mode === "spectrum" && (
        <div className="edge-eq" aria-hidden="true">
          <span className="eq-bar eq-t" />
          <span className="eq-bar eq-b" />
          <span className="eq-bar eq-l" />
          <span className="eq-bar eq-r" />
        </div>
      )}
      {(mode === "aurora" || mode === "cinema") && animate && (
        <div className="glow-runners" aria-hidden="true">
          <span className="runner r1" />
          <span className="runner r2" />
          <span className="runner r3" />
        </div>
      )}
      {showCorners && (
        <>
          <div className="corner corner-tl" />
          <div className="corner corner-tr" />
          <div className="corner corner-bl" />
          <div className="corner corner-br" />
        </>
      )}
      {spinOn && <div className="rim-orbit" />}
      {(mode === "prism" || mode === "pulse") && animate && <div className="rim-echo" />}
      <div className="rim" />
    </div>
  );
}
