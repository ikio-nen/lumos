// Live ephemeral waveform & 3-band beat meter for tuning Beat reactivity (zero audio saved).
import { useEffect, useRef, useState, type RefObject } from "react";
import type { AudioBands } from "../types";

export function WaveformMeter({
  audioBandsRef,
  accent = "#b06cd9",
  accent2 = "#569ed6",
  active = true,
}: {
  audioBandsRef: RefObject<AudioBands>;
  accent?: string;
  accent2?: string;
  active?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [bpm, setBpm] = useState(0);
  const [beatFlash, setBeatFlash] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let lastBpm = -1;
    let lastFlash = false;

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(120, Math.round(rect.width));
      const h = Math.max(44, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const b = audioBandsRef.current;
      const wave = b?.waveform ?? [];
      const bass = b?.bass ?? 0;
      const mid = b?.mid ?? 0;
      const treble = b?.treble ?? 0;
      const beat = b?.beat ?? 0;
      const curBpm = Math.round(b?.bpm ?? 0);
      if (curBpm !== lastBpm) {
        lastBpm = curBpm;
        setBpm(curBpm);
      }
      const isHit = beat >= 0.52;
      if (isHit !== lastFlash) {
        lastFlash = isHit;
        setBeatFlash(isHit);
      }

      // Subtle horizontal center line
      ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w - 64, h / 2);
      ctx.stroke();

      // Oscilloscope waveform on the left
      const waveW = w - 74;
      const midY = h / 2;
      const amp = h * 0.42;
      const grad = ctx.createLinearGradient(0, 0, waveW, 0);
      grad.addColorStop(0, accent);
      grad.addColorStop(1, accent2);
      ctx.strokeStyle = grad;
      ctx.lineWidth = isHit ? 2.4 : 1.7;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      const count = wave.length > 1 ? wave.length : 32;
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1)) * waveW;
        const sample = wave.length > 1 ? wave[i] : 0;
        const y = midY - sample * amp * (active ? 1 : 0.3);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Beat kick aura along left edge when a kick triggers (rgba works on all WebView2 versions).
      if (beat > 0.15) {
        const clean = accent.replace("#", "").trim();
        const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
        const r = /^[0-9a-fA-F]{6}$/.test(full) ? parseInt(full.slice(0, 2), 16) : 176;
        const g = /^[0-9a-fA-F]{6}$/.test(full) ? parseInt(full.slice(2, 4), 16) : 108;
        const bl = /^[0-9a-fA-F]{6}$/.test(full) ? parseInt(full.slice(4, 6), 16) : 217;
        ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${(beat * 0.28).toFixed(3)})`;
        ctx.fillRect(0, 0, waveW, h);
      }

      // 3-band compact bars on the right (Bass / Mid / Treble)
      const bars = [
        { v: bass, col: accent },
        { v: mid, col: accent2 },
        { v: treble, col: "#e8e4ef" },
      ];
      const barBaseX = w - 54;
      const barW = 12;
      const gap = 6;
      const maxBarH = h - 10;
      bars.forEach((bar, i) => {
        const x = barBaseX + i * (barW + gap);
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        ctx.beginPath();
        ctx.roundRect(x, 5, barW, maxBarH, 4);
        ctx.fill();
        const bh = Math.max(3, Math.min(maxBarH, bar.v * maxBarH));
        ctx.fillStyle = bar.col;
        ctx.beginPath();
        ctx.roundRect(x, 5 + (maxBarH - bh), barW, bh, 4);
        ctx.fill();
      });

      if (active && !document.hidden) {
        raf = requestAnimationFrame(draw);
      }
    };

    const onVis = () => {
      if (!document.hidden && active && !raf) raf = requestAnimationFrame(draw);
    };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [audioBandsRef, accent, accent2, active]);

  return (
    <div className={`wave-meter${beatFlash ? " is-beat" : ""}`} aria-label="Live audio waveform and beat meter">
      <div className="wave-head">
        <span className="wave-title">
          <i className={`wave-beat-dot${beatFlash ? " on" : ""}`} aria-hidden="true" />
          Live waveform &amp; beat sync
        </span>
        <span className="wave-meta">
          {bpm > 0 ? `${bpm} BPM` : "Listening…"} · in memory only
        </span>
      </div>
      <canvas ref={canvasRef} className="wave-canvas" />
      <div className="wave-legend" aria-hidden="true">
        <span>Sub-bass 145Hz · Mid · Treble</span>
        <span>B / M / T</span>
      </div>
    </div>
  );
}
