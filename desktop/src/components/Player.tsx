// Song title, playback buttons and progress, used at the bottom of Controls and in full screen.
import { useEffect, useState, type CSSProperties } from "react";
import { clock } from "../lib/lrc";
import { Button } from "./ui";

export type Playback = {
  title: string;
  artist: string;
  art: string | null;
  playing: boolean;
  duration: number;
  /** Seconds into the song right now. */
  position: () => number;
  act: (action: "prev" | "toggle" | "next") => void;
  /** Only files played by Lumos itself can be moved. */
  seek?: (seconds: number) => void;
};

export function Cover({ art }: { art: string | null }) {
  return art ? <img className="pl-cover" src={art} alt="" /> : <span className="pl-cover" />;
}

export function PlayButtons({ player }: { player: Playback }) {
  const local = Boolean(player.seek);
  return (
    <div className="pl-buttons">
      <Button
        kind="quiet"
        icon="prev"
        disabled={!player.title}
        aria-label={local ? "Back 10 seconds" : "Previous song"}
        onClick={() => player.act("prev")}
      />
      <Button
        kind="primary"
        className="is-round"
        icon={player.playing ? "pause" : "play"}
        disabled={!player.title}
        aria-label={player.playing ? "Pause" : "Play"}
        onClick={() => player.act("toggle")}
      />
      <Button
        kind="quiet"
        icon="next"
        disabled={!player.title}
        aria-label={local ? "Forward 10 seconds" : "Next song"}
        onClick={() => player.act("next")}
      />
    </div>
  );
}

/** Keeps its own clock, so a passing second redraws this bar and nothing else. */
export function Progress({ player }: { player: Playback }) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!player.playing) return;
    const timer = window.setInterval(() => tick((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, [player.playing]);

  const { duration, seek } = player;
  const now = Math.min(player.position(), duration || Infinity);
  const fill = { "--fill": `${duration ? (now / duration) * 100 : 0}%` } as CSSProperties;
  return (
    <div className="pl-progress">
      <time>{clock(now)}</time>
      {seek ? (
        <input
          type="range"
          aria-label="Position in song"
          aria-valuetext={clock(now)}
          style={fill}
          min={0}
          max={duration || 1}
          step={1}
          value={now}
          onChange={(e) => {
            seek(Number(e.target.value));
            tick((n) => n + 1);
          }}
        />
      ) : (
        <span className="pl-track" style={fill} role="progressbar" aria-label="Position in song" aria-valuenow={Math.round(now)} aria-valuemax={Math.round(duration)} />
      )}
      <time>{duration ? clock(duration) : "--:--"}</time>
    </div>
  );
}

export function Timing({ offsetMs, onChange }: { offsetMs: number; onChange: (ms: number) => void }) {
  const shift = (ms: number) => onChange(Math.max(-5000, Math.min(5000, offsetMs + ms)));
  const text = `${offsetMs > 0 ? "+" : ""}${(offsetMs / 1000).toFixed(1)} s`;
  return (
    <div className="pl-timing" role="group" aria-label="Lyric timing">
      <Button onClick={() => shift(-500)}>Later</Button>
      <Button kind="quiet" disabled={!offsetMs} title="Reset timing" aria-label={`Reset timing, now ${text}`} onClick={() => onChange(0)}>
        {text}
      </Button>
      <Button onClick={() => shift(500)}>Earlier</Button>
    </div>
  );
}
