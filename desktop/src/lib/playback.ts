// Follows the playing song: which line and word are sung, and real-time audio bands for the glow.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { AppSettings, AudioBands, NowPlayingPayload } from "../types";
import { lineAt, wordsAt, type Line } from "./lrc";
import { extractColorsFromImage } from "./lrclib";

export const ZERO_BANDS: AudioBands = { level: 0, bass: 0, mid: 0, treble: 0, beat: 0, bpm: 0, waveform: [] };

export type LocalTrackEvent = {
  title: string;
  artist: string;
  duration: number;
  position: number;
  playing: boolean;
  lines: Line[];
  artUrl: string | null;
  colors: string[] | null;
  /** From the file's own tags. */
  genre: string | null;
};

/**
 * Colours of the cover the player itself sent. It can arrive after the lookup fell back to another cover,
 * so it always wins: check the returned ref before using looked-up colours.
 */
export function usePlayerArt(
  art: string | null,
  setColors: (colors: string[]) => void,
  setEdges: (colors: string[]) => void,
): RefObject<string | null> {
  const current = useRef(art);
  current.current = art;
  useEffect(() => {
    if (!art) return;
    let live = true;
    void extractColorsFromImage(art).then((found) => {
      if (!live || !found) return;
      setColors(found.colors);
      setEdges(found.edgeColors);
    });
    return () => {
      live = false;
    };
  }, [art, setColors, setEdges]);
  return current;
}

export function useSyncedPlayback(
  np: NowPlayingPayload | null,
  localOverride: LocalTrackEvent | null,
  lines: Line[],
  settings: AppSettings,
  audioLevelRef: RefObject<number>,
  rootRef: RefObject<HTMLDivElement | null>,
  audioBandsRef?: RefObject<AudioBands>,
) {
  const [idx, setIdx] = useState(-1);
  const [sung, setSung] = useState(0);
  const [wordProgress, setWordProgress] = useState(0);
  const [restOpacity, setRestOpacity] = useState(0);

  const npRef = useRef(np);
  const localRef = useRef(localOverride);
  const localAnchorRef = useRef<{ pos: number; at: number }>({ pos: 0, at: 0 });
  const linesRef = useRef(lines);
  const settingsRef = useRef(settings);
  const lastPlayingAtRef = useRef(0);
  const pausedSinceRef = useRef<number | null>(null);

  npRef.current = np;
  localRef.current = localOverride;
  linesRef.current = lines;
  settingsRef.current = settings;

  useEffect(() => {
    if (localOverride) {
      localAnchorRef.current = { pos: localOverride.position, at: performance.now() };
    }
  }, [localOverride]);

  useEffect(() => {
    let raf = 0;
    let lastIdx = -1;
    let lastSung = 0;
    let lastProg = -1;
    let lastRest = -1;
    let lastPerf = performance.now();
    let smoothLvl = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    let smoothBeat = 0;

    const tick = () => {
      const s = settingsRef.current;
      const nowMs = Date.now();
      const nowPerf = performance.now();
      const dtSec = Math.max(0.001, Math.min(0.1, (nowPerf - lastPerf) / 1000));
      lastPerf = nowPerf;
      let pos = 0;
      let isPlaying = false;
      let hasTrack = false;

      if (localRef.current) {
        const l = localRef.current;
        hasTrack = Boolean(l.title);
        isPlaying = l.playing;
        pos = l.playing
          ? localAnchorRef.current.pos + (nowPerf - localAnchorRef.current.at) / 1000
          : localAnchorRef.current.pos;
      } else if (npRef.current) {
        const p = npRef.current;
        hasTrack = Boolean(p.title);
        isPlaying = p.playing;
        const delta = isPlaying ? Math.max(0, Math.min(600, (nowMs - p.updatedAtMs) / 1000)) : 0;
        pos = p.duration > 0 ? Math.min(p.duration, p.position + delta) : p.position + delta;
      }

      let desiredRest = 0;
      if (isPlaying) {
        lastPlayingAtRef.current = nowMs;
        pausedSinceRef.current = null;
        desiredRest = 1.0;
      } else if (hasTrack) {
        if (pausedSinceRef.current === null) pausedSinceRef.current = nowMs;
        const pausedMs = nowMs - pausedSinceRef.current;
        desiredRest = pausedMs < 10_000 ? 0.35 : s.ambientIdle ? 0.15 : 0;
      } else {
        pausedSinceRef.current = null;
        const idleMs = lastPlayingAtRef.current ? nowMs - lastPlayingAtRef.current : 99_999;
        desiredRest = idleMs < 3_000 ? 0.45 : s.ambientIdle ? 0.15 : 0;
      }
      if (desiredRest !== lastRest) {
        lastRest = desiredRest;
        setRestOpacity(desiredRest);
      }

      const react = Math.max(0, Math.min(1.5, s.beatReact ?? 1));
      const b = audioBandsRef?.current;
      const rawLvl = b ? b.level : audioLevelRef.current;
      // Modulate whenever music is playing OR real system audio is audible (keeps edge glow synced even if SMTC lags).
      const audible = rawLvl > 0.06 || (b?.bass ?? 0) > 0.08;
      const modulate = (isPlaying || audible) && !s.reduceMotion && !s.gameModeLowGpu;
      const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

      const rawBass = b ? b.bass : rawLvl;
      const rawBeat = b ? b.beat : rawLvl > 0.55 ? rawLvl : 0;
      const targetLvl = modulate ? clamp01((rawLvl * 0.45 + rawBass * 0.55 + rawBeat * 0.35) * react) : 0.28;
      const targetBass = modulate ? clamp01(rawBass * react) : 0.22;
      const targetMid = modulate ? clamp01((b ? b.mid : rawLvl * 0.85) * react) : 0.22;
      const targetTreble = modulate ? clamp01((b ? b.treble : rawLvl * 0.7) * react) : 0.18;
      const targetBeat = modulate ? clamp01(rawBeat * Math.max(0.85, react)) : 0;

      const step = (cur: number, target: number, atk: number, rel: number) => {
        const tau = target > cur ? atk : rel;
        return cur + (target - cur) * (1 - Math.exp(-dtSec / tau));
      };
      smoothLvl = step(smoothLvl, targetLvl, 0.03, 0.22);
      smoothBass = step(smoothBass, targetBass, 0.025, 0.2);
      smoothMid = step(smoothMid, targetMid, 0.045, 0.22);
      smoothTreble = step(smoothTreble, targetTreble, 0.035, 0.18);
      smoothBeat = step(smoothBeat, targetBeat, 0.018, 0.17);

      const el = rootRef.current;
      if (el) {
        el.style.setProperty("--lvl", smoothLvl.toFixed(3));
        el.style.setProperty("--bass", smoothBass.toFixed(3));
        el.style.setProperty("--mid", smoothMid.toFixed(3));
        el.style.setProperty("--treble", smoothTreble.toFixed(3));
        el.style.setProperty("--beat", smoothBeat.toFixed(3));
      }

      const t = pos + s.syncOffsetMs / 1000 + 0.08;
      const curLines = linesRef.current;
      const i = lineAt(curLines, t);
      if (i !== lastIdx) {
        lastIdx = i;
        setIdx(i);
      }

      const line = i >= 0 ? curLines[i] : undefined;
      const wCount = line ? wordsAt(line, t) : 0;
      if (wCount !== lastSung) {
        lastSung = wCount;
        setSung(wCount);
      }

      let wp = 0;
      if (line?.words?.length && wCount > 0 && wCount <= line.words.length) {
        const w = line.words[wCount - 1];
        const nextT = line.words[wCount]?.t ?? line.end ?? curLines[i + 1]?.t ?? w.t + 0.45;
        const span = Math.max(0.12, nextT - w.t);
        wp = Math.max(0, Math.min(1, (t - w.t) / span));
      }
      if (el) el.style.setProperty("--wp", wp.toFixed(3));
      const rounded = Math.round(wp * 20) / 20;
      if (rounded !== lastProg) {
        lastProg = rounded;
        setWordProgress(rounded);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioLevelRef, audioBandsRef, rootRef]);

  return { idx, sung, wordProgress, restOpacity };
}
