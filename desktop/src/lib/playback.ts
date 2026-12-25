// Follows the playing song: which line and word are sung, and how bright the glow should be.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { AppSettings, NowPlayingPayload } from "../types";
import { lineAt, wordsAt, type Line } from "./lrc";

export type LocalTrackEvent = {
  title: string;
  artist: string;
  duration: number;
  position: number;
  playing: boolean;
  lines: Line[];
  artUrl: string | null;
  colors: string[] | null;
};

export function useSyncedPlayback(
  np: NowPlayingPayload | null,
  localOverride: LocalTrackEvent | null,
  lines: Line[],
  settings: AppSettings,
  audioLevelRef: RefObject<number>,
  rootRef: RefObject<HTMLDivElement | null>,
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

      const modulate = isPlaying && !s.reduceMotion && !s.gameModeLowGpu;
      const targetLvl = modulate ? Math.max(0, Math.min(1, audioLevelRef.current)) : 0.35;
      const tau = targetLvl > smoothLvl ? 0.06 : 0.28;
      const alpha = 1 - Math.exp(-dtSec / tau);
      smoothLvl += (targetLvl - smoothLvl) * alpha;
      rootRef.current?.style.setProperty("--lvl", smoothLvl.toFixed(3));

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
      const rounded = Math.round(wp * 20) / 20;
      if (rounded !== lastProg) {
        lastProg = rounded;
        setWordProgress(rounded);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioLevelRef, rootRef]);

  return { idx, sung, wordProgress, restOpacity };
}
