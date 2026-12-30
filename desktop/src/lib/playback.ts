// Follows the playing song: which line and word are sung, and real-time audio bands for the glow.
import { useEffect, useRef, useState, type RefObject } from "react";
import type { AppSettings, AudioBands, NowPlayingPayload } from "../types";
import { everyFrame, setFrameVar } from "./frames";
import { lineAt, wordProgress, wordsAt, type Line } from "./lrc";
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
    let lastIdx = -1;
    let lastSung = 0;
    let lastRest = -1;
    let lastPerf = performance.now();
    let smoothLvl = 0;
    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    let smoothBeat = 0;

    const tickFrame = () => {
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
      smoothLvl = modulate ? step(smoothLvl, targetLvl, 0.03, 0.22) : targetLvl;
      smoothBass = modulate ? step(smoothBass, targetBass, 0.025, 0.2) : targetBass;
      smoothMid = modulate ? step(smoothMid, targetMid, 0.045, 0.22) : targetMid;
      smoothTreble = modulate ? step(smoothTreble, targetTreble, 0.035, 0.18) : targetTreble;
      smoothBeat = modulate ? step(smoothBeat, targetBeat, 0.018, 0.17) : targetBeat;

      setFrameVar(rootRef.current, "--lvl", smoothLvl);
      setFrameVar(rootRef.current, "--bass", smoothBass);
      setFrameVar(rootRef.current, "--mid", smoothMid);
      setFrameVar(rootRef.current, "--treble", smoothTreble);
      setFrameVar(rootRef.current, "--beat", smoothBeat);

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

      setFrameVar(rootRef.current, "--wp", wordProgress(curLines, i, t));
    };

    // Draw once immediately so paused/idle states stay synced with zero rAF ticks.
    tickFrame();

    const isPlaying = Boolean(localOverride?.playing || np?.playing);
    if (!isPlaying) return;

    // Under reduced motion / low GPU, sync lyrics via lightweight timer (0 rAF frames).
    if (settings.reduceMotion || settings.gameModeLowGpu) {
      const id = window.setInterval(tickFrame, 120);
      return () => window.clearInterval(id);
    }

    return everyFrame(tickFrame);
  }, [
    audioLevelRef,
    audioBandsRef,
    rootRef,
    np?.playing,
    np?.title,
    np?.position,
    np?.updatedAtMs,
    localOverride?.playing,
    localOverride?.title,
    lines,
    settings.reduceMotion,
    settings.gameModeLowGpu,
    settings.syncOffsetMs,
    settings.ambientIdle,
  ]);

  return { idx, sung, restOpacity };
}
