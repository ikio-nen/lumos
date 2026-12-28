// The edge glow for Linux. WebKitGTK often draws without the GPU, and there the full-screen CSS blurs of the
// normal glow take a whole CPU core. This draws the same three rings small and scales them up. It shows them in four
// strips along the edges, because a full-screen canvas would make WebKit repaint the lyrics on every frame too.
import { useEffect, useRef } from "react";
import { everyFrame } from "../lib/frames";

/** Screen pixels per canvas pixel. The glow is soft, so this is hard to see. */
const SCALE = 4;

/** A ring around the screen edge, already blurred. Only its shape matters: colour is painted in later. */
function ring(w: number, h: number, width: number, blur: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  const t = width / SCALE;
  // Safari and WebKitGTK have no canvas blur, but a shadow is one. Draw off-canvas and keep only the shadow.
  ctx.shadowColor = "#000";
  ctx.shadowBlur = (blur / SCALE) * 2;
  ctx.shadowOffsetX = w * 2;
  ctx.beginPath();
  ctx.rect(-w * 2, 0, w, h);
  ctx.rect(-w * 2 + t, t, w - t * 2, h - t * 2);
  ctx.fill("evenodd");
  return c;
}

export function GlowCanvas({
  colors,
  thickness,
  power,
  barOpacity,
  beatGain,
  secondsPerTurn,
  rotate,
  rests,
}: {
  colors: string[];
  thickness: number;
  power: number;
  barOpacity: number;
  beatGain: number;
  secondsPerTurn: number;
  rotate: boolean;
  rests?: () => boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const props = useRef({ colors, power, barOpacity, beatGain, secondsPerTurn, rotate, rests });
  props.current = { colors, power, barOpacity, beatGain, secondsPerTurn, rotate, rests };

  useEffect(() => {
    const host = ref.current;
    const glow = host?.parentElement;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!host || !glow || !ctx) return;
    // useSyncedPlayback and Preview set the audio levels on the element that holds the glow.
    const audio = glow.parentElement!;
    const level = (name: string, idle: number) => Number(audio.style.getPropertyValue(name) || idle);

    let rings: HTMLCanvasElement[] = [];
    let strips: { ctx: CanvasRenderingContext2D; x: number; y: number }[] = [];
    const strip = (x: number, y: number, w: number, h: number) => {
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.style.cssText = `left:${x * SCALE}px;top:${y * SCALE}px;width:${w * SCALE}px;height:${h * SCALE}px`;
      host.append(c);
      return { ctx: c.getContext("2d")!, x, y };
    };
    const resize = () => {
      const w = Math.max(2, Math.ceil(glow.clientWidth / SCALE));
      const h = Math.max(2, Math.ceil(glow.clientHeight / SCALE));
      canvas.width = w;
      canvas.height = h;
      // Same widths and blurs as .bl-bloom, .bl-soft and .bl-edge.
      rings = [
        ring(w, h, thickness * 1.4, thickness * 2.2),
        ring(w, h, thickness * 0.65, thickness * 0.72),
        ring(w, h, thickness * 0.16 + 1, 1.2),
      ];
      // Past this distance the widest ring has faded out.
      const reach = Math.min(Math.floor(Math.min(w, h) / 2), Math.ceil((thickness * 5.8) / SCALE));
      const side = Math.max(1, h - reach * 2);
      host.replaceChildren();
      strips = [
        strip(0, 0, w, reach),
        strip(0, h - reach, w, reach),
        strip(0, reach, reach, side),
        strip(w - reach, reach, reach, side),
      ];
      drawn = "";
    };
    let drawn = "";
    let turn = 0;
    let last = 0;
    const watch = new ResizeObserver(resize);
    watch.observe(glow);

    const stop = everyFrame((now) => {
      const p = props.current;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (glow.style.getPropertyValue("--rest") === "0.000" || !rings.length) return;
      if (p.rotate && !p.rests?.()) turn = (turn + dt / p.secondsPerTurn) % 1;
      const beat = level("--beat", 0) * p.beatGain;
      // Same strengths as the CSS layers.
      const alphas = [
        (0.26 + level("--bass", 0.22) * 0.36 + beat * 0.36) * p.power,
        (0.44 + level("--lvl", 0.28) * 0.34 + beat * 0.34) * p.power,
        (0.72 + level("--treble", 0.18) * 0.2 + beat * 0.35) * Math.min(1, p.power * 1.15) * p.barOpacity,
      ].map((a) => Math.max(0, Math.min(1, a)));
      const next = [turn.toFixed(3), ...alphas.map((a) => a.toFixed(2)), p.colors].join();
      if (next === drawn) return;
      drawn = next;

      const { width: w, height: h } = canvas;
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);
      rings.forEach((r, i) => {
        ctx.globalAlpha = alphas[i];
        ctx.drawImage(r, 0, 0);
      });
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-in";
      const paint = ctx.createConicGradient((turn - 0.25) * Math.PI * 2, w / 2, h / 2);
      p.colors.forEach((c, i) => paint.addColorStop(i / p.colors.length, c));
      paint.addColorStop(1, p.colors[0]);
      ctx.fillStyle = paint;
      ctx.fillRect(0, 0, w, h);
      for (const s of strips) {
        s.ctx.globalCompositeOperation = "copy";
        s.ctx.drawImage(canvas, -s.x, -s.y);
      }
    });
    return () => {
      stop();
      watch.disconnect();
    };
  }, [thickness]);

  return <div ref={ref} className="glow-canvas" />;
}
