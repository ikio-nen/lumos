// The transparent window that floats over everything: edge glow plus synced lyrics.
import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { Glow } from "../components/Glow";
import { Lyrics } from "../components/Lyrics";
import { glowFor, lyricColorClass, lyricColorVars } from "../lib/colors";
import type { Line } from "../lib/lrc";
import { fetchCoverFromItunes, lookupLyricsAndArt } from "../lib/lrclib";
import { usePlayerArt, useSyncedPlayback, ZERO_BANDS, type LocalTrackEvent } from "../lib/playback";
import { cleanMediaMetadata, isBrowserPlayer } from "../lib/titleClean";
import { useGenre } from "../lib/useGenre";
import { useSettings } from "../lib/useSettings";
import type { AudioBands, NowPlayingPayload } from "../types";

export function OverlayView() {
  const rootRef = useRef<HTMLDivElement>(null);
  const { view: settings } = useSettings();
  const [np, setNp] = useState<NowPlayingPayload | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [artColors, setArtColors] = useState<string[] | null>(null);
  const [artEdgeColors, setArtEdgeColors] = useState<string[] | null>(null);
  const [cleanArtUrl, setCleanArtUrl] = useState<string | null>(null);
  const [localOverride, setLocalOverride] = useState<LocalTrackEvent | null>(null);
  const [cursorAwake, setCursorAwake] = useState(false);
  const [exitHovered, setExitHovered] = useState(false);
  const audioLevelRef = useRef(0.0);
  const audioBandsRef = useRef<AudioBands>({ ...ZERO_BANDS });
  const lastLookupKey = useRef("");
  const cursorTimerRef = useRef(0);
  const playerArt = usePlayerArt(
    localOverride ? null : (np?.thumbnailDataUrl ?? null),
    setArtColors,
    setArtEdgeColors,
  );

  useEffect(() => {
    // The first event can be sent before this window listens.
    void invoke<NowPlayingPayload | null>("get_now_playing")
      .then((p) => p && setNp(p))
      .catch(() => {});
    const unlistenLevel = listen<number>("audio-level", (e) => {
      audioLevelRef.current = Math.max(0, Math.min(1, e.payload));
    });
    const unlistenBands = listen<AudioBands>("audio-bands", ({ payload }) => {
      audioBandsRef.current = payload;
      audioLevelRef.current = Math.max(0, Math.min(1, payload.level));
    });
    const unlistenNp = listen<NowPlayingPayload>("now-playing", (e) => {
      setNp((prev) => {
        const sameTrack =
          prev &&
          prev.title === e.payload.title &&
          prev.artist === e.payload.artist &&
          prev.sourceApp === e.payload.sourceApp;
        return {
          ...e.payload,
          thumbnailDataUrl: e.payload.thumbnailDataUrl ?? (sameTrack ? prev.thumbnailDataUrl : null),
        };
      });
    });
    // Controls sends null when another player takes over.
    const unlistenLocal = listen<LocalTrackEvent | null>("local-track", (e) => {
      setLocalOverride(e.payload);
      if (e.payload) {
        lastLookupKey.current = ""; // look the other player's song up again afterwards
        setLines(e.payload.lines);
        if (e.payload.colors) setArtColors(e.payload.colors);
        setArtEdgeColors(null);
      }
    });
    const unlistenManual = listen<{ lines: Line[]; colors?: string[] | null }>(
      "manual-lyrics-override",
      (e) => {
        setLines(e.payload.lines);
        if (e.payload.colors?.length) setArtColors(e.payload.colors);
      },
    );

    return () => {
      void unlistenLevel.then((f) => f());
      void unlistenBands.then((f) => f());
      void unlistenNp.then((f) => f());
      void unlistenLocal.then((f) => f());
      void unlistenManual.then((f) => f());
    };
  }, []);

  useEffect(() => {
    if (!np || !np.title || localOverride) return;
    const cleaned = cleanMediaMetadata(np.title, np.artist);
    const key = `${cleaned.artist}|${cleaned.title}`.toLowerCase();
    if (key === lastLookupKey.current) return;
    lastLookupKey.current = key;
    setLines([]);
    setCleanArtUrl(null);
    void lookupLyricsAndArt({
      title: cleaned.title,
      artist: cleaned.artist,
      duration: np.duration,
      embeddedArt: np.thumbnailDataUrl,
      isBrowser: isBrowserPlayer(np.sourceApp),
    }).then((res) => {
      if (lastLookupKey.current !== key) return;
      setLines(res.lines);
      if (!playerArt.current) {
        if (res.colors?.length) setArtColors(res.colors);
        setArtEdgeColors(res.edgeColors?.length === 4 ? res.edgeColors : null);
      }
      if (res.artUrl && /^https?:\/\//i.test(res.artUrl)) {
        setCleanArtUrl(res.artUrl);
      }
    });
    // On Windows, Spotify's thumbnail bakes a large logo bar under the cover; fetch clean 500x500 art.
    if (/spotify/i.test(np.sourceApp ?? "")) {
      void fetchCoverFromItunes(cleaned.title, cleaned.artist).then((url) => {
        if (lastLookupKey.current === key && url) setCleanArtUrl(url);
      });
    }
  }, [np, localOverride, playerArt]);

  const { idx, sung, wordProgress, restOpacity } = useSyncedPlayback(
    np,
    localOverride,
    lines,
    settings,
    audioLevelRef,
    rootRef,
    audioBandsRef,
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") void invoke("set_overlay_visible", { visible: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!settings.showExitButton) {
      setCursorAwake(false);
      setExitHovered(false);
      window.clearTimeout(cursorTimerRef.current);
      return;
    }
    const wake = () => {
      setCursorAwake(true);
      window.clearTimeout(cursorTimerRef.current);
      cursorTimerRef.current = window.setTimeout(() => setCursorAwake(false), 2400);
    };
    window.addEventListener("mousemove", wake, { passive: true });
    window.addEventListener("pointermove", wake, { passive: true });
    const unlistenCursor = listen<boolean>("overlay-cursor", (e) => {
      if (e.payload) wake();
    });
    return () => {
      window.clearTimeout(cursorTimerRef.current);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("pointermove", wake);
      void unlistenCursor.then((f) => f());
    };
  }, [settings.showExitButton]);

  const { glowColors, edgeColors } = glowFor(settings, artColors, artEdgeColors);

  const activeTitle =
    localOverride?.title || (np?.title ? cleanMediaMetadata(np.title, np.artist).title : "");
  const activeArtist =
    localOverride?.artist || (np?.title ? cleanMediaMetadata(np.title, np.artist).artist : "");
  const foundGenre = useGenre(activeTitle, activeArtist, settings.fontPack === "auto" && !localOverride?.genre);
  const meta =
    settings.showChip && activeTitle
      ? `♪ ${activeTitle}${activeArtist ? ` · ${activeArtist}` : ""}`
      : undefined;


  return (
    <div
      ref={rootRef}
      className={`overlay-root ${lyricColorClass(settings)}`}
      style={lyricColorVars(settings, glowColors, idx)}
    >
      {!settings.clickThrough && (
        <div className="interactive-hint">
          Click-through is off. Press Ctrl+Shift+L to click through, or Esc to hide.
        </div>
      )}
      {settings.showExitButton && (
        <button
          type="button"
          className={`overlay-exit-pill${cursorAwake || exitHovered ? " is-visible" : ""}`}
          aria-label="Exit overlay"
          title="Hide overlay (Ctrl+Shift+B to show again)"
          onMouseEnter={() => setExitHovered(true)}
          onMouseLeave={() => setExitHovered(false)}
          onClick={() => void invoke("set_overlay_visible", { visible: false }).catch(() => {})}
        >
          <span aria-hidden="true">×</span>
          <span>Exit overlay</span>
        </button>
      )}
      <Glow
        colors={glowColors}
        edgeColors={edgeColors}
        size={settings.glowSize}
        power={settings.glowPower}
        opacity={settings.opacity}
        edgeBarOpacity={settings.edgeBarOpacity}
        restOpacity={restOpacity}
        lowGpu={settings.gameModeLowGpu}
        reduceMotion={settings.reduceMotion}
        rotate={settings.rotateGlow}
        mode={settings.glowMode}
        preset={settings.glowPreset}
        motionSpeed={settings.motionSpeed}
        spread={settings.glowSpread}
        beatReact={settings.beatReact}
        cornerGlow={settings.cornerGlow}
      />
      <div className="overlay-stage">
        {lines.length > 0 && (
          <Lyrics
            lines={lines}
            index={idx}
            sung={sung}
            wordProgress={wordProgress}
            style={settings.lyricStyle}
            fontPack={settings.fontPack}
            genre={localOverride?.genre ?? foundGenre}
            scale={settings.lyricSize}
            position={settings.lyricPosition}
            offsetX={settings.lyricOffsetX}
            offsetY={settings.lyricOffsetY}
            meta={meta}
            accent={settings.matchCoverColors ? glowColors[0] : settings.lyricColorHighlight}
            accentSecondary={settings.matchCoverColors ? glowColors[1] : settings.lyricColorSecondary}
            artUrl={localOverride?.artUrl || cleanArtUrl || np?.thumbnailDataUrl || null}
            title={activeTitle || undefined}
            artist={activeArtist || undefined}
            playing={Boolean(localOverride ? localOverride.playing : np?.playing)}
            align={settings.lyricAlign}
            mixMode={settings.mixMode}
          />
        )}
      </div>
    </div>
  );
}
