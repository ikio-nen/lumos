// A small stand-in for the screen: shows the chosen style, colours and glow on sample lyrics.
import { useEffect, useState, type CSSProperties } from "react";
import { lyricColorClass, lyricColorVars } from "../lib/colors";
import { withWords } from "../lib/lrc";
import type { AppSettings } from "../types";
import { Lyrics } from "./Lyrics";

const SAMPLE = withWords([
  { t: 0, text: "Gold on the water" },
  { t: 2, text: "Lights stay soft around the room" },
  { t: 5, text: "Every word lands on time" },
  { t: 8, text: "Sing it back to me" },
]);
const WORDS = SAMPLE.flatMap((line, index) => line.text.split(" ").map((_, i) => ({ index, sung: i + 1 })));

export function Preview({ settings, glowColors }: { settings: AppSettings; glowColors: string[] }) {
  const [step, setStep] = useState(6);
  useEffect(() => {
    if (settings.reduceMotion) return;
    const timer = window.setInterval(() => setStep((n) => (n + 1) % WORDS.length), 520);
    return () => window.clearInterval(timer);
  }, [settings.reduceMotion]);

  const { index, sung } = WORDS[step];
  const style = {
    ...lyricColorVars(settings, glowColors, index),
    "--glow": settings.opacity,
    "--glow-size": `${settings.glowSize * 3}px`,
  } as CSSProperties;
  return (
    <div className={`preview ${lyricColorClass(settings)}`} style={style} aria-hidden="true">
      {settings.lyricStyle === "off" ? (
        <p>Glow only, no lyrics</p>
      ) : (
        <Lyrics
          lines={SAMPLE}
          index={index}
          sung={sung}
          style={settings.lyricStyle}
          fontPack={settings.fontPack}
          scale={(settings.lyricStyle === "sing" ? 0.6 : 0.42) * settings.lyricSize}
          position={settings.lyricPosition}
          accent={settings.matchCoverColors ? glowColors[0] : settings.lyricColorHighlight}
        />
      )}
    </div>
  );
}
