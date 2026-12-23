// Word-by-word synced lyrics overlay (bubbles, big line, karaoke fill).
// MIT License — derived from VedSoni-dev/backlit components/Stage.tsx
import type { CSSProperties } from "react";
import type { Line } from "../lib/lrc";
import type { LyricPosition, LyricStyle } from "../types";

export function Lyrics({
  lines,
  index,
  sung,
  wordProgress,
  style,
  scale,
  position,
  meta,
  accent,
}: {
  lines: Line[];
  index: number;
  sung: number;
  wordProgress: number;
  style: LyricStyle;
  scale: number;
  position: LyricPosition;
  meta?: string;
  accent?: string;
}) {
  if (style === "off" || !lines.length) return null;

  const posClass = `pos-${position}`;
  const customStyle = {
    "--lyric-scale": scale,
    "--lyric-accent": accent ?? "#ff2fb3",
  } as CSSProperties;

  if (style === "karaoke") {
    const cur = index >= 0 ? lines[index] : null;
    const next = lines[index + 1];
    return (
      <div className={`stage-lyrics karaoke ${posClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <p key={`k${index}`} className="k-line">
          {!cur ? (
            <span className="soon">{lines.find((l) => l.text)?.text}</span>
          ) : !cur.text ? (
            <Dots />
          ) : cur.words?.length ? (
            cur.words.map((w, j) => {
              const cls = j < sung - 1 ? "kw done" : j === sung - 1 ? "kw active" : "kw";
              const fill = j < sung - 1 ? 100 : j === sung - 1 ? Math.round(wordProgress * 100) : 0;
              return (
                <span
                  key={j}
                  className={cls}
                  style={{ "--fill": `${fill}%` } as CSSProperties}
                >
                  {w.text}
                </span>
              );
            })
          ) : (
            cur.text
          )}
        </p>
        {cur && next?.text && (
          <p key={`kn${index}`} className="k-next">
            {next.text}
          </p>
        )}
      </div>
    );
  }

  if (style === "big") {
    const cur = index >= 0 ? lines[index] : null;
    const next = lines[index + 1];
    return (
      <div className={`stage-lyrics big ${posClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <p key={`c${index}`} className="big-line">
          {!cur ? (
            <span className="soon">{lines.find((l) => l.text)?.text}</span>
          ) : !cur.text ? (
            <Dots />
          ) : cur.words?.length ? (
            cur.words.map((w, j) => (
              <span key={j} className={j < sung ? "bw sung" : "bw"}>
                {w.text}
              </span>
            ))
          ) : (
            cur.text
          )}
        </p>
        {cur && next?.text && (
          <p key={`n${index}`} className="big-next">
            {next.text}
          </p>
        )}
      </div>
    );
  }

  // bubbles
  const shown: { l: Line; i: number }[] = [];
  for (let i = index; i >= 0 && shown.length < 5; i--) {
    if (lines[i].text || i === index) shown.unshift({ l: lines[i], i });
  }
  return (
    <div className={`stage-lyrics stack ${posClass}`} style={customStyle}>
      {meta && <div className="chip">{meta}</div>}
      <div className="bubbles">
        {index < 0 && lines[0] && (
          <div className="b-wrap">
            <div className="bubble waiting">
              <span>{lines.find((l) => l.text)?.text}</span>
            </div>
          </div>
        )}
        {shown.map(({ l, i }, k) => {
          const age = shown.length - 1 - k;
          return (
            <div key={i} className="b-wrap" data-age={age}>
              <div className={`bubble${age === 0 ? " now" : ""}`}>
                {!l.text ? (
                  <Dots />
                ) : age === 0 && l.words?.length ? (
                  <span className="words">
                    {l.words.slice(0, Math.max(1, Math.min(l.words.length, sung))).map((w, j, arr) => (
                      <span key={j} className={j === arr.length - 1 ? "w new" : "w"}>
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
