// Live mini stage preview: renders the real selected glow mode with gentle simulated motion
// so users see lighting move immediately even when music is paused.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { lyricColorClass, lyricColorVars } from "../lib/colors";
import { withWords } from "../lib/lrc";
import type { AppSettings } from "../types";
import { Glow } from "./Glow";
import { Lyrics } from "./Lyrics";

const SAMPLE = withWords([
  { t: 0, text: "Gold on the water" },
  { t: 2, text: "Lights stay soft around the room" },
  { t: 5, text: "Every word lands on time" },
  { t: 8, text: "Sing it back to me" },
]);
const WORDS = SAMPLE.flatMap((line, index) => line.text.split(" ").map((_, i) => ({ index, sung: i + 1 })));

export function Preview({
  settings,
  glowColors,
  artUrl,
  genre = null,
}: {
  settings: AppSettings;
  glowColors: string[];
  artUrl?: string | null;
  genre?: string | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(6);

  useEffect(() => {
    if (settings.reduceMotion) return;
    const timer = window.setInterval(() => setStep((n) => (n + 1) % WORDS.length), 520);
    return () => window.clearInterval(timer);
  }, [settings.reduceMotion]);

  useEffect(() => {
    const el = ref.current;
    if (!el || settings.reduceMotion) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      if (document.hidden) {
        raf = 0;
        return;
      }
      const t = ((now - start) / 1000) * Math.max(0.4, settings.motionSpeed);
      const beat = Math.pow(Math.max(0, Math.sin(t * 3.1)), 6);
      const bass = 0.35 + 0.55 * beat;
      const mid = 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.9 + 0.7));
      const treble = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * 4.3 + 1.4));
      el.style.setProperty("--lvl", Math.min(1, bass * settings.beatReact).toFixed(3));
      el.style.setProperty("--bass", Math.min(1, bass * settings.beatReact).toFixed(3));
      el.style.setProperty("--mid", Math.min(1, mid * settings.beatReact).toFixed(3));
      el.style.setProperty("--treble", Math.min(1, treble * settings.beatReact).toFixed(3));
      el.style.setProperty("--beat", Math.min(1, beat * settings.beatReact).toFixed(3));
      raf = requestAnimationFrame(tick);
    };
    const onVis = () => {
      if (!document.hidden && !raf) raf = requestAnimationFrame(tick);
    };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [settings.reduceMotion, settings.motionSpeed, settings.beatReact]);

  const { index, sung } = WORDS[step];
  const style = {
    ...lyricColorVars(settings, glowColors, index),
    "--glow": settings.opacity,
    "--glow-size": `${settings.glowSize * 3}px`,
  } as CSSProperties;

  return (
    <div ref={ref} className={`preview ${lyricColorClass(settings)}`} style={style} aria-hidden="true">
      <Glow
        colors={glowColors}
        size={settings.glowSize}
        power={settings.glowPower}
        opacity={Math.min(1, settings.opacity * 1.1)}
        edgeBarOpacity={settings.edgeBarOpacity}
        restOpacity={1}
        lowGpu={settings.gameModeLowGpu}
        reduceMotion={settings.reduceMotion}
        rotate={settings.rotateGlow}
        mode={settings.glowMode}
        motionSpeed={settings.motionSpeed}
        spread={settings.glowSpread}
        beatReact={settings.beatReact}
        cornerGlow={settings.cornerGlow}
      />
      <div className="preview-inner">
        {settings.lyricStyle === "off" ? (
          <p>Glow only, no lyrics</p>
        ) : (
          <Lyrics
            lines={SAMPLE}
            index={index}
            sung={sung}
            style={settings.lyricStyle}
            fontPack={settings.fontPack}
            genre={genre}
            scale={(settings.lyricStyle === "sing" ? 0.62 : 0.44) * settings.lyricSize}
            position={settings.lyricPosition}
            offsetX={settings.lyricOffsetX * 0.4}
            offsetY={settings.lyricOffsetY * 0.4}
            accent={settings.matchCoverColors ? glowColors[0] : settings.lyricColorHighlight}
            accentSecondary={settings.matchCoverColors ? (glowColors[1] ?? glowColors[0]) : settings.lyricColorSecondary}
            title="Gold on the Water"
            artist="Lumos Preview"
            artUrl={artUrl ?? null}
            playing={!settings.reduceMotion}
            align={settings.lyricAlign}
            mixMode={settings.mixMode}
          />
        )}
      </div>
    </div>
  );
}
