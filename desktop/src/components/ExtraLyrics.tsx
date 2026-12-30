// Original Lumos extra lyric styles: Visual/Fisheye, Magnetic Rose, Record, Wall, Butter, Codestyle.
// Zero external dependencies; static/graceful under prefers-reduced-motion; dir="auto" for RTL safety.
import { useMemo, useState, type CSSProperties, type PointerEvent } from "react";
import type { Line } from "../lib/lrc";
import { matchWordIcon, type WordIconSpec } from "../lib/wordIcons";

function InlineIcon({ spec, active }: { spec: WordIconSpec; active: boolean }) {
  return (
    <svg
      className={`xl-word-icon${active ? " is-active" : ""}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke={spec.color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {spec.paths.map((d, i) => (
        <path key={i} d={d} fill={spec.id === "star" || spec.id === "heart" || spec.id === "moon" ? spec.color : "none"} fillOpacity={0.22} />
      ))}
    </svg>
  );
}

function splitWords(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

export function ExtraLyrics({
  style,
  lines,
  index,
  sung,
  accent,
  accentSecondary,
  artUrl,
  playing,
  scale,
}: {
  style: "visual" | "magnetic-rose" | "record" | "wall" | "butter" | "codestyle";
  lines: Line[];
  index: number;
  sung: number;
  accent: string;
  accentSecondary: string;
  artUrl?: string | null;
  playing: boolean;
  scale: number;
}) {
  const [pointer, setPointer] = useState({ x: 0.5, y: 0.5, active: false });
  const current = index >= 0 ? lines[index] : undefined;
  const prev = index > 0 ? lines[index - 1] : undefined;
  const next = index >= 0 && index + 1 < lines.length ? lines[index + 1] : undefined;
  const words = useMemo(() => (current ? splitWords(current.text) : []), [current]);
  const activeWord = Math.min(Math.max(0, words.length - 1), Math.floor(Math.max(0, sung)));

  const roseDots = useMemo(() => {
    const pts: { x: number; y: number; r: number; petal: number }[] = [];
    for (let i = 0; i < 160; i++) {
      const t = (i / 160) * Math.PI * 10;
      const r = 18 + 92 * Math.abs(Math.sin(2.5 * t)) * (0.45 + 0.55 * (i / 160));
      pts.push({
        x: 150 + Math.cos(t) * r,
        y: 150 + Math.sin(t) * r,
        r: 1.4 + (i % 5) * 0.45,
        petal: i % 5,
      });
    }
    return pts;
  }, []);

  const recordDots = useMemo(() => {
    const pts: { x: number; y: number; r: number }[] = [];
    for (let ring = 28; ring <= 118; ring += 12) {
      const count = Math.round(ring * 0.42);
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2;
        pts.push({ x: 130 + Math.cos(a) * ring, y: 130 + Math.sin(a) * ring, r: ring > 90 ? 1.8 : 1.3 });
      }
    }
    return pts;
  }, []);

  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (style !== "magnetic-rose") return;
    const rect = e.currentTarget.getBoundingClientRect();
    setPointer({
      x: (e.clientX - rect.left) / Math.max(1, rect.width),
      y: (e.clientY - rect.top) / Math.max(1, rect.height),
      active: true,
    });
  };

  if (!current) return null;

  const vars = {
    "--xl-accent": accent,
    "--xl-accent2": accentSecondary,
    "--xl-scale": String(scale),
  } as CSSProperties;

  if (style === "visual") {
    return (
      <div className="xl-stage xl-visual" style={vars} key={index}>
        {prev && (
          <div className="xl-side-line is-prev" dir="auto">
            {prev.text}
          </div>
        )}
        <div className="xl-visual-stack" dir="auto">
          {words.map((w, i) => {
            const icon = matchWordIcon(w);
            const state = i < activeWord ? "past" : i === activeWord ? "now" : "next";
            return (
              <span key={`${index}-${i}`} className={`xl-vis-word is-${state}`}>
                {icon && <InlineIcon spec={icon} active={state === "now"} />}
                <span>{w}</span>
              </span>
            );
          })}
        </div>
        {next && (
          <div className="xl-side-line is-next" dir="auto">
            {next.text}
          </div>
        )}
      </div>
    );
  }

  if (style === "magnetic-rose") {
    return (
      <div
        className="xl-stage xl-rose"
        style={vars}
        onPointerMove={onMove}
        onPointerLeave={() => setPointer((p) => ({ ...p, active: false }))}
      >
        <svg className={`xl-rose-svg${playing ? " is-playing" : ""}`} viewBox="0 0 300 300" aria-hidden="true">
          {roseDots.map((d, i) => (
            <circle
              key={i}
              cx={d.x}
              cy={d.y}
              r={d.r}
              fill={d.petal % 2 === 0 ? accent : accentSecondary}
              fillOpacity={0.35 + (d.petal / 10)}
            />
          ))}
        </svg>
        <div className="xl-rose-line" dir="auto" key={index}>
          {words.map((w, i) => {
            const frac = words.length > 1 ? i / (words.length - 1) : 0.5;
            const dx = pointer.active ? (frac - pointer.x) : 0;
            const repel = pointer.active && Math.abs(dx) < 0.28 ? Math.sign(dx || 1) * (1 - Math.abs(dx) / 0.28) * 18 : 0;
            const state = i < activeWord ? "past" : i === activeWord ? "now" : "next";
            return (
              <span
                key={`${index}-${i}`}
                className={`xl-rose-word is-${state}`}
                style={{ transform: `translate3d(${repel.toFixed(1)}px, 0, 0)` }}
              >
                {w}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  if (style === "record") {
    return (
      <div className="xl-stage xl-record" style={vars}>
        <div className={`xl-record-disc${playing ? " is-playing" : ""}`} aria-hidden="true">
          <svg viewBox="0 0 260 260">
            {recordDots.map((d, i) => (
              <circle key={i} cx={d.x} cy={d.y} r={d.r} fill={i % 9 === 0 ? accent : "rgba(255,255,255,0.45)"} />
            ))}
          </svg>
          {artUrl ? (
            <img className="xl-record-art" src={artUrl} alt="" />
          ) : (
            <span className="xl-record-art is-fallback" />
          )}
        </div>
        <div className="xl-record-copy" dir="auto" key={index}>
          {prev && <div className="xl-side-line is-prev">{prev.text}</div>}
          <div className="xl-main-line">
            {words.map((w, i) => (
              <span key={i} className={`xl-word is-${i < activeWord ? "past" : i === activeWord ? "now" : "next"}`}>
                {w}
              </span>
            ))}
          </div>
          {next && <div className="xl-side-line is-next">{next.text}</div>}
        </div>
      </div>
    );
  }

  if (style === "wall") {
    const start = Math.max(0, index - 3);
    const slice = lines.slice(start, start + 7);
    return (
      <div className="xl-stage xl-wall" style={vars}>
        {slice.map((line, off) => {
          const lineIdx = start + off;
          const isNow = lineIdx === index;
          const dist = Math.abs(lineIdx - index);
          const lWords = splitWords(line.text);
          return (
            <div
              key={lineIdx}
              dir="auto"
              className={`xl-wall-row${isNow ? " is-now" : ""}`}
              style={{ opacity: isNow ? 1 : Math.max(0.16, 0.56 - dist * 0.14) }}
            >
              {isNow
                ? lWords.map((w, wi) => (
                    <span
                      key={wi}
                      className={`xl-wall-word is-${wi < activeWord ? "past" : wi === activeWord ? "now" : "next"}`}
                    >
                      {w}
                    </span>
                  ))
                : line.text}
            </div>
          );
        })}
      </div>
    );
  }

  if (style === "butter") {
    return (
      <div className="xl-stage xl-butter" style={vars} key={index}>
        {prev && (
          <div className="xl-side-line is-prev" dir="auto">
            {prev.text}
          </div>
        )}
        <div className="xl-butter-line" dir="auto">
          {words.map((w, i) => {
            const icon = matchWordIcon(w);
            const state = i < activeWord ? "past" : i === activeWord ? "now" : "next";
            return (
              <span key={i} className={`xl-butter-word is-${state}`}>
                {icon && <InlineIcon spec={icon} active={state === "now"} />}
                <span>{w}</span>
              </span>
            );
          })}
        </div>
        {next && (
          <div className="xl-side-line is-next" dir="auto">
            {next.text}
          </div>
        )}
      </div>
    );
  }

  // codestyle: typed monospace lyric lines with blinking red cursor.
  const shownWords = words.slice(0, Math.min(words.length, activeWord + 1));
  const pendingWords = words.slice(activeWord + 1);
  return (
    <div className="xl-stage xl-code" style={vars} key={index}>
      <div className="xl-code-chrome" aria-hidden="true">
        <span className="xl-code-fn">const</span> lyricLine<span className="xl-code-op"> =</span>{" "}
        <span className="xl-code-str">line[{String(index + 1).padStart(2, "0")}]</span>;
      </div>
      <div className="xl-code-body" dir="auto">
        {prev && <div className="xl-code-comment">// {prev.text}</div>}
        <div className="xl-code-active">
          <span className="xl-code-gutter">{String(index + 1).padStart(2, "0")}</span>
          <span className="xl-code-typed">
            {shownWords.join(" ")}
            <i className="xl-code-cursor" aria-hidden="true" />
          </span>
          {pendingWords.length > 0 && <span className="xl-code-ghost"> {pendingWords.join(" ")}</span>}
        </div>
        {next && <div className="xl-code-next">{"   "}{next.text}</div>}
      </div>
    </div>
  );
}
