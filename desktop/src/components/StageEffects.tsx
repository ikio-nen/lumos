// Original lightweight ambient texture overlays for F11 Stage Mode.
// Pure CSS + low-CPU 2D canvas (capped ~30fps). Reacts to audio bands when provided.
import { useEffect, useRef, type RefObject } from "react";
import type { AudioBands } from "../types";

export type StageTexture =
  | "none"
  | "rain"
  | "dust"
  | "fireflies"
  | "snow"
  | "stars"
  | "vinyl"
  | "grain"
  | "aurora"
  | "scanlines";

export function StageEffects({
  texture,
  accent,
  active,
  audioBandsRef,
}: {
  texture: StageTexture;
  accent: string;
  active: boolean;
  audioBandsRef?: RefObject<AudioBands>;
}) {
  if (texture === "none") return null;
  if (texture === "grain") return <div className="fx-layer fx-grain" aria-hidden="true" />;
  if (texture === "scanlines") return <div className="fx-layer fx-scanlines" aria-hidden="true" />;
  if (texture === "vinyl") {
    return (
      <div className={`fx-layer fx-vinyl${active ? " is-live" : ""}`} aria-hidden="true">
        <span className="fx-vinyl-disc" />
      </div>
    );
  }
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
  return <ParticleCanvas mode={texture} accent={accent} active={active} audioBandsRef={audioBandsRef} />;
}

function ParticleCanvas({
  mode,
  accent,
  active,
  audioBandsRef,
}: {
  mode: "rain" | "dust" | "fireflies" | "snow" | "stars";
  accent: string;
  active: boolean;
  audioBandsRef?: RefObject<AudioBands>;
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

    const motes =
      mode === "dust" || mode === "fireflies"
        ? Array.from({ length: mode === "fireflies" ? 42 : 64 }).map(() => ({
            x: Math.random() * w(),
            y: Math.random() * h(),
            r: mode === "fireflies" ? 2.8 + Math.random() * 6 : 2.2 + Math.random() * 10,
            vx: (Math.random() - 0.5) * (mode === "fireflies" ? 0.9 : 0.25),
            vy: mode === "fireflies" ? (Math.random() - 0.5) * 0.65 : -0.14 - Math.random() * 0.42,
            phase: Math.random() * Math.PI * 2,
            alpha: mode === "fireflies" ? 0.3 + Math.random() * 0.55 : 0.1 + Math.random() * 0.28,
            isWhite: mode === "dust" ? Math.random() > 0.65 : Math.random() > 0.8,
          }))
        : [];

    const flakes =
      mode === "snow"
        ? Array.from({ length: 90 }).map(() => {
            const depth = Math.random();
            return {
              x: Math.random() * w(),
              y: Math.random() * h(),
              r: 1.0 + depth * 3.2,
              speed: 0.7 + depth * 1.9,
              drift: (Math.random() - 0.5) * 0.6,
              phase: Math.random() * Math.PI * 2,
              alpha: 0.22 + depth * 0.5,
            };
          })
        : [];

    const stars =
      mode === "stars"
        ? Array.from({ length: 120 }).map(() => ({
            x: Math.random() * w(),
            y: Math.random() * h(),
            r: 0.6 + Math.random() * 1.9,
            phase: Math.random() * Math.PI * 2,
            speed: 0.8 + Math.random() * 2.2,
            alpha: 0.2 + Math.random() * 0.65,
          }))
        : [];
    const shooters: { x: number; y: number; vx: number; vy: number; life: number }[] = [];

    let raf = 0;
    let lastDraw = 0;
    let tick = 0;
    let lastShoot = 0;

    const draw = (ts: number) => {
      if (ts - lastDraw >= 32) {
        lastDraw = ts;
        tick += 0.032;
        const bands = audioBandsRef?.current;
        const bass = bands?.bass ?? 0;
        const treble = bands?.treble ?? 0;
        const beat = bands?.beat ?? 0;

        ctx.clearRect(0, 0, w(), h());

        if (mode === "rain") {
          const speedMult = 1 + bass * 0.55;
          const wind = 0.14 + bass * 0.08;
          ctx.lineCap = "round";
          for (const d of drops) {
            const grad = ctx.createLinearGradient(d.x, d.y, d.x - d.len * wind, d.y + d.len);
            grad.addColorStop(0, "rgba(232, 238, 255, 0)");
            grad.addColorStop(0.55, `rgba(225, 235, 255, ${(d.alpha * (0.72 + treble * 0.35)).toFixed(3)})`);
            grad.addColorStop(1, `rgba(248, 250, 255, ${Math.min(1, d.alpha * (1 + beat * 0.35)).toFixed(3)})`);
            ctx.strokeStyle = grad;
            ctx.lineWidth = d.width;
            ctx.beginPath();
            ctx.moveTo(d.x, d.y);
            ctx.lineTo(d.x - d.len * wind, d.y + d.len);
            ctx.stroke();

            if (active) {
              d.y += d.speed * speedMult;
              d.x -= d.speed * speedMult * wind;
              if (d.y > h() + 24) {
                if (d.depth > 0.62 && splashes.length < 22 && Math.random() > 0.42) {
                  splashes.push({
                    x: Math.max(8, Math.min(w() - 8, d.x)),
                    y: h() - 6 - Math.random() * 28,
                    r: 1.5,
                    maxR: 10 + Math.random() * 14,
                    a: 0.3,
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
        } else if (mode === "snow") {
          for (const f of flakes) {
            const g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 1.4);
            g.addColorStop(0, `rgba(246, 248, 255, ${(f.alpha * (0.9 + treble * 0.25)).toFixed(3)})`);
            g.addColorStop(1, "rgba(246, 248, 255, 0)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.r * 1.4, 0, Math.PI * 2);
            ctx.fill();
            if (active) {
              f.y += f.speed * (1 + bass * 0.25);
              f.x += f.drift + Math.sin(tick * 0.9 + f.phase) * 0.45;
              if (f.y > h() + 12) {
                f.y = -12;
                f.x = Math.random() * w();
              }
              if (f.x < -12) f.x = w() + 12;
              if (f.x > w() + 12) f.x = -12;
            }
          }
        } else if (mode === "stars") {
          for (const s of stars) {
            const twinkle = 0.45 + 0.55 * Math.sin(tick * s.speed + s.phase);
            const boost = 1 + treble * 0.7;
            ctx.globalAlpha = Math.min(1, s.alpha * twinkle * boost);
            ctx.fillStyle = "#f4f6ff";
            ctx.beginPath();
            ctx.arc(s.x, s.y, s.r * (1 + beat * 0.2), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
          // Shooting star on strong beat or ambient cadence.
          if (active && ((beat > 0.65 && ts - lastShoot > 900) || ts - lastShoot > 5200)) {
            lastShoot = ts;
            shooters.push({
              x: Math.random() * w() * 0.7,
              y: Math.random() * h() * 0.35,
              vx: 11 + Math.random() * 8,
              vy: 4 + Math.random() * 4,
              life: 1,
            });
          }
          for (let i = shooters.length - 1; i >= 0; i--) {
            const st = shooters[i];
            const grad = ctx.createLinearGradient(st.x, st.y, st.x - st.vx * 8, st.y - st.vy * 8);
            grad.addColorStop(0, `rgba(255, 255, 255, ${(st.life * 0.9).toFixed(3)})`);
            grad.addColorStop(0.5, accent);
            grad.addColorStop(1, "rgba(255, 255, 255, 0)");
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(st.x, st.y);
            ctx.lineTo(st.x - st.vx * 8, st.y - st.vy * 8);
            ctx.stroke();
            st.x += st.vx;
            st.y += st.vy;
            st.life -= 0.04;
            if (st.life <= 0) shooters.splice(i, 1);
          }
        } else {
          // dust & fireflies
          for (const m of motes) {
            const twinkle =
              mode === "fireflies"
                ? 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(tick * 2.1 + m.phase), 2)
                : 0.72 + 0.28 * Math.sin(tick * 1.4 + m.phase);
            const rad = m.r * (mode === "fireflies" ? 2.1 + beat * 0.65 : 1.6 + bass * 0.35);
            const g = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, rad);
            if (mode === "fireflies") {
              g.addColorStop(0, m.isWhite ? "#fffbe6" : "#ffd68a");
              g.addColorStop(0.35, accent);
              g.addColorStop(1, "rgba(0, 0, 0, 0)");
              ctx.globalAlpha = Math.min(1, m.alpha * twinkle * (1 + treble * 0.5));
            } else if (m.isWhite) {
              g.addColorStop(0, `rgba(255, 255, 255, ${(m.alpha * twinkle * (1 + treble * 0.4)).toFixed(3)})`);
              g.addColorStop(1, "rgba(255, 255, 255, 0)");
              ctx.globalAlpha = 1;
            } else {
              g.addColorStop(0, accent);
              g.addColorStop(1, "rgba(0, 0, 0, 0)");
              ctx.globalAlpha = Math.min(1, m.alpha * twinkle * (1 + bass * 0.45));
            }
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(m.x, m.y, rad, 0, Math.PI * 2);
            ctx.fill();
            if (active) {
              m.x += m.vx + Math.sin(tick * (mode === "fireflies" ? 1.1 : 0.7) + m.phase) * (mode === "fireflies" ? 0.55 : 0.18);
              m.y += m.vy + (mode === "fireflies" ? Math.cos(tick * 0.8 + m.phase) * 0.35 : 0);
              if (m.y < -28) {
                m.y = h() + 28;
                m.x = Math.random() * w();
              }
              if (m.y > h() + 28) m.y = -28;
              if (m.x < -28) m.x = w() + 28;
              if (m.x > w() + 28) m.x = -28;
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
  }, [mode, accent, active, audioBandsRef]);

  return <canvas ref={ref} className="fx-layer fx-canvas" aria-hidden="true" />;
}
