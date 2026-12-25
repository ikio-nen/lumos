// Screen-edge glow featuring the signature 3-layer Backlit conic ring (bloom, soft, edge)
// plus 6 optional audio-reactive modes driven by --lvl, --bass, --mid, --treble, --beat.
// Derived from MIT VedSoni-dev/backlit with original Lumos extensions.
import type { CSSProperties } from "react";
import type { GlowMode, GlowPreset } from "../types";

export function Glow({
  colors,
  edgeColors,
  size,
  power,
  opacity,
  edgeBarOpacity = 0.2,
  restOpacity,
  lowGpu,
  reduceMotion,
  rotate = true,
  mode = "backlit",
  preset,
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
  edgeBarOpacity?: number;
  restOpacity: number;
  lowGpu: boolean;
  reduceMotion: boolean;
  rotate?: boolean;
  mode?: GlowMode;
  preset?: GlowPreset;
  motionSpeed?: number;
  spread?: number;
  beatReact?: number;
  cornerGlow?: boolean;
}) {
  const c = colors.length ? colors : ["#ff2fb3", "#8f3dff", "#ff5a7a"];
  const a = c[0];
  const b = c[1] ?? c[0];
  const rim = c[2] ?? "#f3eef8";
  const stops = [...c, c[0]].join(", ");

  const topCol = edgeColors?.[0] ?? a;
  const bottomCol = edgeColors?.[1] ?? b;
  const leftCol = edgeColors?.[2] ?? a;
  const rightCol = edgeColors?.[3] ?? b;

  const isBacklit = mode === "backlit";
  const sizeScale = Math.max(0.65, Math.min(1.4, size / 10));
  const intensity = isBacklit
    ? Math.max(0, Math.min(1.3, opacity * (0.45 + power * 0.85)))
    : Math.max(0, Math.min(1.3, opacity * power * sizeScale));
  const safeSpeed = Math.max(0.25, Math.min(2.5, motionSpeed));
  const safeSpread = Math.max(0.6, Math.min(1.8, spread));
  const thickness = isBacklit
    ? Math.max(8, Math.round(size * Math.max(0.8, safeSpread * 0.92)))
    : Math.max(6, Math.round(size * safeSpread));

  const style = {
    "--th": `${thickness}px`,
    "--grad": `conic-gradient(from var(--glow-rot), ${stops})`,
    "--edge-top": topCol,
    "--edge-bottom": bottomCol,
    "--edge-left": leftCol,
    "--edge-right": rightCol,
    "--rim-core": rim,
    "--pow": intensity.toFixed(3),
    "--bar-op": Math.max(0, Math.min(1, edgeBarOpacity)).toFixed(3),
    "--rest": Math.max(0, Math.min(1, restOpacity)).toFixed(3),
    "--glow-speed": `${(16 / safeSpeed).toFixed(2)}s`,
    "--glow-speed-fast": `${(8 / safeSpeed).toFixed(2)}s`,
    "--glow-spread": safeSpread.toFixed(2),
    "--beat-gain": Math.max(0, Math.min(1.5, beatReact)).toFixed(2),
  } as CSSProperties;

  const animate = !lowGpu && !reduceMotion;

  // Flagship lightweight Backlit mode: GPU-composited masked layers (halo, bloom, soft, edge).
  if (isBacklit) {
    return (
      <div
        className={`glow glow-backlit${lowGpu ? " low-gpu" : ""}${reduceMotion ? " still" : ""}${rotate && animate ? " is-rotating" : ""}`}
        data-mode={mode}
        data-preset={preset}
        style={style}
        aria-hidden="true"
      >
        {!lowGpu && (
          <>
            <div className="bl-layer bl-halo">
              <div className="bl-ring" />
            </div>
            <div className="bl-layer bl-bloom">
              <div className="bl-ring" />
            </div>
          </>
        )}
        <div className="bl-layer bl-soft">
          <div className="bl-ring" />
        </div>
        <div className="bl-layer bl-edge">
          <div className="bl-ring" />
        </div>
      </div>
    );
  }

  const showCorners = cornerGlow && animate;
  const spinOn = (rotate || mode === "aurora" || mode === "prism") && animate;

  return (
    <div
      className={`glow glow-${mode}${lowGpu ? " low-gpu" : ""}${reduceMotion ? " still" : ""}${spinOn ? " is-rotating" : ""}${animate ? " is-live" : ""}`}
      data-mode={mode}
      data-preset={preset}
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
