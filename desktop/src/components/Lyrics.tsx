// Word-by-word synced lyrics overlay: Sing, Thread, Poster, Monolith, Constellation, Stack, Convo.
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

/** Deterministic PRNG (mulberry32) so randomized layouts stay stable during a line. */
function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashLine(index: number, text: string): number {
  let h = (index + 1) * 2654435761;
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 1597334677);
  }
  return h >>> 0;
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
      <div className={`stage-lyrics monolith ${posClass} ${fpClass}`} style={customStyle}>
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

  // Constellation — randomized star nodes per line with twinkling ambient sky + SVG links.
  if (style === "constellation") {
    const cur = index >= 0 ? lines[index] : null;
    const rawWords = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const shown = rawWords.slice(0, 8);
    const rng = seededRng(hashLine(index, cur?.text ?? "init"));

    // Spread horizontally left-to-right with organic vertical drift & jitter per line.
    const count = Math.max(1, shown.length);
    const pts = shown.map((word, j) => {
      const baseX = count === 1 ? 50 : 12 + (j / (count - 1)) * 76;
      const x = Math.max(9, Math.min(91, baseX + (rng() - 0.5) * 11));
      const bandTop = j % 2 === 0 ? 18 : 44;
      const y = Math.max(15, Math.min(78, bandTop + rng() * 28));
      const starSize = 8 + rng() * 9;
      const labelAbove = rng() > 0.55;
      return { word, x, y, j, starSize, labelAbove };
    });

    // Ambient background twinkling stars seeded per line for depth.
    const ambStars = Array.from({ length: 24 }).map((_, k) => ({
      x: 4 + rng() * 92,
      y: 6 + rng() * 88,
      size: 2 + rng() * 3.8,
      delay: (rng() * 3.2).toFixed(2),
      opacity: (0.2 + rng() * 0.55).toFixed(2),
      k,
    }));

    return (
      <div className={`stage-lyrics constellation ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        {!cur ? (
          <div className="const-empty">{lines.find((l) => l.text)?.text}</div>
        ) : !cur.text ? (
          <Dots />
        ) : (
          <div key={`c${index}`} className="const-field line-in">
            {ambStars.map((s) => (
              <span
                key={`a${s.k}`}
                className="const-amb-star"
                style={{
                  left: `${s.x.toFixed(1)}%`,
                  top: `${s.y.toFixed(1)}%`,
                  width: `${s.size.toFixed(1)}px`,
                  height: `${s.size.toFixed(1)}px`,
                  opacity: s.opacity,
                  animationDelay: `${s.delay}s`,
                }}
                aria-hidden="true"
              />
            ))}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="const-svg" aria-hidden="true">
              {pts.map((p, k) =>
                k === 0 ? null : (
                  <line
                    key={k}
                    x1={pts[k - 1].x}
                    y1={pts[k - 1].y}
                    x2={p.x}
                    y2={p.y}
                    stroke={k < sung ? "rgba(255,255,255,0.62)" : "rgba(255,255,255,0.18)"}
                    strokeWidth={k < sung ? "0.28" : "0.18"}
                    strokeDasharray={k < sung ? undefined : "1.2 1.2"}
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
                  className={`const-node ${cls}${p.labelAbove ? " is-above" : ""}`}
                  style={{ left: `${p.x.toFixed(1)}%`, top: `${p.y.toFixed(1)}%` }}
                >
                  <span
                    className="const-star"
                    style={{ width: `${p.starSize.toFixed(1)}px`, height: `${p.starSize.toFixed(1)}px` }}
                    aria-hidden="true"
                  />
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

  // Stack — randomized diagonal kinetic cascade with varied editorial cutout cards.
  if (style === "stack") {
    const cur = index >= 0 ? lines[index] : null;
    const rawWords = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const rng = seededRng(hashLine(index, cur?.text ?? "stack"));
    const cardKinds = ["card-light", "card-accent", "card-dark", "card-plain"] as const;

    return (
      <div className={`stage-lyrics stack ${posClass} ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <div key={`k${index}`} className="stack-list line-in">
          {!cur ? (
            <span className="stack-item soon">{lines.find((l) => l.text)?.text}</span>
          ) : !cur.text ? (
            <Dots />
          ) : (
            rawWords.slice(0, 7).map((w, j) => {
              const isNow = cur.words?.length ? j === sung - 1 : false;
              const isSung = cur.words?.length ? j < sung - 1 : true;
              const offsetX = Math.round((rng() - 0.5) * 140);
              const rot = ((rng() - 0.5) * 10).toFixed(1);
              const sc = (0.86 + rng() * 0.34).toFixed(2);
              const variant = cardKinds[Math.floor(rng() * cardKinds.length)];
              const activeVariant = isNow
                ? rng() > 0.35
                  ? "card-light"
                  : "card-accent"
                : isSung
                  ? variant
                  : "card-plain";
              return (
                <span
                  key={j}
                  className={`stack-item ${activeVariant}${isNow ? " now" : isSung ? " sung" : " soon"}`}
                  style={{
                    transform: `translateX(${offsetX}px) rotate(${rot}deg) scale(${isNow ? 1.12 : sc})`,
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

  // Convo — aesthetic Instagram DM conversation style with spacious bubbles, avatar & reactions.
  if (style === "convo") {
    const shown: { l: Line; i: number }[] = [];
    for (let i = index; i >= 0 && shown.length < 6; i--) {
      if (lines[i].text || i === index) shown.unshift({ l: lines[i], i });
    }
    return (
      <div className={`stage-lyrics convo ${posClass} ${fpClass}`} style={customStyle}>
        {meta && <div className="chip">{meta}</div>}
        <div className="convo-time-pill" aria-hidden="true">Now Playing · DM</div>
        <div className="convo-list">
          {index < 0 && lines[0] && (
            <div className="convo-row is-them" data-age={2}>
              <span className="convo-avatar" aria-hidden="true" />
              <div className="convo-bubble-col">
                <div className="convo-bubble waiting">
                  <span>{lines.find((l) => l.text)?.text}</span>
                </div>
              </div>
            </div>
          )}
          {shown.map(({ l, i }, k) => {
            const age = shown.length - 1 - k;
            const isMe = i % 2 === 1;
            const prevSame = k > 0 && (shown[k - 1].i % 2 === 1) === isMe;
            const nextSame = k < shown.length - 1 && (shown[k + 1].i % 2 === 1) === isMe;
            return (
              <div
                key={i}
                className={`convo-row ${isMe ? "is-me" : "is-them"}${prevSame ? " is-grouped" : ""}${age === 0 ? " line-in" : ""}`}
                data-age={age}
              >
                {!isMe && (
                  <span
                    className={`convo-avatar${nextSame ? " is-ghost" : ""}`}
                    aria-hidden="true"
                  />
                )}
                <div className="convo-bubble-col">
                  <div className={`convo-bubble${age === 0 ? " now" : ""}`}>
                    {!l.text ? (
                      <Dots />
                    ) : age === 0 && l.words?.length ? (
                      <span className="convo-words">
                        {l.words.map((w, j) => (
                          <span
                            key={j}
                            data-text={w.text}
                            className={j < sung - 1 ? "lw sung" : j === sung - 1 ? "lw now" : "lw"}
                          >
                            {w.text}
                          </span>
                        ))}
                      </span>
                    ) : (
                      <span>{l.text}</span>
                    )}
                    {age === 0 && !isMe && l.text && (
                      <span className="convo-react" aria-hidden="true">♡</span>
                    )}
                  </div>
                  {age === 0 && isMe && <span className="convo-seen">Seen just now</span>}
                </div>
              </div>
            );
          })}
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
