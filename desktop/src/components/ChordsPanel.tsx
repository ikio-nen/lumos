import { CHORD_DB, chordSearchUrl, normalizeChordKey, type ParsedChordSheet } from "../lib/chords";

export function ChordDiagram({ name }: { name: string }) {
  const key = normalizeChordKey(name);
  const shape = CHORD_DB[key];
  const baseFret = shape?.baseFret ?? 1;
  const xStep = 14;
  const yStep = 13;
  const ox = 12;
  const oy = 18;
  const fretsShown = 4;

  if (!shape) {
    return (
      <div className="chord-card unknown">
        <span className="chord-name">{name}</span>
        <span className="chord-miss">no shape</span>
      </div>
    );
  }

  return (
    <div className="chord-card">
      <span className="chord-name">{name}</span>
      <svg viewBox="0 0 94 78" className="chord-svg" aria-label={`${name} guitar chord`}>
        {baseFret === 1 ? (
          <line x1={ox} y1={oy} x2={ox + xStep * 5} y2={oy} stroke="currentColor" strokeWidth="2.4" />
        ) : (
          <text x={2} y={oy + 9} fontSize="8" fill="rgba(244,242,238,0.6)" fontFamily="JetBrains Mono, monospace">
            {baseFret}
          </text>
        )}

        {Array.from({ length: fretsShown + 1 }).map((_, f) => (
          <line
            key={`f-${f}`}
            x1={ox}
            y1={oy + f * yStep}
            x2={ox + xStep * 5}
            y2={oy + f * yStep}
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1"
          />
        ))}
        {Array.from({ length: 6 }).map((_, s) => (
          <line
            key={`s-${s}`}
            x1={ox + s * xStep}
            y1={oy}
            x2={ox + s * xStep}
            y2={oy + fretsShown * yStep}
            stroke="rgba(255,255,255,0.26)"
            strokeWidth="1"
          />
        ))}

        {shape.barre ? (
          <rect
            x={ox - 4}
            y={oy + (shape.barre - 0.5) * yStep - 4}
            width={xStep * 5 + 8}
            height={8}
            rx={4}
            fill="var(--c-a, #b06cd9)"
            opacity="0.85"
          />
        ) : null}

        {shape.frets.map((fret, s) => {
          const cx = ox + s * xStep;
          if (fret < 0) {
            return (
              <text key={s} x={cx} y={oy - 6} textAnchor="middle" fontSize="9" fill="rgba(244,242,238,0.5)">
                ×
              </text>
            );
          }
          if (fret === 0) {
            return (
              <circle key={s} cx={cx} cy={oy - 8} r={3} fill="none" stroke="rgba(244,242,238,0.75)" strokeWidth="1.2" />
            );
          }
          const rel = baseFret > 1 ? fret - baseFret + 1 : fret;
          if (rel < 1 || rel > fretsShown) return null;
          return <circle key={s} cx={cx} cy={oy + (rel - 0.5) * yStep} r={4.2} fill="var(--c-rim, #e8d8f5)" />;
        })}
      </svg>
    </div>
  );
}

export function ChordsStrip({
  sheet,
  title,
  artist,
  compact = false,
}: {
  sheet: ParsedChordSheet | null;
  title: string;
  artist: string;
  compact?: boolean;
}) {
  const openUrl = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className={`chords-panel${compact ? " is-compact" : ""}`}>
      {sheet && sheet.chords.length > 0 ? (
        <div className="chord-grid">
          {sheet.chords.slice(0, compact ? 6 : 12).map((c) => (
            <ChordDiagram key={c} name={c} />
          ))}
        </div>
      ) : (
        <div className="chord-empty">
          No inline chords found in this song&apos;s lyrics. Songsterr &amp; Ultimate Guitar block
          automatic fetching, so open chords directly below or drop a{" "}
          <span className="d-mono">.cho / .chopro / .crd</span> file for offline diagrams:
        </div>
      )}

      {title && (
        <div className="chord-links">
          <button
            type="button"
            className="d-chip"
            onClick={() => openUrl(chordSearchUrl("ug", title, artist))}
          >
            ultimate guitar ↗
          </button>
          <button
            type="button"
            className="d-chip"
            onClick={() => openUrl(chordSearchUrl("songsterr", title, artist))}
          >
            songsterr ↗
          </button>
          <button
            type="button"
            className="d-chip"
            onClick={() => openUrl(chordSearchUrl("google", title, artist))}
          >
            google chords ↗
          </button>
        </div>
      )}
    </div>
  );
}
