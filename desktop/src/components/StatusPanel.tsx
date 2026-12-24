// Player Status Diagnostic Checklist + Connect to Spotify permissions card.
// Shows exactly why Edge/Chrome/Spotify lyrics matched or failed, with retry & manual override.
import { useState, type FormEvent } from "react";
import type { LyricsDiagnostics } from "../lib/lrclib";
import { friendlyPlayerName, isBrowserPlayer } from "../lib/titleClean";
import type { NowPlayingPayload, SmtcStatus } from "../types";

export function StatusPanel({
  np,
  smtcStatus,
  lyricsKind,
  diagnostics,
  syncOffsetMs,
  resetSyncOnNextSong,
  portalUrl,
  onPortalUrlChange,
  onNudgeSync,
  onResetSync,
  onToggleResetOnNext,
  onRecheck,
  onManualSearch,
  onOpenSpotifyConnect,
}: {
  np: NowPlayingPayload | null;
  smtcStatus: SmtcStatus | null;
  lyricsKind: "words" | "lines" | "estimated" | "none" | "loading";
  diagnostics: LyricsDiagnostics | null;
  syncOffsetMs: number;
  resetSyncOnNextSong: boolean;
  portalUrl: string;
  onPortalUrlChange: (url: string) => void;
  onNudgeSync: (deltaMs: number) => void;
  onResetSync: () => void;
  onToggleResetOnNext: (v: boolean) => void;
  onRecheck: () => void;
  onManualSearch: (query: string) => void;
  onOpenSpotifyConnect: () => void;
}) {
  const [manual, setManual] = useState("");
  const [showQueries, setShowQueries] = useState(false);

  const playerName = friendlyPlayerName(np?.sourceApp ?? smtcStatus?.activePlayer);
  const hasPlayer = Boolean(np?.sourceApp || smtcStatus?.activePlayer);
  const smtcOk = smtcStatus ? smtcStatus.readable : hasPlayer;
  const hasTrack = Boolean(np?.title);
  const isBrowser = isBrowserPlayer(np?.sourceApp);
  const lyricsOk = lyricsKind === "words" || lyricsKind === "lines" || lyricsKind === "estimated";

  const lyricsLabel =
    lyricsKind === "loading"
      ? "Searching LRCLIB..."
      : lyricsKind === "words"
        ? "Word-by-word synced lyrics loaded"
        : lyricsKind === "lines"
          ? "Synced line-by-line lyrics loaded"
          : lyricsKind === "estimated"
            ? "Plain lyrics loaded (estimated timing)"
            : diagnostics?.error
              ? `No lyrics (${diagnostics.error})`
              : "No synced lyrics found for this title";

  function submitManual(e: FormEvent) {
    e.preventDefault();
    if (manual.trim()) onManualSearch(manual.trim());
  }

  return (
    <div className="status-wrap">
      <section className="d-card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div className="d-kicker" style={{ margin: 0 }}>
            player &amp; lyrics status
          </div>
          <button type="button" className="d-chip" onClick={onRecheck}>
            re-check now
          </button>
        </div>

        <ul className="diag-list">
          <li className={`diag-item ${hasPlayer ? "ok" : "warn"}`}>
            <span className="diag-dot">{hasPlayer ? "✓" : "!"}</span>
            <div>
              <strong>{hasPlayer ? `${playerName} detected` : "No active media player"}</strong>
              <span>
                {hasPlayer
                  ? `${Math.max(smtcStatus?.sessionCount ?? 0, 1)} Windows media session(s)${isBrowser ? " · browser tab title cleaning active" : ""}`
                  : "Open Spotify, Edge, Chrome, or VLC and start playing."}
              </span>
            </div>
          </li>

          <li className={`diag-item ${smtcOk ? "ok" : "err"}`}>
            <span className="diag-dot">{smtcOk ? "✓" : "×"}</span>
            <div>
              <strong>
                {smtcOk ? "Lumos can read what's playing" : "Cannot read Windows media controls"}
              </strong>
              <span>{smtcStatus?.error || "SMTC active · zero audio saved to disk"}</span>
            </div>
          </li>

          <li className={`diag-item ${hasTrack ? "ok" : "warn"}`}>
            <span className="diag-dot">{hasTrack ? "✓" : "!"}</span>
            <div>
              <strong>
                {hasTrack ? `Playing “${np!.title}”` : "Waiting for a song title"}
              </strong>
              <span>
                {hasTrack
                  ? `Raw artist: ${np!.artist || "(none)"} · Cleaned: “${diagnostics?.cleanedTitle ?? np!.title}”${diagnostics?.cleanedArtist ? ` — ${diagnostics.cleanedArtist}` : ""}`
                  : "No track metadata reported yet."}
              </span>
            </div>
          </li>

          <li className={`diag-item ${lyricsOk ? "ok" : lyricsKind === "loading" ? "warn" : "err"}`}>
            <span className="diag-dot">
              {lyricsOk ? "✓" : lyricsKind === "loading" ? "…" : "!"}
            </span>
            <div>
              <strong>{lyricsLabel}</strong>
              <span>
                {diagnostics?.matchedTrack
                  ? `Matched “${diagnostics.matchedTrack}” by ${diagnostics.matchedArtist} via ${diagnostics.transport}`
                  : diagnostics
                    ? `${diagnostics.hitCount} candidate(s) checked via ${diagnostics.transport}`
                    : "LRCLIB lookup runs natively in Rust (no CORS blocking)."}
              </span>
            </div>
          </li>
        </ul>

        {diagnostics && diagnostics.queriesTried.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              className="d-chip"
              onClick={() => setShowQueries((v) => !v)}
            >
              {showQueries ? "hide lookup trace" : `show lookup trace (${diagnostics.queriesTried.length})`}
            </button>
            {showQueries && (
              <div className="diag-trace">
                {diagnostics.queriesTried.map((q, i) => (
                  <div key={i} className="d-mono">
                    {i + 1}. {q}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="d-divider" />

        <div className="row-between">
          <div>
            <div className="d-kicker" style={{ margin: 0 }}>
              timing nudge
            </div>
            <div className="d-mono">
              {resetSyncOnNextSong ? "Resets on next song" : "Kept across songs"}
            </div>
          </div>
          <div className="sync-match inline">
            <button type="button" className="sync-btn" onClick={() => onNudgeSync(-500)}>
              -0.5s
            </button>
            <button
              type="button"
              className={`sync-val${syncOffsetMs !== 0 ? " is-set" : ""}`}
              onClick={onResetSync}
              title="Reset to 0.0s"
            >
              {syncOffsetMs > 0 ? "+" : ""}
              {(syncOffsetMs / 1000).toFixed(1)}s
            </button>
            <button type="button" className="sync-btn" onClick={() => onNudgeSync(500)}>
              +0.5s
            </button>
          </div>
        </div>

        <label className="custom-color-toggle" style={{ marginTop: 10 }}>
          <input
            type="checkbox"
            checked={resetSyncOnNextSong}
            onChange={(e) => onToggleResetOnNext(e.target.checked)}
          />
          <span>Reset timing nudge when song changes</span>
        </label>

        <div className="d-divider" />

        <form onSubmit={submitManual} className="manual-search-row">
          <input
            className="d-text-input"
            value={manual}
            onChange={(e) => setManual(e.target.value)}
            placeholder="Wrong Edge title? Search manually: Artist - Song"
          />
          <button type="submit" className="d-btn primary" style={{ height: 34 }}>
            find lyrics
          </button>
        </form>
      </section>

      <section className="d-card">
        <div className="row-between" style={{ marginBottom: 8 }}>
          <div className="d-kicker" style={{ margin: 0 }}>
            connect to spotify (optional)
          </div>
          <span className="d-badge">invite token required</span>
        </div>
        <p className="d-note">
          Edge, Chrome, VLC, and local files already work without Spotify. If you want exact
          Spotify sync, recently played, liked songs, saved albums, and playlists, connect your
          account via the Lumos portal:
        </p>
        <ul className="perm-list">
          <li>Currently playing song &amp; playback position</li>
          <li>Recently played tracks</li>
          <li>Liked songs &amp; saved albums</li>
          <li>Playlists (read-only)</li>
        </ul>
        <div className="manual-search-row" style={{ marginTop: 10 }}>
          <input
            className="d-text-input"
            value={portalUrl}
            onChange={(e) => onPortalUrlChange(e.target.value)}
            placeholder="https://lumos.745482.xyz/listen"
          />
          <button
            type="button"
            className="d-btn primary"
            style={{ height: 34 }}
            onClick={onOpenSpotifyConnect}
          >
            Connect to Spotify
          </button>
        </div>
        <div className="d-mono" style={{ marginTop: 8 }}>
          Requires the access token issued to your email. Refresh token is encrypted in D1; all
          toggles default OFF and unlink deletes everything.
        </div>
      </section>
    </div>
  );
}
