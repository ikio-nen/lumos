// Original 2D-canvas album art backdrop renderers with per-track offscreen LRU caching:
// Microdots (halftone), Codestyle (monospace ASCII), Headliner (editorial poster), and Stitch (woven tapestry).
// Renders once per (track, style, size, accent) into an offscreen canvas; subsequent switches/drags blit in <1ms.
import { useEffect, useRef } from "react";

export type CanvasCoverMode = "halftone" | "ascii" | "headliner" | "stitch";

export const COVER_STYLE_PILLS: { id: "glass" | CanvasCoverMode; label: string }[] = [
  { id: "glass", label: "Original" },
  { id: "halftone", label: "Microdots" },
  { id: "ascii", label: "Codestyle" },
  { id: "headliner", label: "Headliner" },
  { id: "stitch", label: "Stitch" },
];

const MAX_CACHE_ENTRIES = 12;
const coverCache = new Map<string, HTMLCanvasElement>();
let cacheHits = 0;
let cacheMisses = 0;

export function getCoverCacheStats() {
  return { entries: coverCache.size, hits: cacheHits, misses: cacheMisses };
}

function putCachedCanvas(key: string, canvas: HTMLCanvasElement) {
  if (coverCache.has(key)) {
    coverCache.delete(key);
  } else if (coverCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = coverCache.keys().next().value;
    if (oldestKey) coverCache.delete(oldestKey);
  }
  coverCache.set(key, canvas);
}

function getCachedCanvas(key: string): HTMLCanvasElement | undefined {
  const hit = coverCache.get(key);
  if (!hit) return undefined;
  // Touch LRU order.
  coverCache.delete(key);
  coverCache.set(key, hit);
  return hit;
}

function renderToOffscreen(
  img: HTMLImageElement,
  mode: CanvasCoverMode,
  w: number,
  h: number,
  dpr: number,
  accentA: string,
  accentB: string,
  title: string,
  artist: string,
): HTMLCanvasElement | null {
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.floor(w * dpr));
  out.height = Math.max(1, Math.floor(h * dpr));
  const ctx = out.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cell = mode === "halftone" ? 12 : mode === "stitch" ? 14 : 11;
  const cols = Math.max(1, Math.ceil(w / cell));
  const rows = Math.max(1, Math.ceil(h / cell));

  // First fill the entire canvas with a smooth, album-matched ambient gradient wash
  // so square/portrait covers never crop or leave stark black bars on widescreen monitors.
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const screenRatio = w / Math.max(1, h);
  let dw = w;
  let dh = h;
  let dx = 0;
  let dy = 0;
  if (imgRatio > screenRatio) {
    dh = w / imgRatio;
    dy = (h - dh) / 2;
  } else {
    dw = h * imgRatio;
    dx = (w - dw) / 2;
  }

  // Paint a soft full-bleed base sample canvas: blurred album colors fill empty flanks,
  // full uncropped album art sits cleanly centered at full screen height/width.
  const comp = document.createElement("canvas");
  comp.width = cols;
  comp.height = rows;
  const og = comp.getContext("2d", { willReadFrequently: true });
  if (!og) return null;

  // Fill background with ambient album color gradient
  const bgGrad = og.createLinearGradient(0, 0, cols, rows);
  bgGrad.addColorStop(0, accentA);
  bgGrad.addColorStop(0.55, "#090910");
  bgGrad.addColorStop(1, accentB);
  og.fillStyle = bgGrad;
  og.fillRect(0, 0, cols, rows);

  // Softly stretch blurred edge colors across full frame
  og.save();
  og.globalAlpha = 0.55;
  og.filter = "blur(6px)";
  og.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, -2, -2, cols + 4, rows + 4);
  og.restore();

  // Draw the full uncropped album cover centered (contain-fit)
  const cxDraw = (dx / Math.max(1, w)) * cols;
  const cyDraw = (dy / Math.max(1, h)) * rows;
  const cwDraw = (dw / Math.max(1, w)) * cols;
  const chDraw = (dh / Math.max(1, h)) * rows;
  og.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, cxDraw, cyDraw, cwDraw, chDraw);

  let px: Uint8ClampedArray;
  try {
    px = og.getImageData(0, 0, cols, rows).data;
  } catch {
    return null;
  }

  ctx.fillStyle = "#040407";
  ctx.fillRect(0, 0, w, h);

  const rand = (x: number, y: number) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  if (mode === "headliner") {
    // Full-screen blurred album gradient fill behind uncropped centered cover
    const fullGrad = ctx.createRadialGradient(w * 0.25, h * 0.25, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.78);
    fullGrad.addColorStop(0, accentA);
    fullGrad.addColorStop(0.55, "rgba(8,8,14,0.92)");
    fullGrad.addColorStop(1, accentB);
    ctx.fillStyle = fullGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.filter = "blur(36px) saturate(1.3)";
    ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, -40, -40, w + 80, h + 80);
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.76;
    ctx.drawImage(img, 0, 0, img.naturalWidth, img.naturalHeight, dx, dy, dw, dh);
    ctx.restore();
    const shade = ctx.createLinearGradient(0, 0, 0, h);
    shade.addColorStop(0, "rgba(4,4,8,0.44)");
    shade.addColorStop(0.5, "rgba(4,4,8,0.28)");
    shade.addColorStop(1, "rgba(4,4,8,0.62)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);

    const label = (title || "LUMOS").toUpperCase();
    const sub = (artist || "").toUpperCase();
    const bandH = Math.max(88, Math.round(h * 0.16));
    ctx.save();
    ctx.font = `900 ${Math.round(bandH * 0.92)}px "Anton", "Bebas Neue", sans-serif`;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const unit = `${label}   `;
    const uw = Math.max(200, ctx.measureText(unit).width);
    ctx.globalCompositeOperation = "screen";
    for (let row = 0; row * bandH < h + bandH; row++) {
      const y = row * bandH + bandH * 0.48;
      const drift = (row % 2 === 0 ? -0.18 : -0.45) * uw + (rand(row, 3) - 0.5) * 40;
      ctx.fillStyle = row % 3 === 1 ? accentA : "rgba(255,255,255,0.16)";
      ctx.globalAlpha = row % 3 === 1 ? 0.2 : 0.14;
      for (let x = drift; x < w + uw; x += uw) {
        ctx.fillText(unit, x, y);
      }
      if (sub && row === 1) {
        ctx.font = `700 ${Math.max(12, Math.round(bandH * 0.14))}px "JetBrains Mono", monospace`;
        ctx.globalAlpha = 0.36;
        ctx.fillStyle = accentB;
        ctx.fillText(sub, 36, y + bandH * 0.48);
        ctx.font = `900 ${Math.round(bandH * 0.92)}px "Anton", "Bebas Neue", sans-serif`;
      }
    }
    ctx.restore();
  } else if (mode === "stitch") {
    ctx.lineCap = "round";
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        const r = px[i];
        const g = px[i + 1];
        const b = px[i + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (lum < 0.04) continue;
        const cx = x * cell;
        const cy = y * cell;
        const pad = Math.max(1.5, cell * 0.16);
        const mr = Math.min(255, Math.round(r * 0.92 + 20));
        const mg = Math.min(255, Math.round(g * 0.92 + 20));
        const mb = Math.min(255, Math.round(b * 0.92 + 24));
        const alpha = (0.28 + lum * 0.68).toFixed(2);
        ctx.strokeStyle = `rgba(${mr},${mg},${mb},${alpha})`;
        ctx.lineWidth = Math.max(1.4, cell * 0.16 * (0.75 + lum * 0.55));
        ctx.beginPath();
        ctx.moveTo(cx + pad, cy + pad);
        ctx.lineTo(cx + cell - pad, cy + cell - pad);
        ctx.stroke();

        ctx.strokeStyle = `rgba(${Math.min(255, mr + 24)},${Math.min(255, mg + 18)},${Math.min(255, mb + 22)},${Math.min(0.96, 0.24 + lum * 0.6).toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(cx + cell - pad, cy + pad);
        ctx.lineTo(cx + pad, cy + cell - pad);
        ctx.stroke();
      }
    }
  } else if (mode === "halftone") {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        const r = px[i];
        const g = px[i + 1];
        const b = px[i + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (lum < 0.05) continue;
        const jitter = (rand(x, y) - 0.5) * 1.4;
        const rad = Math.max(1.0, lum * (cell * 0.48) * (0.86 + rand(y, x) * 0.26));
        const mr = Math.min(255, Math.round(r * 0.84 + 240 * 0.16));
        const mg = Math.min(255, Math.round(g * 0.84 + 240 * 0.16));
        const mb = Math.min(255, Math.round(b * 0.84 + 248 * 0.16));
        ctx.fillStyle = `rgba(${mr},${mg},${mb},${(0.34 + lum * 0.62).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(x * cell + cell / 2 + jitter, y * cell + cell / 2 + jitter * 0.6, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const glyphs = " .:-=+*#%@/<>{}";
    ctx.font = `600 ${Math.round(cell * 1.08)}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i = (y * cols + x) * 4;
        const r = px[i];
        const g = px[i + 1];
        const b = px[i + 2];
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        if (lum < 0.04) continue;
        const gi = Math.min(glyphs.length - 1, Math.floor(lum * (glyphs.length - 1)));
        const ch = glyphs[gi];
        const pick = rand(x * 1.3, y * 1.7);
        ctx.fillStyle =
          pick > 0.94
            ? accentA
            : pick > 0.89
              ? accentB
              : `rgba(${Math.min(255, Math.round(r * 0.86 + 44))},${Math.min(255, Math.round(g * 0.86 + 44))},${Math.min(255, Math.round(b * 0.86 + 52))},${(0.38 + lum * 0.58).toFixed(2)})`;
        ctx.fillText(ch, x * cell + cell / 2, y * cell + cell / 2);
      }
    }
  }

  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.18, w * 0.5, h * 0.5, w * 0.72);
  vig.addColorStop(0, "rgba(4,4,8,0.14)");
  vig.addColorStop(1, "rgba(4,4,8,0.56)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  return out;
}

export function ArtCanvasBackdrop({
  src,
  mode,
  accentA,
  accentB,
  opacity = 0.78,
  title = "",
  artist = "",
  className = "",
}: {
  src: string;
  mode: CanvasCoverMode;
  accentA: string;
  accentB: string;
  opacity?: number;
  title?: string;
  artist?: string;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let alive = true;
    const blitCachedOrRender = (img: HTMLImageElement | null) => {
      if (!alive) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.max(1, Math.floor(w * dpr));
      const targetH = Math.max(1, Math.floor(h * dpr));
      const key = `${src}|${mode}|${w}x${h}@${dpr.toFixed(2)}|${accentA}|${accentB}|${title}|${artist}`;

      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const cached = getCachedCanvas(key);
      if (cached) {
        cacheHits += 1;
        canvas.dataset.cache = "hit";
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, targetW, targetH);
        ctx.drawImage(cached, 0, 0, targetW, targetH);
        return;
      }

      if (!img || !img.complete || !img.naturalWidth) return;
      cacheMisses += 1;
      canvas.dataset.cache = "miss";
      const off = renderToOffscreen(img, mode, w, h, dpr, accentA, accentB, title, artist);
      if (!off) return;
      putCachedCanvas(key, off);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(off, 0, 0, targetW, targetH);
    };

    const w0 = Math.max(1, window.innerWidth);
    const h0 = Math.max(1, window.innerHeight);
    const dpr0 = Math.min(window.devicePixelRatio || 1, 1.5);
    const fastKey = `${src}|${mode}|${w0}x${h0}@${dpr0.toFixed(2)}|${accentA}|${accentB}|${title}|${artist}`;
    const instant = getCachedCanvas(fastKey);

    let img: HTMLImageElement | null = null;
    if (instant) {
      blitCachedOrRender(null);
    } else {
      img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => blitCachedOrRender(img);
      img.src = src;
    }

  const onResize = () => {
      if (img && img.complete && img.naturalWidth) {
        blitCachedOrRender(img);
      } else {
        const nextImg = new Image();
        nextImg.crossOrigin = "anonymous";
        nextImg.onload = () => blitCachedOrRender(nextImg);
        nextImg.src = src;
        img = nextImg;
      }
    };
    window.addEventListener("resize", onResize);

    // Interactive cursor ripple & glyph scramble for Codestyle ("ascii") cover art.
    // Zero rAF ticks when the pointer is idle; disabled under prefers-reduced-motion.
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let rafId = 0;
    let pointerX = -9999;
    let pointerY = -9999;
    let frameTick = 0;

    const paintInteractiveAscii = () => {
      rafId = 0;
      if (!alive || mode !== "ascii") return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const targetW = Math.max(1, Math.floor(w * dpr));
      const targetH = Math.max(1, Math.floor(h * dpr));
      const key = `${src}|${mode}|${w}x${h}@${dpr.toFixed(2)}|${accentA}|${accentB}|${title}|${artist}`;
      const cached = getCachedCanvas(key);
      if (!cached) return;

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(cached, 0, 0, targetW, targetH);

      if (pointerX < -100 || pointerY < -100) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Shift interactive focal point slightly left (-X) and a touch higher (-Y)
      const fx = pointerX - 26;
      const fy = pointerY - 14;

      // Soft ambient spotlight near cursor
      const spot = ctx.createRadialGradient(fx, fy, 8, fx, fy, 150);
      spot.addColorStop(0, "rgba(255,255,255,0.14)");
      spot.addColorStop(0.45, "rgba(176,108,217,0.09)");
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.beginPath();
      ctx.arc(fx, fy, 150, 0, Math.PI * 2);
      ctx.fill();

      // Part & illuminate live code glyphs in a crisp circular ripple around focal point
      const cell = 11;
      const radius = 128;
      const glyphs = "<>/{}*#+=@%01:;~";
      const minC = Math.max(0, Math.floor((fx - radius) / cell));
      const maxC = Math.min(Math.ceil(w / cell), Math.ceil((fx + radius) / cell));
      const minR = Math.max(0, Math.floor((fy - radius) / cell));
      const maxR = Math.min(Math.ceil(h / cell), Math.ceil((fy + radius) / cell));

      ctx.font = `700 ${Math.round(cell * 1.12)}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      frameTick += 1;

      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const cx = c * cell + cell / 2;
          const cy = r * cell + cell / 2;
          const dx = cx - fx;
          const dy = cy - fy;
          const dist = Math.hypot(dx, dy);
          if (dist > radius || dist < 1) continue;
          const falloff = 1 - dist / radius;
          // Erase underlying cell gently so parted characters feel alive
          ctx.fillStyle = `rgba(4,4,8,${(falloff * 0.85).toFixed(2)})`;
          ctx.fillRect(cx - cell * 0.48, cy - cell * 0.48, cell * 0.96, cell * 0.96);
          const push = falloff * falloff * 14;
          const nx = cx + (dx / dist) * push;
          const ny = cy + (dy / dist) * push;
          const gi = Math.abs(c * 7 + r * 13 + Math.floor(frameTick / 2)) % glyphs.length;
          ctx.fillStyle = falloff > 0.62 ? "#ffffff" : falloff > 0.34 ? accentA : accentB;
          ctx.globalAlpha = 0.42 + falloff * 0.56;
          ctx.fillText(glyphs[gi], nx, ny);
        }
      }
      ctx.globalAlpha = 1;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (mode !== "ascii" || reduced) return;
      pointerX = e.clientX;
      pointerY = e.clientY;
      if (!rafId) rafId = window.requestAnimationFrame(paintInteractiveAscii);
    };
    const onPointerLeave = () => {
      if (mode !== "ascii" || reduced) return;
      pointerX = -9999;
      pointerY = -9999;
      if (!rafId) rafId = window.requestAnimationFrame(paintInteractiveAscii);
    };

    if (mode === "ascii" && !reduced) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      window.addEventListener("pointerleave", onPointerLeave, { passive: true });
    }

    return () => {
      alive = false;
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [src, mode, accentA, accentB, title, artist]);

  return (
    <canvas
      ref={ref}
      className={`fx-layer stage-art-canvas ${className}`.trim()}
      data-cover-mode={mode}
      style={{ opacity }}
      aria-hidden="true"
    />
  );
}
