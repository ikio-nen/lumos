// Screen-edge glow: three blurred, masked conic-gradient rings driven by `--lvl`
// (populated every frame from WASAPI loopback audio energy).
// MIT License — derived from VedSoni-dev/backlit components/Stage.tsx
import type { CSSProperties } from "react";

export function Glow({
  colors,
  size,
  power,
  opacity,
  lowGpu,
  reduceMotion,
}: {
  colors: string[];
  size: number;
  power: number;
  opacity: number;
  lowGpu: boolean;
  reduceMotion: boolean;
}) {
  const c = colors.length ? colors : ["#ff2fb3", "#8f3dff", "#ff5a7a"];
  const stops = [...c, c[0]].join(", ");
  const style = {
    "--th": `${size}px`,
    "--pow": power * opacity,
    "--grad": `conic-gradient(from var(--spin), ${stops})`,
  } as CSSProperties;

  return (
    <div
      className={`glow${lowGpu ? " low-gpu" : ""}${reduceMotion ? " still" : ""}`}
      style={style}
      aria-hidden="true"
    >
      {!lowGpu && (
        <div className="glow-layer bloom">
          <div className="ring" />
        </div>
      )}
      <div className="glow-layer soft">
        <div className="ring" />
      </div>
      <div className="glow-layer edge">
        <div className="ring" />
      </div>
    </div>
  );
}
