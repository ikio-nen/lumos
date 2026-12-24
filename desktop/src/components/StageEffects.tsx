// Original lightweight ambient texture overlays for F11 Stage Mode.
// Pure CSS + low-CPU 2D canvas. Zero external assets, respects reduceMotion and lowGpu.
import { useEffect, useRef } from "react";

export type StageTexture = "none" | "rain" | "dust" | "grain" | "aurora" | "scanlines";

export const TEXTURE_OPTIONS: { id: StageTexture; label: string; desc: string }[] = [
  { id: "none", label: "clean", desc: "No overlay" },
  { id: "rain", label: "rain", desc: "Falling drops" },
  { id: "dust", label: "dust", desc: "Glowing bokeh" },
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
        <span className="fx-pool p4" />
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

    // Depth-layered raindrops + subtle splashes near the bottom edge.
    const drops =
      mode === "rain"
        ? Array.from({ length: 112 }).map(() => {
            const depth = Math.random();
            return {
              x: Math.random() * (w() + 180),
              y: Math.random() * h(),
              len: 14 + depth * 40,
              speed: 5.5 + depth * 11.5,
              alpha: 0.1 + depth * 0.34,
              width: 0.75 + depth * 1.15,
              depth,
            };
          })
        : [];
    const splashes: { x: number; y: number; r: number; maxR: number; a: number }[] = [];

    // Soft glowing bokeh motes with sinusoidal drift.
    const motes =
      mode === "dust"
        ? Array.from({ length: 64 }).map(() => ({
            x: Math.random() * w(),
            y: Math.random() * h(),
            r: 2.2 + Math.random() * 10,
            vx: (Math.random() - 0.5) * 0.25,
            vy: -0.14 - Math.random() * 0.42,
            phase: Math.random() * Math.PI * 2,
            alpha: 0.1 + Math.random() * 0.28,
            isWhite: Math.random() > 0.65,
          }))
        : [];

    let raf = 0;
    let lastDraw = 0;
    let tick = 0;

    const draw = (ts: number) => {
      // Cap particle canvas at ~30fps to stay well under CPU budget.
      if (ts - lastDraw >= 32) {
        lastDraw = ts;
        tick += 0.032;
        ctx.clearRect(0, 0, w(), h());

        if (mode === "rain") {
          ctx.lineCap = "round";
          for (const d of drops) {
            const grad = ctx.createLinearGradient(d.x, d.y, d.x - d.len * 0.15, d.y + d.len);
            grad.addColorStop(0, "rgba(232, 238, 255, 0)");
            grad.addColorStop(0.55, `rgba(225, 235, 255, ${(d.alpha * 0.72).toFixed(3)})`);
            grad.addColorStop(1, `rgba(248, 250, 255, ${d.alpha.toFixed(3)})`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = d.width;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x - d.len * 0.15, d.y + d.len);
            ctx.stroke();

            if (active) {
              d.y += d.speed;
              d.x -= d.speed * 0.15;
              if (d.y > h() + 24) {
                if (d.depth > 0.62 && splashes.length < 18 && Math.random() > 0.45) {
                  splashes.push({
                    x: Math.max(8, Math.min(w() - 8, d.x)),
                    y: h() - 6 - Math.random() * 28,
                    r: 1.5,
                    maxR: 10 + Math.random() * 14,
                    a: 0.28,
                  });
                }
                d.y = -40 - Math.random() * 120;
                d.x = Math.random() * (w() + 180);
              }
            }
          }
          for (let i = splashes.length - 1; i >= 0; i--) {
            const s = splashes[i];
            ctx.strokeStyle = `rgba(235, 240, 255, ${s.a.toFixed(3)})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.ellipse(s.x, s.y, s.r, s.r * 0.32, 0, 0, Math.PI * 2);
            ctx.stroke();
            s.r += 1.05;
            s.a *= 0.86;
            if (s.r > s.maxR || s.a < 0.02) splashes.splice(i, 1);
          }
        } else {
          for (const m of motes) {
            const twinkle = 0.72 + 0.28 * Math.sin(tick * 1.4 + m.phase);
            const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 1.6);
            if (m.isWhite) {
              g.addColorStop(0, `rgba(255, 255, 255, ${(m.alpha * twinkle).toFixed(3)})`);
              g.addColorStop(1, "rgba(255, 255, 255, 0)");
            } else {
              g.addColorStop(0, accent);
              g.addColorStop(1, "rgba(0, 0, 0, 0)");
            }
            ctx.globalAlpha = m.isWhite ? 1 : m.alpha * twinkle;
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r * 1.6, 0, Math.PI * 2);
            ctx.fill();
            if (active) {
              m.x += m.vx + Math.sin(tick * 0.7 + m.phase) * 0.18;
              m.y += m.vy;
              if (m.y < -24) {
                m.y = h() + 24;
                m.x = Math.random() * w();
              }
              if (m.x < -24) m.x = w() + 24;
              if (m.x > w() + 24) m.x = -24;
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
