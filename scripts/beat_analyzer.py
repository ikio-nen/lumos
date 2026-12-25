#!/usr/bin/env python3
"""
Lumos Beat & Waveform Analyzer (zero external dependencies — Python stdlib only).

Mirrors Lumos's Rust `BandAnalyzer` DSP (`desktop/src-tauri/src/audio.rs`):
  - 2nd-order Butterworth low-pass biquad at 145 Hz for tight kick-drum isolation
  - 3-band crossover (sub-bass / mid / treble)
  - Adaptive rolling ~1s mean + variance onset detector with 210 ms refractory lock
  - Median inter-beat interval BPM estimator
  - Peak-preserving 32-point waveform snapshots

Usage:
  python scripts/beat_analyzer.py --demo
  python scripts/beat_analyzer.py path/to/song.wav
  python scripts/beat_analyzer.py path/to/song.wav --json beats.json
"""

from __future__ import annotations

import argparse
import json
import math
import statistics
import struct
import sys
import wave
from collections import deque

ENERGY_HISTORY = 56
MIN_BEAT_INTERVAL_SEC = 0.21
WAVEFORM_POINTS = 32


class LevelMeter:
    def __init__(self) -> None:
        self.floor = 0.01
        self.peak = 0.15
        self.smooth = 0.0

    def push(self, rms: float) -> float:
        self.floor = min(self.floor * 0.992 + rms * 0.008, rms + 0.005)
        self.peak = max(self.peak * 0.995, rms, self.floor + 0.06)
        norm = max(0.0, min(1.0, (rms - self.floor) / (self.peak - self.floor)))
        self.smooth += (norm - self.smooth) * (0.55 if norm > self.smooth else 0.14)
        return self.smooth


class BiquadLowPass:
    """2nd-order Butterworth low-pass filter (-12 dB/oct)."""

    def __init__(self, sample_rate: float, cutoff_hz: float) -> None:
        w0 = 2.0 * math.pi * cutoff_hz / max(8000.0, sample_rate)
        cos_w0 = math.cos(w0)
        sin_w0 = math.sin(w0)
        alpha = sin_w0 / (2.0 * math.sqrt(0.5))
        a0 = 1.0 + alpha
        self.b0 = ((1.0 - cos_w0) * 0.5) / a0
        self.b1 = (1.0 - cos_w0) / a0
        self.b2 = ((1.0 - cos_w0) * 0.5) / a0
        self.a1 = (-2.0 * cos_w0) / a0
        self.a2 = (1.0 - alpha) / a0
        self.z1 = 0.0
        self.z2 = 0.0

    def process(self, x: float) -> float:
        y = self.b0 * x + self.z1
        self.z1 = self.b1 * x - self.a1 * y + self.z2
        self.z2 = self.b2 * x - self.a2 * y
        return y


class BandAnalyzer:
    def __init__(self, sample_rate: int) -> None:
        self.sr = float(max(8000, sample_rate))
        self.lp_sub = BiquadLowPass(self.sr, 145.0)
        self.lp_high = 0.0
        self.a_high = 1.0 - math.exp(-2.0 * math.pi * 2600.0 / self.sr)
        self.m_all = LevelMeter()
        self.m_low = LevelMeter()
        self.m_mid = LevelMeter()
        self.m_high = LevelMeter()
        self.bass_hist: deque[float] = deque(maxlen=ENERGY_HISTORY)
        self.prev_bass = 0.0
        self.prev_mid = 0.0
        self.last_beat_sec = -10.0
        self.intervals: deque[float] = deque(maxlen=8)
        self.bpm = 0.0
        self.beat = 0.0
        self.total_samples = 0

    def analyze_chunk(self, samples: list[float]) -> dict:
        low_sq = mid_sq = high_sq = all_sq = 0.0
        for s in samples:
            low = self.lp_sub.process(s)
            self.lp_high += self.a_high * (s - self.lp_high)
            high = s - self.lp_high
            mid = s - low - high
            low_sq += low * low
            mid_sq += mid * mid
            high_sq += high * high
            all_sq += s * s
        n = max(1, len(samples))
        self.total_samples += len(samples)
        rms_all = math.sqrt(all_sq / n)
        rms_low = math.sqrt(low_sq / n)
        rms_mid = math.sqrt(mid_sq / n)
        rms_high = math.sqrt(high_sq / n)

        level = self.m_all.push(rms_all)
        bass = self.m_low.push(rms_low)
        mid = self.m_mid.push(rms_mid)
        treble = self.m_high.push(rms_high)

        if self.bass_hist:
            mean = sum(self.bass_hist) / len(self.bass_hist)
            var = sum((v - mean) ** 2 for v in self.bass_hist) / len(self.bass_hist)
            stddev = math.sqrt(var)
        else:
            mean, stddev = bass, 0.08

        bass_flux = bass - self.prev_bass
        mid_flux = mid - self.prev_mid
        self.prev_bass = bass
        self.prev_mid = mid

        onset = max(0.0, bass_flux) * 0.78 + max(0.0, mid_flux) * 0.22
        now_sec = self.total_samples / self.sr
        dyn_thresh = min(0.92, mean + (0.11 + stddev * 0.95))
        energy_hit = bass > 0.24 and (bass > dyn_thresh or (onset > 0.085 and bass > mean + 0.03))
        is_beat = False

        if energy_hit and (now_sec - self.last_beat_sec) >= MIN_BEAT_INTERVAL_SEC:
            punch = max(0.0, min(1.0, max(0.0, bass - mean) * 1.8 + onset * 2.2))
            self.beat = max(0.68, min(1.0, 0.68 + punch * 0.32))
            dt = now_sec - self.last_beat_sec
            self.last_beat_sec = now_sec
            is_beat = True
            if 0.28 <= dt <= 1.2:
                self.intervals.append(dt)
                if len(self.intervals) >= 3:
                    est = max(60.0, min(200.0, 60.0 / statistics.median(self.intervals)))
                    self.bpm = est if self.bpm < 1.0 else self.bpm * 0.75 + est * 0.25
        else:
            self.beat *= 0.82

        self.bass_hist.append(bass)

        # Peak-preserving 32-point waveform
        waveform = []
        for i in range(WAVEFORM_POINTS):
            start = (i * len(samples)) // WAVEFORM_POINTS
            end = max(start + 1, min(len(samples), ((i + 1) * len(samples)) // WAVEFORM_POINTS))
            peak = max(samples[start:end], key=abs) if start < len(samples) else 0.0
            waveform.append(round(max(-1.0, min(1.0, peak * 2.4)), 3))

        return {
            "t": round(now_sec, 3),
            "level": round(level, 3),
            "bass": round(bass, 3),
            "mid": round(mid, 3),
            "treble": round(treble, 3),
            "beat": round(self.beat, 3),
            "isBeat": is_beat,
            "bpm": round(self.bpm),
            "waveform": waveform,
        }


def load_wav_mono(path: str) -> tuple[int, list[float]]:
    with wave.open(path, "rb") as wf:
        sr = wf.getframerate()
        ch = wf.getnchannels()
        width = wf.getsampwidth()
        frames = wf.readframes(wf.getnframes())
    if width == 2:
        raw = struct.unpack(f"<{len(frames) // 2}h", frames)
        norm = 32768.0
    elif width == 1:
        raw = [b - 128 for b in frames]
        norm = 128.0
    else:
        raise ValueError(f"Unsupported WAV sample width: {width * 8}-bit (export as 16-bit PCM WAV)")
    mono = []
    for i in range(0, len(raw), ch):
        mono.append(sum(raw[i : i + ch]) / (ch * norm))
    return sr, mono


def generate_demo_track(bpm: float = 120.0, seconds: float = 6.0, sr: int = 44100) -> tuple[int, list[float]]:
    beat_period = 60.0 / bpm
    samples = []
    phase = 0.0
    for i in range(int(sr * seconds)):
        t = i / sr
        in_beat = t % beat_period
        kick_env = math.exp(-in_beat * 22.0) if in_beat < 0.18 else 0.0
        freq = 54.0 + 68.0 * kick_env
        phase += (2.0 * math.pi * freq) / sr
        kick = math.sin(phase) * kick_env * 0.85
        pad = math.sin(2.0 * math.pi * 220.0 * t) * 0.04 + math.sin(2.0 * math.pi * 330.0 * t) * 0.03
        samples.append(max(-1.0, min(1.0, kick + pad)))
    return sr, samples


def main() -> int:
    parser = argparse.ArgumentParser(description="Analyze audio waveforms and beats using Lumos's exact DSP.")
    parser.add_argument("wav", nargs="?", help="Path to a 16-bit PCM .wav file")
    parser.add_argument("--demo", action="store_true", help="Run on a synthetic 120 BPM kick track")
    parser.add_argument("--bpm", type=float, default=120.0, help="BPM for --demo mode (default 120)")
    parser.add_argument("--window-ms", type=int, default=20, help="Analysis frame size in ms (default 20)")
    parser.add_argument("--json", dest="json_out", help="Write full beat + waveform JSON to this path")
    args = parser.parse_args()

    if not args.demo and not args.wav:
        parser.print_help()
        return 1

    if args.demo:
        sr, samples = generate_demo_track(bpm=args.bpm)
        label = f"synthetic {args.bpm:.0f} BPM demo (6.0s)"
    else:
        sr, samples = load_wav_mono(args.wav)
        label = args.wav

    hop = max(128, int(sr * args.window_ms / 1000))
    analyzer = BandAnalyzer(sr)
    frames = []
    beats = []

    for i in range(0, len(samples), hop):
        chunk = samples[i : i + hop]
        if len(chunk) < hop // 2:
            break
        res = analyzer.analyze_chunk(chunk)
        frames.append(res)
        if res["isBeat"]:
            beats.append(res["t"])

    est_bpm = frames[-1]["bpm"] if frames else 0
    print(f"Lumos Beat & Waveform Analyzer")
    print(f"Source: {label} ({sr} Hz, {len(samples) / sr:.2f}s)")
    print(f"Detected beats: {len(beats)} | Estimated BPM: {est_bpm or 'N/A'}")
    print(f"Beat timestamps (s): {', '.join(f'{t:.2f}' for t in beats[:20])}{' ...' if len(beats) > 20 else ''}")
    print("\nWaveform energy timeline (every 100ms, '*' = beat hit):")
    step = max(1, 100 // args.window_ms)
    blocks = " ▁▂▃▄▅▆▇█"
    for i in range(0, len(frames), step):
        seg = frames[i : i + step]
        peak_b = max(f["bass"] for f in seg)
        hit = any(f["isBeat"] for f in seg)
        bar_len = int(round(peak_b * 24))
        ch = blocks[min(len(blocks) - 1, int(peak_b * (len(blocks) - 1)))]
        mark = " * BEAT" if hit else ""
        print(f"  {seg[0]['t']:5.2f}s | {ch * bar_len:<24} | bass={peak_b:.2f}{mark}")

    if args.json_out:
        payload = {
            "source": label,
            "sampleRate": sr,
            "duration": round(len(samples) / sr, 3),
            "estimatedBpm": est_bpm,
            "beatTimestamps": beats,
            "frames": frames,
        }
        with open(args.json_out, "w", encoding="utf-8") as fp:
            json.dump(payload, fp, indent=2)
        print(f"\nSaved beat & waveform JSON to {args.json_out}")

    return 0


if __name__ == "__main__":
    sys.exit(main())
