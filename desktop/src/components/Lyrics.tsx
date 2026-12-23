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
