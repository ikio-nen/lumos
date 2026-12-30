// Word-by-word synced lyrics overlay:
// Thread, Sing, Poster, Flash, Neon, Vinyl, Monolith, Constellation, Stack, Convo.
// Word lighting uses opacity, blur, and a spring scale — no hard gradient wipe.
// MIT License — Lumos (derived from VedSoni-dev/backlit)
import { useCallback, useEffect, useRef, type CSSProperties } from "react";
import type { Line } from "../lib/lrc";
import { resolveMixStyle } from "../lib/options";
import { fontFor } from "../lib/songFont";
import type { FontPack, LyricAlign, LyricPosition, LyricStyle } from "../types";

import { Lyrics as BacklitLyrics, type StyleId as BacklitStyleId } from "./BacklitLyrics";
import { ExtraLyrics } from "./ExtraLyrics";

function contrastInk(hex: string): string {
  const clean = hex.replace("#", "").trim();
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return "#ffffff";
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.68 ? "#111116" : "#ffffff";
}

const BACKLIT_STYLES = new Set<string>([
  "thread",
  "sing",
  "poster",
  "flash",
  "neon",
  "vinyl",
  "scroll",
  "cutout",
  "film",
  "drop",
]);

const EXTRA_STYLES = new Set<string>([
  "visual",
  "magnetic-rose",
  "record",
  "wall",
  "butter",
  "codestyle",
]);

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
  genre,
  scale,
  position,
  offsetX = 0,
  offsetY = 0,
  meta,
  accent,
  accentSecondary,
  artUrl,
  title,
  artist,
  playing = true,
  align,
  mixMode = false,
}: {
  lines: Line[];
  index: number;
  sung: number;
  style: LyricStyle;
  fontPack?: FontPack;
  genre?: string | null;
  scale: number;
  position: LyricPosition;
  offsetX?: number;
  offsetY?: number;
  meta?: string;
  accent?: string;
  accentSecondary?: string;
  artUrl?: string | null;
  title?: string;
  artist?: string;
  playing?: boolean;
  align?: LyricAlign;
  mixMode?: boolean;
}) {
  const lineStartRef = useRef<{ idx: number; baseT: number; accumMs: number; startedAt: number | null }>({
    idx: -1,
    baseT: 0,
    accumMs: 0,
    startedAt: null,
  });

  useEffect(() => {
    const nowPerf = performance.now();
    const anchor = lineStartRef.current;
    if (anchor.idx !== index) {
      lineStartRef.current = {
        idx: index,
        baseT: index >= 0 ? (lines[index]?.t ?? 0) : 0,
        accumMs: 0,
        startedAt: playing ? nowPerf : null,
      };
    } else if (playing && anchor.startedAt === null) {
      anchor.startedAt = nowPerf;
    } else if (!playing && anchor.startedAt !== null) {
      anchor.accumMs += Math.max(0, nowPerf - anchor.startedAt);
      anchor.startedAt = null;
    }
  }, [index, lines, playing]);

  const nowFn = useCallback(() => {
    const anchor = lineStartRef.current;
    if (index < 0) return 0;
    const liveMs = anchor.startedAt !== null ? Math.max(0, performance.now() - anchor.startedAt) : 0;
    return anchor.baseT + (anchor.accumMs + liveMs) / 1000;
  }, [index]);

  if (style === "off" || !lines.length) return null;

  const activeStyle = resolveMixStyle(style, index, mixMode);
  const posClass = `pos-${position}`;
  const alignClass = align ? `align-${align}` : "align-center";
  const fpClass = `fp-${fontFor(activeStyle, fontPack, genre)}`;
  const fpOverrideClass = fontPack !== "auto" || Boolean(genre) ? `fp-override ${fpClass}` : "";
  const mixAttr = mixMode ? "1" : undefined;

  // Use the verbatim MIT backlit lyrics & text styles for all 10 flagship modes,
  // while syncing Controls' font pack, lyric colour mode, contrast ink, meta chip, and 9-point position.
  if (BACKLIT_STYLES.has(activeStyle)) {
    const c0 = accent ?? "#ff2fb3";
    const c1 = accentSecondary ?? c0;
    const hostStyle = {
      width: "100%",
      height: "100%",
      "--c0": c0,
      "--c1": c1,
      "--ls": scale,
      "--on-c0": contrastInk(c0),
      "--lyric-accent": c0,
      "--lyric-accent-2": c1,
      transform: offsetX || offsetY ? `translate(${offsetX}vw, ${offsetY}vh)` : undefined,
    } as CSSProperties;
    return (
      <div
        className={`backlit-host ${posClass} ${alignClass} ${fpOverrideClass}`.trim()}
        style={hostStyle}
        data-active-style={activeStyle}
        data-font-pack={fontPack}
        data-mix={mixAttr}
      >
        {meta && <div className="chip backlit-meta-chip">{meta}</div>}
        <BacklitLyrics
          style={activeStyle as BacklitStyleId}
          lines={lines}
          index={index}
          sung={sung}
          colors={[c0, c1, "#ffffff"]}
          art={artUrl ?? null}
          title={title ?? ""}
          artist={artist ?? ""}
          playing={playing}
          align={align ?? "center"}
          now={nowFn}
        />
      </div>
    );
  }

  if (EXTRA_STYLES.has(activeStyle)) {
    const c0 = accent ?? "#b06cd9";
    const c1 = accentSecondary ?? c0;
    return (
      <div
        className={`backlit-host ${posClass} ${alignClass} ${fpOverrideClass}`.trim()}
        style={{
          width: "100%",
          height: "100%",
          transform: offsetX || offsetY ? `translate(${offsetX}vw, ${offsetY}vh)` : undefined,
        }}
        data-active-style={activeStyle}
        data-font-pack={fontPack}
        data-mix={mixAttr}
      >
        {meta && <div className="chip backlit-meta-chip">{meta}</div>}
        <ExtraLyrics
          style={activeStyle as "visual" | "magnetic-rose" | "record" | "wall" | "butter" | "codestyle"}
          lines={lines}
          index={index}
          sung={sung}
          accent={c0}
          accentSecondary={c1}
          artUrl={artUrl}
          playing={playing}
          scale={scale}
        />
      </div>
    );
  }

  const customStyle = {
    "--lyric-scale": scale,
    "--lyric-accent": accent ?? "#b06cd9",
    "--lyric-accent-2": accentSecondary ?? accent ?? "#569ed6",
    transform: offsetX || offsetY ? `translate(${offsetX}vw, ${offsetY}vh)` : undefined,
  } as CSSProperties;

  // Sing — merged single focal line + quiet next line, reserved height (no layout jump).
  if (activeStyle === "sing") {
    const cur = index >= 0 ? lines[index] : null;
    const next = lines[index + 1];
    return (
      <div
        className={`stage-lyrics sing ${posClass} ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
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
  if (activeStyle === "poster") {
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
      <div
        className={`stage-lyrics poster ${posClass} ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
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

  // Flash — giant single-word kinetic pop synced word-by-word with quiet line context.
  if (activeStyle === "flash") {
    const cur = index >= 0 ? lines[index] : null;
    const firstText = lines.find((l) => l.text)?.text ?? "";
    const firstWord = firstText.split(/\s+/).filter(Boolean)[0] ?? "";
    const words = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const hasWordTiming = Boolean(cur?.words?.length);
    const activeIdx = hasWordTiming ? Math.max(0, Math.min(words.length - 1, sung - 1)) : -1;
    const focusText = !cur
      ? firstWord
      : !cur.text
        ? ""
        : hasWordTiming
          ? words[activeIdx]
          : cur.text;
    const isPhrase = cur !== null && !hasWordTiming && words.length > 2;

    return (
      <div
        className={`stage-lyrics flash ${posClass} ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
        {meta && <div className="chip">{meta}</div>}
        <div className="flash-stage">
          {!cur ? (
            <span className="flash-word soon" data-text={focusText}>
              {focusText}
            </span>
          ) : !cur.text ? (
            <Dots />
          ) : (
            <span
              key={`f${index}-${activeIdx}`}
              className={`flash-word now${isPhrase ? " is-phrase" : ""}`}
              data-text={focusText}
            >
              {focusText}
            </span>
          )}
        </div>
        {cur?.text && words.length > 1 && (
          <div className="flash-context" aria-hidden="true">
            {words.map((w, j) => {
              const cls = !hasWordTiming
                ? "fw is-cur"
                : j === activeIdx
                  ? "fw is-cur"
                  : j < activeIdx
                    ? "fw is-past"
                    : "fw";
              return (
                <span key={j} className={cls}>
                  {w}
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // Neon — luminous multi-layer glowing glass-tube lettering; unlit glass until sung.
  if (activeStyle === "neon") {
    const cur = index >= 0 ? lines[index] : null;
    const next = lines[index + 1];
    const words = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const hasWordTiming = Boolean(cur?.words?.length);

    return (
      <div
        className={`stage-lyrics neon ${posClass} ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
        {meta && <div className="chip">{meta}</div>}
        <div key={`n${index}`} className="neon-sign line-in" data-tube={Math.max(0, index) % 2}>
          {!cur ? (
            <span className="neon-word soon">{lines.find((l) => l.text)?.text}</span>
          ) : !cur.text ? (
            <Dots />
          ) : (
            words.map((word, j) => {
              const cls = hasWordTiming
                ? j < sung - 1
                  ? "neon-word lit"
                  : j === sung - 1
                    ? "neon-word now"
                    : "neon-word"
                : "neon-word lit";
              return (
                <span key={j} data-text={word} className={cls}>
                  {word}
                </span>
              );
            })
          )}
        </div>
        <p key={`nn${index}`} className="neon-next">
          {cur && next?.text ? next.text : "\u00A0"}
        </p>
      </div>
    );
  }

  // Vinyl — spinning record with album-art center label alongside live synced lines.
  if (activeStyle === "vinyl") {
    const cur = index >= 0 ? lines[index] : null;
    const prev = index > 0 ? lines[index - 1] : null;
    const next1 = lines[index + 1];
    const next2 = lines[index + 2];

    return (
      <div
        className={`stage-lyrics vinyl ${alignClass} ${fpClass}${playing ? " is-playing" : " is-paused"}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
        {meta && <div className="chip">{meta}</div>}
        <div className="vinyl-layout">
          <div className="vinyl-deck" aria-hidden="true">
            <div className="vinyl-disc">
              <div className="vinyl-grooves" />
              <div className="vinyl-sheen" />
              <div className="vinyl-label">
                {artUrl ? <img src={artUrl} alt="" /> : <div className="vinyl-label-fallback" />}
                <span className="vinyl-spindle" />
              </div>
            </div>
            <div className="vinyl-tonearm" />
          </div>
          <div className="vinyl-lyrics">
            {(title || artist) && (
              <div className="vinyl-meta">
                {title && <strong>{title}</strong>}
                {artist && <span>{artist}</span>}
              </div>
            )}
            <p className="vinyl-line is-past">{prev?.text || "\u00A0"}</p>
            <div key={`v${index}`} className="vinyl-line is-now line-in">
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
            </div>
            <p className="vinyl-line is-next">{cur && next1?.text ? next1.text : "\u00A0"}</p>
            <p className="vinyl-line is-later">{cur && next2?.text ? next2.text : "\u00A0"}</p>
          </div>
        </div>
      </div>
    );
  }

  // Monolith — rising multi-line kinetic wall where the active word pops bold/bright.
  if (activeStyle === "monolith") {
    const start = Math.max(0, index - 2);
    const slice = lines.slice(start, start + 6);
    return (
      <div
        className={`stage-lyrics monolith ${posClass} ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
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
  if (activeStyle === "constellation") {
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
      <div
        className={`stage-lyrics constellation ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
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
  if (activeStyle === "stack") {
    const cur = index >= 0 ? lines[index] : null;
    const rawWords = cur?.words?.length
      ? cur.words.map((w) => w.text)
      : cur?.text
        ? cur.text.split(/\s+/).filter(Boolean)
        : [];
    const rng = seededRng(hashLine(index, cur?.text ?? "stack"));
    const cardKinds = ["card-light", "card-accent", "card-dark", "card-plain"] as const;

    return (
      <div
        className={`stage-lyrics stack ${posClass} ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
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
  if (activeStyle === "convo") {
    const shown: { l: Line; i: number }[] = [];
    for (let i = index; i >= 0 && shown.length < 6; i--) {
      if (lines[i].text || i === index) shown.unshift({ l: lines[i], i });
    }
    return (
      <div
        className={`stage-lyrics convo ${posClass} ${alignClass} ${fpClass}`}
        data-active-style={activeStyle}
        data-mix={mixAttr}
        style={customStyle}
      >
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

  // Thread — backlit's crisp grouped 2-and-2 left-slate / right album-gradient bubbles.
  // Zero avatars, zero hearts, zero DM pill, zero "Seen" clutter.
  const shown: { l: Line; i: number }[] = [];
  for (let i = index; i >= 0 && shown.length < 6; i--) {
    if (lines[i].text || i === index) shown.unshift({ l: lines[i], i });
  }
  return (
    <div
      className={`stage-lyrics thread ${alignClass} ${fpClass}`}
      data-active-style={activeStyle}
      data-mix={mixAttr}
      style={customStyle}
    >
      {meta && <div className="chip">{meta}</div>}
      <div className="thread-list">
        {index < 0 && lines[0] && (
          <div className="t-wrap is-left" data-age={2}>
            <div className="t-bubble waiting">
              <span>{lines.find((l) => l.text)?.text}</span>
            </div>
          </div>
        )}
        {shown.map(({ l, i }, k) => {
          const age = shown.length - 1 - k;
          const isAlt = i % 4 >= 2;
          const prevSame = k > 0 && (shown[k - 1].i % 4 >= 2) === isAlt;
          const nextSame = k < shown.length - 1 && (shown[k + 1].i % 4 >= 2) === isAlt;
          const sideCls = isAlt ? "is-right is-alt" : "is-left";
          const groupCls = `${prevSame ? " is-grouped" : ""}${nextSame ? " has-next" : ""}`;
          return (
            <div
              key={i}
              className={`t-wrap ${sideCls}${groupCls}${age === 0 ? " line-in" : ""}`}
              data-age={age}
            >
              <div className={`t-bubble${age === 0 ? " now" : ""}${isAlt ? " is-alt" : ""}`}>
                {!l.text ? (
                  <Dots />
                ) : age === 0 && l.words?.length ? (
                  <span className="t-words">
                    {l.words.slice(0, Math.max(1, Math.min(l.words.length, sung))).map((w, j, arr) => (
                      <span
                        key={j}
                        data-text={w.text}
                        className={j === arr.length - 1 ? "lw now is-new" : "lw sung"}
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
