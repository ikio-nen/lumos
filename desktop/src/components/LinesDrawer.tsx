// Right-hand slide-over timestamped All Lines drawer: tap any line to jump playback immediately.
import { useEffect, useRef } from "react";
import type { Line } from "../lib/lrc";
import { Button } from "./ui";

function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function LinesDrawer({
  lines,
  index,
  canSeek = true,
  onSeek,
  onClose,
}: {
  lines: Line[];
  index: number;
  canSeek?: boolean;
  onSeek: (seconds: number) => void;
  onClose: () => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [index]);

  return (
    <aside className="lines-drawer" role="dialog" aria-label="All lyric lines">
      <div className="lines-drawer-head">
        <div>
          <h2>All lines</h2>
          <p>{lines.length > 0 ? (canSeek ? "Tap any line to jump playback" : "Synced lines for this track") : "No synced lines for this track"}</p>
        </div>
        <Button kind="quiet" icon="close" aria-label="Close all lines" onClick={onClose} />
      </div>
      <div className="lines-drawer-list">
        {lines.map((line, i) => {
          const isNow = i === index;
          return (
            <button
              key={`${line.t}-${i}`}
              ref={isNow ? activeRef : undefined}
              type="button"
              dir="auto"
              disabled={!canSeek}
              className={`lines-drawer-row${isNow ? " is-now" : i < index ? " is-past" : ""}`}
              onClick={() => onSeek(line.t)}
            >
              <span className="lines-drawer-time">{fmtTime(line.t)}</span>
              <span className="lines-drawer-text">{line.text || "♪"}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
