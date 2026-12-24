// Original 2D-canvas album art backdrop renderers: halftone dot-matrix & ASCII code grid.
// Zero external dependencies; renders once per track/resize for tiny CPU usage.
import { useEffect, useRef } from "react";

export function ArtCanvasBackdrop({
  src,
  mode,
  accentA,
  accentB,
  opacity = 0.78,
}: {
  src: string;
  mode: "halftone" | "ascii";
  accentA: string;
  accentB: string;
  opacity?: number;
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
      const cell = mode === "halftone" ? 12 : 11;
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

      if (mode === "halftone") {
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
  }, [src, mode, accentA, accentB]);

  return (
    <canvas
      ref={ref}
      className="fx-layer stage-art-canvas"
      style={{ opacity }}
      aria-hidden="true"
    />
  );
}
