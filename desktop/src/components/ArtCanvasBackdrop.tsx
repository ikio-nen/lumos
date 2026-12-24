// Original 2D-canvas album art backdrop renderers: halftone dot-matrix & ASCII code grid.
// Zero external dependencies; renders once per track/resize for tiny CPU usage.
import { useEffect, useRef } from "react";

export function ArtCanvasBackdrop({
  src,
  mode,
  accentA,
  accentB,
}: {
  src: string;
  mode: "halftone" | "ascii";
  accentA: string;
  accentB: string;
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
      const cell = mode === "halftone" ? 11 : 10;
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

      if (mode === "halftone") {
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const i = (y * cols + x) * 4;
            const r = px[i], g = px[i + 1], b = px[i + 2];
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            if (lum < 0.06) continue;
            const rad = Math.max(0.8, lum * (cell * 0.44));
            // Slightly blend pixel colour toward soft light so it stays crisp and atmospheric.
            const mr = Math.round(r * 0.72 + 235 * 0.28);
            const mg = Math.round(g * 0.72 + 235 * 0.28);
            const mb = Math.round(b * 0.72 + 242 * 0.28);
            ctx.fillStyle = `rgba(${mr},${mg},${mb},${(0.28 + lum * 0.62).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(x * cell + cell / 2, y * cell + cell / 2, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        const glyphs = " .:-=+*#%@/<>{}";
        ctx.font = `600 ${Math.round(cell * 1.05)}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const i = (y * cols + x) * 4;
            const r = px[i], g = px[i + 1], b = px[i + 2];
            const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
            if (lum < 0.05) continue;
            const gi = Math.min(glyphs.length - 1, Math.floor(lum * (glyphs.length - 1)));
            const ch = glyphs[gi];
            const useAccent = (x + y * 3) % 17 === 0;
            ctx.fillStyle = useAccent
              ? accentA
              : (x * 7 + y) % 23 === 0
                ? accentB
                : `rgba(${Math.round(r * 0.78 + 56)},${Math.round(g * 0.78 + 56)},${Math.round(b * 0.78 + 64)},${(0.32 + lum * 0.58).toFixed(2)})`;
            ctx.fillText(ch, x * cell + cell / 2, y * cell + cell / 2);
          }
        }
      }
    };

    img.onload = render;
    img.src = src;
    window.addEventListener("resize", render);
    return () => {
      alive = false;
      window.removeEventListener("resize", render);
    };
  }, [src, mode, accentA, accentB]);

  return <canvas ref={ref} className="fx-layer stage-art-canvas" aria-hidden="true" />;
}
