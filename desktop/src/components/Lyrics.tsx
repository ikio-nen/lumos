// Word-by-word synced lyrics overlay: Sing, Thread, Poster.
// Word lighting uses opacity, blur, and a spring scale — no hard gradient wipe.
// MIT License — Lumos Windows (derived from VedSoni-dev/backlit)
import type { CSSProperties } from "react";
import type { Line } from "../lib/lrc";
import type { FontPack, LyricPosition, LyricStyle } from "../types";

function resolveFontPack(style: LyricStyle, pack: FontPack): Exclude<FontPack, "auto"> {
  if (pack !== "auto") return pack;
  if (style === "poster") return "poster";
  if (style === "thread") return "mono";
  return "calm";
}

export function Lyrics({
  lines,
  index,
  sung,
  style,
  fontPack = "auto",
  scale,
  position,
  meta,
  accent,
}: {
  lines: Line[];
  index: number;
  sung: number;
  wordProgress?: number;
  style: LyricStyle;
  fontPack?: FontPack;
  scale: number;
  position: LyricPosition;
  meta?: string;
  accent?: string;
}) {
  if (style === "off" || !lines.length) return null;

  const posClass = `pos-${position}`;
  const fpClass = `fp-${resolveFontPack(style, fontPack)}`;
  const customStyle = {
    "--lyric-scale": scale,
    "--lyric-accent": accent ?? "#b06cd9",
  } as CSSProperties;

  // Sing — merged single focal line + quiet next line, reserved height (no layout jump).
  if (style === "sing") {
    const cur = index >= 0 ? lines[index] : null;
    const next = lines[index + 1];
    return (
      <div className={`stage-lyrics sing ${posClass} ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <div className="sing-slot">
          <p key={`s${index}`} className="sing-line line-in">
            {!cur ? (
              <span className="soon">{lines.find((l) => l.text)?.text}</span>
            ) : !cur.text ? (
              <Dots />
            ) : cur.words?.length ? (
              cur.words.map((w, j) => {
                const cls = j < sung - 1 ? "lw sung" : j === sung - 1 ? "lw now" : "lw";
                return (
                  <span key={j} data-text={w.text} className={cls}>
                    {w.text}
                  </span>
                );
              })
            ) : (
              <span className="lw sung">{cur.text}</span>
            )}
          </p>
        </div>
        <p key={`sn${index}`} className="sing-next">
          {cur && next?.text ? next.text : "\u00A0"}
        </p>
      </div>
    );
  }

  // Poster — stacked huge words (one or two per row), active word full white, others 30%.
  if (style === "poster") {
    const cur = index >= 0 ? lines[index] : null;
    const rawWords = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const rows: { text: string; startIdx: number }[] = [];
    for (let i = 0; i < rawWords.length; i += 2) {
      const pair = rawWords[i + 1] ? [rawWords[i], rawWords[i + 1]] : [rawWords[i]];
      rows.push({ text: pair.join(" "), startIdx: i });
    }
    return (
      <div className={`stage-lyrics poster ${posClass} ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <div key={`p${index}`} className="poster-stack line-in">
          {!cur ? (
            <span className="poster-word soon">{lines.find((l) => l.text)?.text}</span>
          ) : !cur.text ? (
            <Dots />
          ) : (
            rows.map((row, rIdx) => {
              const words = row.text.split(" ");
              return (
                <div key={rIdx} className="poster-row">
                  {words.map((word, wOffset) => {
                    const j = row.startIdx + wOffset;
                    const cls = cur.words?.length
                      ? j < sung - 1
                        ? "poster-word sung"
                        : j === sung - 1
                          ? "poster-word now"
                          : "poster-word"
                      : "poster-word sung";
                    return (
                      <span key={j} data-text={word} className={cls}>
                        {word}
                      </span>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // Monolith — rising multi-line kinetic wall where the active word pops bold/bright.
  if (style === "monolith") {
    const start = Math.max(0, index - 2);
    const slice = lines.slice(start, start + 6);
    return (
      <div className={`stage-lyrics monolith ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <div className="mono-wall">
          {slice.map((l, off) => {
            const absIdx = start + off;
            const isNow = absIdx === index;
            const isPast = absIdx < index;
            return (
              <div
                key={absIdx}
                className={`mono-row${isNow ? " is-now" : isPast ? " is-past" : " is-next"}`}
              >
                {!l.text ? (
                  isNow ? <Dots /> : null
                ) : isNow && l.words?.length ? (
                  l.words.map((w, j) => {
                    const cls = j < sung - 1 ? "lw sung" : j === sung - 1 ? "lw now" : "lw";
                    return (
                      <span key={j} data-text={w.text} className={cls}>
                        {w.text}
                      </span>
                    );
                  })
                ) : (
                  <span>{l.text}</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Constellation — words mapped as star nodes joined by thin SVG lines across the canvas.
  if (style === "constellation") {
    const cur = index >= 0 ? lines[index] : null;
    const rawWords = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const shown = rawWords.slice(0, 7);
    const anchors: [number, number][] = [
      [16, 62],
      [30, 42],
      [46, 56],
      [60, 32],
      [74, 48],
      [85, 28],
      [64, 68],
    ];
    const pts = shown.map((word, j) => {
      const [x, y] = anchors[j % anchors.length];
      return { word, x, y, j };
    });
    return (
      <div className={`stage-lyrics constellation ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        {!cur ? (
          <div className="const-empty">{lines.find((l) => l.text)?.text}</div>
        ) : !cur.text ? (
          <Dots />
        ) : (
          <div key={`c${index}`} className="const-field line-in">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="const-svg" aria-hidden="true">
              {pts.map((p, k) =>
                k === 0 ? null : (
                  <line
                    key={k}
                    x1={pts[k - 1].x}
                    y1={pts[k - 1].y}
                    x2={p.x}
                    y2={p.y}
                    stroke={k < sung ? "rgba(255,255,255,0.48)" : "rgba(255,255,255,0.16)"}
                    strokeWidth="0.22"
                  />
                ),
              )}
            </svg>
            {pts.map((p) => {
              const cls = cur.words?.length
                ? p.j < sung - 1
                  ? "sung"
                  : p.j === sung - 1
                    ? "now"
                    : "soon"
                : "sung";
              return (
                <div
                  key={p.j}
                  className={`const-node ${cls}`}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                >
                  <span className="const-star" aria-hidden="true" />
                  <span className="const-word" data-text={p.word}>
                    {p.word}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Stack — diagonal kinetic cascade with tilted contrast highlight cards on active/key words.
  if (style === "stack") {
    const cur = index >= 0 ? lines[index] : null;
    const rawWords = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const tilts = [-2.5, 1.8, -1.6, 2.2, -1.2, 1.5];
    return (
      <div className={`stage-lyrics stack ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <div key={`k${index}`} className="stack-list line-in">
          {!cur ? (
            <span className="stack-item soon">{lines.find((l) => l.text)?.text}</span>
          ) : !cur.text ? (
            <Dots />
          ) : (
            rawWords.slice(0, 6).map((w, j) => {
              const isNow = cur.words?.length ? j === sung - 1 : false;
              const isSung = cur.words?.length ? j < sung - 1 : true;
              const cardOn = isNow || (isSung && j % 2 === 1);
              return (
                <span
                  key={j}
                  className={`stack-item${isNow ? " now" : isSung ? " sung" : " soon"}${cardOn ? " is-card" : ""}`}
                  style={{
                    transform: `translateX(${(j - 1.5) * 14}px) rotate(${tilts[j % tilts.length]}deg)`,
                  }}
                >
                  {w}
                </span>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // Thread — left-aligned message thread anchored bottom-left above the taskbar.
  const shown: { l: Line; i: number }[] = [];
  for (let i = index; i >= 0 && shown.length < 5; i--) {
    if (lines[i].text || i === index) shown.unshift({ l: lines[i], i });
  }
  return (
    <div className={`stage-lyrics thread ${fpClass}`} style={customStyle}>
      {meta && <div className="chip">{meta}</div>}
      <div className="thread-list">
        {index < 0 && lines[0] && (
          <div className="t-wrap" data-age={2}>
            <div className="t-bubble waiting">
              <span>{lines.find((l) => l.text)?.text}</span>
            </div>
          </div>
        )}
        {shown.map(({ l, i }, k) => {
          const age = shown.length - 1 - k;
          return (
            <div key={i} className={`t-wrap${age === 0 ? " line-in" : ""}`} data-age={age}>
              <div className={`t-bubble${age === 0 ? " now" : ""}`}>
                {!l.text ? (
                  <Dots />
                ) : age === 0 && l.words?.length ? (
                  <span className="t-words">
                    {l.words.slice(0, Math.max(1, Math.min(l.words.length, sung))).map((w, j, arr) => (
                      <span
                        key={j}
                        data-text={w.text}
                        className={j === arr.length - 1 ? "lw now" : "lw sung"}
                      >
                        {w.text}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span>{l.text}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Dots() {
  return (
    <span className="dots" aria-label="instrumental">
      <i />
      <i />
      <i />
    </span>
  );
}
