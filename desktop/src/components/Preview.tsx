// Live mini stage preview: renders the real selected glow mode with gentle simulated motion
// so users see lighting move immediately even when music is paused.
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { lyricColorClass, lyricColorVars } from "../lib/colors";
import { everyFrame, setFrameVar } from "../lib/frames";
import { withWords } from "../lib/lrc";
import { GLOW_MODES, STYLES } from "../lib/options";
import { PLATFORM } from "../lib/platform";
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

/** On Linux the preview costs real CPU, so it holds still while another window is in use. */
const resting = () => PLATFORM === "linux" && !document.hasFocus();

export function Preview({
  settings,
  glowColors,
  artUrl,
  genre = null,
  overlayShown,
}: {
  settings: AppSettings;
  glowColors: string[];
  artUrl?: string | null;
  genre?: string | null;
  overlayShown?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(6);

  useEffect(() => {
    if (settings.reduceMotion) return;
    const timer = window.setInterval(() => resting() || setStep((n) => (n + 1) % WORDS.length), 520);
    return () => window.clearInterval(timer);
  }, [settings.reduceMotion]);

  useEffect(() => {
    const el = ref.current;
    if (!el || settings.reduceMotion) return;
    const start = performance.now();
    return everyFrame((now) => {
      if (resting()) return;
      const t = ((now - start) / 1000) * Math.max(0.4, settings.motionSpeed);
      const beat = Math.pow(Math.max(0, Math.sin(t * 3.1)), 6);
      const bass = 0.35 + 0.55 * beat;
      const mid = 0.3 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.9 + 0.7));
      const treble = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(t * 4.3 + 1.4));
      setFrameVar(el, "--lvl", Math.min(1, bass * settings.beatReact));
      setFrameVar(el, "--bass", Math.min(1, bass * settings.beatReact));
      setFrameVar(el, "--mid", Math.min(1, mid * settings.beatReact));
      setFrameVar(el, "--treble", Math.min(1, treble * settings.beatReact));
      setFrameVar(el, "--beat", Math.min(1, beat * settings.beatReact));
    });
  }, [settings.reduceMotion, settings.motionSpeed, settings.beatReact]);

  const { index, sung } = WORDS[step];
  const style = {
    ...lyricColorVars(settings, glowColors, index),
    "--glow": settings.opacity,
    "--glow-size": `${settings.glowSize * 3}px`,
  } as CSSProperties;

  const styleLabel = STYLES.find((s) => s.id === settings.lyricStyle)?.label ?? settings.lyricStyle;
  const glowLabel = GLOW_MODES.find((m) => m.id === settings.glowMode)?.label ?? settings.glowMode;

  return (
    <div ref={ref} className={`preview ${lyricColorClass(settings)}`} style={style} aria-hidden="true">
      <div className="preview-hud">
        <span className="preview-pill">
          {styleLabel} · {glowLabel}
          {settings.mixMode && settings.lyricStyle !== "off" ? " · Mix" : ""}
        </span>
        {overlayShown !== undefined && (
          <span className={`preview-pill${overlayShown ? " is-live" : ""}`}>
            <i className="preview-dot" />
            {overlayShown ? "Overlay on" : "Overlay off"}
          </span>
        )}
      </div>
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
        rests={resting}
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
