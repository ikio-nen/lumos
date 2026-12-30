// Original 2D-canvas album art backdrop renderers: halftone dot-matrix & ASCII code grid.
// Zero external dependencies; renders once per track/resize for tiny CPU usage.
import { useEffect, useRef } from "react";

export function ArtCanvasBackdrop({
  src,
  mode,
  accentA,
  accentB,
  opacity = 0.78,
  title = "",
  artist = "",
}: {
  src: string;
  mode: "halftone" | "ascii" | "headliner" | "stitch";
  accentA: string;
  accentB: string;
  opacity?: number;
  title?: string;
  artist?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let alive = true;
    const img = new Image();
    img.crossOrigin = "anonymous";

    const render = () => {
      if (!alive || !img.complete || !img.naturalWidth) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Cover-fit image onto a tiny offscreen canvas to sample luminance + colour.
      const cell = mode === "halftone" ? 12 : mode === "stitch" ? 14 : 11;
      const cols = Math.max(1, Math.ceil(w / cell));
      const rows = Math.max(1, Math.ceil(h / cell));

      const off = document.createElement("canvas");
      off.width = cols;
      off.height = rows;
      const og = off.getContext("2d", { willReadFrequently: true });
      if (!og) return;

      const imgRatio = img.naturalWidth / img.naturalHeight;
      const screenRatio = cols / rows;
      let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight;
      if (imgRatio > screenRatio) {
        sw = img.naturalHeight * screenRatio;
        sx = (img.naturalWidth - sw) / 2;
      } else {
        sh = img.naturalWidth / screenRatio;
        sy = (img.naturalHeight - sh) * 0.25;
      }
      og.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);

      let px: Uint8ClampedArray;
      try {
        px = og.getImageData(0, 0, cols, rows).data;
      } catch {
        return;
      }

      ctx.fillStyle = "#040407";
      ctx.fillRect(0, 0, w, h);

      // Deterministic pseudo-random per cell so artwork feels organic without flickering.
      const rand = (x: number, y: number) => {
        const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
        return n - Math.floor(n);
      };

      if (mode === "headliner") {
        // Editorial poster treatment: full cover dimmed softly + repeating bold track title behind lyrics.
        ctx.save();
        ctx.globalAlpha = 0.72;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
        ctx.restore();
        const shade = ctx.createLinearGradient(0, 0, 0, h);
        shade.addColorStop(0, "rgba(4,4,8,0.45)");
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
          const drift = ((row % 2 === 0 ? -0.18 : -0.45) * uw) + (rand(row, 3) - 0.5) * 40;
          ctx.fillStyle = row % 3 === 1 ? accentA : "rgba(255,255,255,0.16)";
          ctx.globalAlpha = row % 3 === 1 ? 0.18 : 0.14;
          for (let x = drift; x < w + uw; x += uw) {
            ctx.fillText(unit, x, y);
          }
          if (sub && row === 1) {
            ctx.font = `700 ${Math.max(12, Math.round(bandH * 0.14))}px "JetBrains Mono", monospace`;
            ctx.globalAlpha = 0.34;
            ctx.fillStyle = accentB;
            ctx.fillText(sub, 36, y + bandH * 0.48);
            ctx.font = `900 ${Math.round(bandH * 0.92)}px "Anton", "Bebas Neue", sans-serif`;
          }
        }
        ctx.restore();
      } else if (mode === "stitch") {
        // Woven cross-stitch tapestry: paired diagonal threads with subtle cloth grid underneath.
        ctx.lineCap = "round";
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const i = (y * cols + x) * 4;
            const r = px[i], g = px[i + 1], b = px[i + 2];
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
            ctx.lineWidth = Math.max(1.4, (cell * 0.16) * (0.75 + lum * 0.55));
            ctx.beginPath();
            ctx.moveTo(cx + pad, cy + pad);
            ctx.lineTo(cx + cell - pad, cy + cell - pad);
            ctx.stroke();

            ctx.strokeStyle = `rgba(${Math.min(255, mr + 24)},${Math.min(255, mg + 18)},${Math.min(255, mb + 22)},${(Math.min(0.96, 0.24 + lum * 0.6)).toFixed(2)})`;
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
            const r = px[i], g = px[i + 1], b = px[i + 2];
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            if (lum < 0.05) continue;
            const jitter = (rand(x, y) - 0.5) * 1.4;
            const rad = Math.max(1.0, lum * (cell * 0.48) * (0.86 + rand(y, x) * 0.26));
            // Boost saturation slightly so dots preserve the album art's mood.
            const mr = Math.min(255, Math.round(r * 0.84 + 240 * 0.16));
            const mg = Math.min(255, Math.round(g * 0.84 + 240 * 0.16));
            const mb = Math.min(255, Math.round(b * 0.84 + 248 * 0.16));
            ctx.fillStyle = `rgba(${mr},${mg},${mb},${(0.32 + lum * 0.64).toFixed(2)})`;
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
            const r = px[i], g = px[i + 1], b = px[i + 2];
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

      // Soft radial vignette so lyrics remain crisp in the center.
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.18, w * 0.5, h * 0.5, w * 0.72);
      vig.addColorStop(0, "rgba(4,4,8,0.16)");
      vig.addColorStop(1, "rgba(4,4,8,0.58)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    };

    img.onload = render;
    img.src = src;
    window.addEventListener("resize", render);
    return () => {
      alive = false;
      window.removeEventListener("resize", render);
    };
  }, [src, mode, accentA, accentB, title, artist]);

  return (
    <canvas
      ref={ref}
      className="fx-layer stage-art-canvas"
      style={{ opacity }}
      aria-hidden="true"
    />
  );
}
