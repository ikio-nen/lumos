// Live-preview Style Browser inspired by modern lyric style pickers (reference study).
// Lets users preview every lyric style on a mini stage with prev/next arrows, pin, and tiles.
import { useState, type CSSProperties } from "react";
import { Lyrics } from "./Lyrics";
import type { Line } from "../lib/lrc";
import type { FontPack, LyricStyle } from "../types";

export type StyleMeta = { id: LyricStyle; label: string; desc: string };

const SAMPLE_LINES: Line[] = [
  {
    t: 0,
    text: "gold on the water",
    words: [
      { t: 0, text: "gold" },
      { t: 0.4, text: "on" },
      { t: 0.7, text: "the" },
      { t: 1.0, text: "water" },
    ],
  },
  {
    t: 2,
    text: "lights stay soft around the room",
    words: [
      { t: 2, text: "lights" },
      { t: 2.3, text: "stay" },
      { t: 2.6, text: "soft" },
      { t: 2.9, text: "around" },
      { t: 3.3, text: "the" },
      { t: 3.6, text: "room" },
    ],
  },
  { t: 4, text: "every word lands right on time" },
];

export function StyleBrowser({
  options,
  selected,
  fontPack,
  lines,
  accentA,
  accentB,
  artUrl,
  onSelect,
}: {
  options: StyleMeta[];
  selected: LyricStyle;
  fontPack: FontPack;
  lines: Line[];
  accentA: string;
  accentB: string;
  artUrl: string | null;
  onSelect: (style: LyricStyle) => void;
}) {
  const [previewIdx, setPreviewIdx] = useState(() =>
    Math.max(0, options.findIndex((o) => o.id === selected)),
  );
  const [pinned, setPinned] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("lumos:pinnedStyles");
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const current = options[previewIdx] ?? options[0];
  const isPinned = pinned.includes(current.id);
  const previewLines = lines.length > 0 ? lines.slice(0, 4) : SAMPLE_LINES;

  const togglePin = () => {
    const next = isPinned ? pinned.filter((x) => x !== current.id) : [...pinned, current.id];
    setPinned(next);
    try {
      localStorage.setItem("lumos:pinnedStyles", JSON.stringify(next));
    } catch {}
  };

  const step = (delta: number) => {
    setPreviewIdx((i) => (i + delta + options.length) % options.length);
  };

  const stageStyle = {
    background: artUrl
      ? `linear-gradient(180deg, rgba(10,10,14,0.45), rgba(8,8,12,0.88)), url("${artUrl}") center/cover`
      : `radial-gradient(80% 75% at 25% 20%, color-mix(in srgb, ${accentA} 32%, transparent), transparent 65%), radial-gradient(70% 70% at 80% 80%, color-mix(in srgb, ${accentB} 28%, transparent), transparent 65%), #0c0c10`,
  } as CSSProperties;

  return (
    <div className="style-browser">
      <div className="sb-stage" style={stageStyle}>
        <button type="button" className="sb-arrow left" aria-label="Previous style" onClick={() => step(-1)}>
          ‹
        </button>
        <div className="sb-preview-inner">
          {current.id === "off" ? (
            <div className="sb-glow-only">Glow only · no lyrics</div>
          ) : (
            <Lyrics
              lines={previewLines}
              index={Math.min(1, previewLines.length - 1)}
              sung={3}
              style={current.id}
              fontPack={fontPack}
              scale={0.42}
              position="center"
              accent={accentA}
            />
          )}
        </div>
        <button type="button" className="sb-arrow right" aria-label="Next style" onClick={() => step(1)}>
          ›
        </button>
      </div>

      <div className="sb-meta-bar">
        <div>
          <strong>{current.label}</strong>
          <span className="sb-desc">{current.desc}</span>
        </div>
        <div className="sb-actions">
          <button
            type="button"
            className={`d-chip${isPinned ? " active" : ""}`}
            onClick={togglePin}
            title="Pin style"
          >
            {isPinned ? "★ pinned" : "☆ pin"}
          </button>
          <button
            type="button"
            className={`d-btn${selected === current.id ? "" : " primary"}`}
            style={{ height: 30, padding: "0 14px" }}
            onClick={() => onSelect(current.id)}
          >
            {selected === current.id ? "selected" : "select"}
          </button>
        </div>
      </div>

      <div className="sb-strip" role="tablist" aria-label="All lyric styles">
        {options.map((opt, i) => (
          <button
            key={opt.id}
            type="button"
            className={`sb-tile${previewIdx === i ? " previewing" : ""}${selected === opt.id ? " active" : ""}`}
            onClick={() => {
              setPreviewIdx(i);
              onSelect(opt.id);
            }}
          >
            <span className="sb-tile-name">
              {pinned.includes(opt.id) ? "★ " : ""}
              {opt.label}
            </span>
            <span className="sb-tile-desc">{opt.desc}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
