// Original lightweight ambient texture overlays for F11 Stage Mode.
// Pure CSS + low-CPU 2D canvas. Zero external assets, respects reduceMotion and lowGpu.
import { useEffect, useRef } from "react";

export type StageTexture = "none" | "rain" | "dust" | "grain" | "aurora" | "scanlines";

export const TEXTURE_OPTIONS: { id: StageTexture; label: string; desc: string }[] = [
  { id: "none", label: "clean", desc: "No overlay" },
  { id: "rain", label: "rain", desc: "Falling drops" },
  { id: "dust", label: "dust", desc: "Soft motes" },
  { id: "grain", label: "grain", desc: "Film texture" },
  { id: "aurora", label: "aurora", desc: "Drifting pools" },
  { id: "scanlines", label: "crt", desc: "Fine scanlines" },
];

export function StageEffects({
  texture,
  accent,
  active,
}: {
  texture: StageTexture;
  accent: string;
  active: boolean;
}) {
  if (texture === "none") return null;
  if (texture === "grain") return <div className="fx-layer fx-grain" aria-hidden="true" />;
  if (texture === "scanlines") return <div className="fx-layer fx-scanlines" aria-hidden="true" />;
  if (texture === "aurora") {
    return (
      <div className={`fx-layer fx-aurora${active ? " is-live" : ""}`} aria-hidden="true">
        <span className="fx-pool p1" />
        <span className="fx-pool p2" />
        <span className="fx-pool p3" />
      </div>
    );
  }
  return <ParticleCanvas mode={texture} accent={accent} active={active} />;
}

function ParticleCanvas({
  mode,
  accent,
  active,
}: {
  mode: "rain" | "dust";
  accent: string;
  active: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(window.innerWidth * dpr));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const w = () => window.innerWidth;
    const h = () => window.innerHeight;

    const drops =
      mode === "rain"
        ? Array.from({ length: 84 }).map(() => ({
            x: Math.random() * w(),
            y: Math.random() * h(),
            len: 16 + Math.random() * 32,
            speed: 6 + Math.random() * 8,
            alpha: 0.16 + Math.random() * 0.32,
          }))
        : [];

    const motes =
      mode === "dust"
        ? Array.from({ length: 56 }).map(() => ({
            x: Math.random() * w(),
            y: Math.random() * h(),
            r: 1.5 + Math.random() * 4.0,
            vx: (Math.random() - 0.5) * 0.4,
            vy: -0.18 - Math.random() * 0.45,
            alpha: 0.14 + Math.random() * 0.34,
          }))
        : [];

    let raf = 0;
    let lastDraw = 0;

    const draw = (ts: number) => {
      // Cap particle canvas at ~30fps to stay well under CPU budget.
      if (ts - lastDraw >= 32) {
        lastDraw = ts;
        ctx.clearRect(0, 0, w(), h());

        if (mode === "rain") {
          ctx.lineWidth = 1.1;
          ctx.lineCap = "round";
          for (const d of drops) {
            ctx.strokeStyle = `rgba(232, 236, 255, ${d.alpha.toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x - d.len * 0.14, d.y + d.len);
            ctx.stroke();
            if (active) {
              d.y += d.speed;
              d.x -= d.speed * 0.14;
              if (d.y > h() + 40) {
                d.y = -30 - Math.random() * 80;
                d.x = Math.random() * (w() + 120);
              }
            }
          }
        } else {
          for (const m of motes) {
            ctx.globalAlpha = m.alpha;
            ctx.fillStyle = accent;
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
            ctx.fill();
            if (active) {
              m.x += m.vx;
              m.y += m.vy;
              if (m.y < -12) {
                m.y = h() + 12;
                m.x = Math.random() * w();
              }
              if (m.x < -12) m.x = w() + 12;
              if (m.x > w() + 12) m.x = -12;
            }
          }
          ctx.globalAlpha = 1;
        }
      }
      if (active) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, [mode, accent, active]);

  return <canvas ref={ref} className="fx-layer fx-canvas" aria-hidden="true" />;
}
