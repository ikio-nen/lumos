// Turns raw loudness into the 0..1 glow pulse and 3-band bass/mid/treble/beat energy,
// plus system-audio capture for macOS and Linux.
// All analysis runs in memory only. No audio is ever saved or sent.

use serde::Serialize;

pub const WAVEFORM_POINTS: usize = 32;

#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioBands {
    pub level: f32,
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub beat: f32,
    pub bpm: f32,
    pub waveform: Vec<f32>,
}

impl AudioBands {
    pub fn max_diff(&self, other: &Self) -> f32 {
        let base = (self.level - other.level)
            .abs()
            .max((self.bass - other.bass).abs())
            .max((self.mid - other.mid).abs())
            .max((self.treble - other.treble).abs())
            .max((self.beat - other.beat).abs())
            .max(((self.bpm - other.bpm).abs()) * 0.02);
        let wave_diff = self
            .waveform
            .iter()
            .zip(other.waveform.iter())
            .map(|(a, b)| (a - b).abs())
            .fold(0.0f32, f32::max);
        base.max(wave_diff * 0.5)
    }
}

/// Self-levelling meter so both quiet acoustic tracks and loud drops pulse cleanly.
pub struct LevelMeter {
    floor: f32,
    peak: f32,
    smooth: f32,
}

impl LevelMeter {
    pub fn new() -> Self {
        Self { floor: 0.002, peak: 0.04, smooth: 0.0 }
    }

    pub fn push(&mut self, rms: f32) -> f32 {
        let rms = if rms.is_finite() { rms.max(0.0) } else { 0.0 };
        self.floor = (self.floor * 0.992 + rms * 0.008).min(rms + 0.0015).max(0.0004);
        // Tight adaptive minimum span so quiet laptop speakers track beats as vividly as loud headphones.
        self.peak = (self.peak * 0.994).max(rms).max(self.floor + 0.018);
        let norm = ((rms - self.floor) / (self.peak - self.floor)).clamp(0.0, 1.0);
        self.smooth += (norm - self.smooth) * if norm > self.smooth { 0.60 } else { 0.15 };
        self.smooth
    }
}

/// 2nd-order Butterworth low-pass biquad (-12 dB/oct) for tight kick-drum isolation.
struct BiquadLowPass {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1: f32,
    z2: f32,
}

impl BiquadLowPass {
    fn new(sample_rate: f32, cutoff_hz: f32) -> Self {
        let w0 = 2.0 * std::f32::consts::PI * cutoff_hz / sample_rate.max(8_000.0);
        let cos_w0 = w0.cos();
        let sin_w0 = w0.sin();
        let q = std::f32::consts::FRAC_1_SQRT_2;
        let alpha = sin_w0 / (2.0 * q);
        let a0 = 1.0 + alpha;
        Self {
            b0: ((1.0 - cos_w0) * 0.5) / a0,
            b1: (1.0 - cos_w0) / a0,
            b2: ((1.0 - cos_w0) * 0.5) / a0,
            a1: (-2.0 * cos_w0) / a0,
            a2: (1.0 - alpha) / a0,
            z1: 0.0,
            z2: 0.0,
        }
    }

    #[inline]
    fn process(&mut self, x: f32) -> f32 {
        let y = self.b0 * x + self.z1;
        self.z1 = self.b1 * x - self.a1 * y + self.z2;
        self.z2 = self.b2 * x - self.a2 * y;
        y
    }
}

const ENERGY_HISTORY: usize = 56; // ~0.9s - 1.1s at ~50-60 Hz flush rate
const MIN_BEAT_INTERVAL_SEC: f64 = 0.21; // ~285 BPM ceiling prevents double-triggering on boomy kicks

/// 3-band crossover + DC blocker + 2nd-order sub-bass kick isolator + SuperFlux-inspired adaptive beat detector +
/// live 32-point ephemeral waveform (zero audio ever saved or uploaded).
pub struct BandAnalyzer {
    sr: f32,
    dc_prev_x: f32,
    dc_prev_y: f32,
    lp_sub: BiquadLowPass,
    lp_high: f32,
    a_high: f32,
    low_sq: f64,
    mid_sq: f64,
    high_sq: f64,
    all_sq: f64,
    count: usize,
    total_samples: u64,
    m_all: LevelMeter,
    m_low: LevelMeter,
    m_mid: LevelMeter,
    m_high: LevelMeter,
    bass_history: [f32; ENERGY_HISTORY],
    hist_pos: usize,
    hist_len: usize,
    prev_bass: f32,
    prev_bass_2: f32,
    prev_mid: f32,
    last_beat_sec: f64,
    beat_intervals: [f64; 8],
    interval_pos: usize,
    interval_len: usize,
    bpm: f32,
    beat: f32,
    wave_bins: [f32; WAVEFORM_POINTS],
    wave_raw: Vec<f32>,
}

impl BandAnalyzer {
    pub fn new(sample_rate: u32) -> Self {
        let sr = (sample_rate.max(8_000)) as f32;
        let a_high = 1.0 - (-2.0 * std::f32::consts::PI * 2600.0 / sr).exp();
        Self {
            sr,
            dc_prev_x: 0.0,
            dc_prev_y: 0.0,
            lp_sub: BiquadLowPass::new(sr, 145.0),
            lp_high: 0.0,
            a_high,
            low_sq: 0.0,
            mid_sq: 0.0,
            high_sq: 0.0,
            all_sq: 0.0,
            count: 0,
            total_samples: 0,
            m_all: LevelMeter::new(),
            m_low: LevelMeter::new(),
            m_mid: LevelMeter::new(),
            m_high: LevelMeter::new(),
            bass_history: [0.0; ENERGY_HISTORY],
            hist_pos: 0,
            hist_len: 0,
            prev_bass: 0.0,
            prev_bass_2: 0.0,
            prev_mid: 0.0,
            last_beat_sec: -10.0,
            beat_intervals: [0.0; 8],
            interval_pos: 0,
            interval_len: 0,
            bpm: 0.0,
            beat: 0.0,
            wave_bins: [0.0; WAVEFORM_POINTS],
            wave_raw: Vec::with_capacity(2048),
        }
    }

    #[inline]
    pub fn feed(&mut self, sample: f32) {
        let x = if sample.is_finite() { sample.clamp(-2.0, 2.0) } else { 0.0 };
        // 1-pole DC blocker strips small DC bias found on some laptop Realtek/USB DACs.
        let clean = x - self.dc_prev_x + 0.995 * self.dc_prev_y;
        self.dc_prev_x = x;
        self.dc_prev_y = clean;
        let low = self.lp_sub.process(clean);
        self.lp_high += self.a_high * (clean - self.lp_high);
        let high = clean - self.lp_high;
        let mid = clean - low - high;
        self.low_sq += (low as f64) * (low as f64);
        self.mid_sq += (mid as f64) * (mid as f64);
        self.high_sq += (high as f64) * (high as f64);
        self.all_sq += (clean as f64) * (clean as f64);
        self.count += 1;
        self.total_samples += 1;
        if self.wave_raw.len() < 4096 {
            self.wave_raw.push(clean);
        }
    }

    fn update_waveform(&mut self) {
        let n = self.wave_raw.len();
        if n == 0 {
            for b in &mut self.wave_bins {
                *b *= 0.72;
            }
            return;
        }
        for i in 0..WAVEFORM_POINTS {
            let start = (i * n) / WAVEFORM_POINTS;
            let end = (((i + 1) * n) / WAVEFORM_POINTS).max(start + 1).min(n);
            // Peak-preserving signed sample keeps sharp kick transients visible in the mini oscilloscope.
            let mut peak = 0.0f32;
            for &s in &self.wave_raw[start..end] {
                if s.abs() > peak.abs() {
                    peak = s;
                }
            }
            let norm = (peak * 2.4).clamp(-1.0, 1.0);
            self.wave_bins[i] = self.wave_bins[i] * 0.25 + norm * 0.75;
        }
        self.wave_raw.clear();
    }

    fn record_beat_interval(&mut self, now_sec: f64) {
        let dt = now_sec - self.last_beat_sec;
        self.last_beat_sec = now_sec;
        if (0.28..=1.2).contains(&dt) {
            self.beat_intervals[self.interval_pos] = dt;
            self.interval_pos = (self.interval_pos + 1) % self.beat_intervals.len();
            self.interval_len = (self.interval_len + 1).min(self.beat_intervals.len());
            if self.interval_len >= 3 {
                let mut sorted: Vec<f64> = self.beat_intervals[..self.interval_len].to_vec();
                sorted.sort_by(|a, b| a.partial_cmp(b).unwrap_or(std::cmp::Ordering::Equal));
                let med = sorted[sorted.len() / 2];
                let est = (60.0 / med).clamp(60.0, 200.0) as f32;
                self.bpm = if self.bpm < 1.0 { est } else { self.bpm * 0.75 + est * 0.25 };
            }
        }
    }

    pub fn flush(&mut self) -> (f32, AudioBands) {
        let (rms_all, rms_low, rms_mid, rms_high) = if self.count > 0 {
            let n = self.count as f64;
            (
                (self.all_sq / n).sqrt() as f32,
                (self.low_sq / n).sqrt() as f32,
                (self.mid_sq / n).sqrt() as f32,
                (self.high_sq / n).sqrt() as f32,
            )
        } else {
            (0.0, 0.0, 0.0, 0.0)
        };
        self.low_sq = 0.0;
        self.mid_sq = 0.0;
        self.high_sq = 0.0;
        self.all_sq = 0.0;
        self.count = 0;

        self.update_waveform();

        let level = self.m_all.push(rms_all);
        let bass = self.m_low.push(rms_low);
        let mid = self.m_mid.push(rms_mid);
        let treble = self.m_high.push(rms_high);

        // Adaptive sound-energy onset detector using rolling mean + variance over ~1s history.
        let (mean, stddev) = if self.hist_len > 0 {
            let sum: f32 = self.bass_history[..self.hist_len].iter().copied().sum();
            let mean = sum / self.hist_len as f32;
            let var: f32 = self.bass_history[..self.hist_len]
                .iter()
                .map(|&v| {
                    let d = v - mean;
                    d * d
                })
                .sum::<f32>()
                / self.hist_len as f32;
            (mean, var.sqrt())
        } else {
            (bass, 0.08)
        };

        let bass_flux = bass - self.prev_bass.min(self.prev_bass_2);
        let mid_flux = mid - self.prev_mid;
        self.prev_bass_2 = self.prev_bass;
        self.prev_bass = bass;
        self.prev_mid = mid;

        // Weighted SuperFlux-inspired onset strength: sub-bass dominates, crisp snare/clap flux helps non-4/4 tracks.
        let onset = bass_flux.max(0.0) * 0.78 + mid_flux.max(0.0) * 0.22;
        let now_sec = self.total_samples as f64 / self.sr as f64;
        let dyn_thresh = (mean + (0.10 + stddev * 0.90)).min(0.90);
        let audible_gate = rms_all >= 0.0008;
        let energy_hit = audible_gate && bass > 0.20 && (bass > dyn_thresh || (onset > 0.09 && bass > mean + 0.03));

        if energy_hit && (now_sec - self.last_beat_sec) >= MIN_BEAT_INTERVAL_SEC {
            let punch = ((bass - mean).max(0.0) * 1.85 + onset * 2.1).clamp(0.0, 1.0);
            self.beat = (0.68 + punch * 0.32).clamp(0.68, 1.0);
            self.record_beat_interval(now_sec);
        } else {
            // Smooth musical exponential release (~140-180ms tail at 60 Hz).
            self.beat *= 0.82;
        }

        // Push current bass energy AFTER threshold comparison so the kick never masks itself.
        self.bass_history[self.hist_pos] = bass;
        self.hist_pos = (self.hist_pos + 1) % ENERGY_HISTORY;
        self.hist_len = (self.hist_len + 1).min(ENERGY_HISTORY);

        if rms_all < 0.0008 {
            if self.beat < 0.02 {
                self.beat = 0.0;
            }
            if (now_sec - self.last_beat_sec) > 3.5 {
                self.bpm = 0.0;
                self.interval_len = 0;
            }
        }

        let combined_level = (level * 0.38 + bass * 0.62 + self.beat * 0.30).clamp(0.0, 1.0);
        (
            rms_all,
            AudioBands {
                level: combined_level,
                bass,
                mid,
                treble,
                beat: self.beat,
                bpm: self.bpm.round(),
                waveform: self.wave_bins.to_vec(),
            },
        )
    }
}

/// System-wide output capture through a Core Audio process tap. Never opens a microphone.
#[cfg(target_os = "macos")]
pub mod capture {
    use objc2::runtime::AnyObject;
    use objc2::AnyThread;
    use objc2_core_audio::*;
    use objc2_core_audio_types::{AudioBufferList, AudioTimeStamp};
    use objc2_core_foundation::CFDictionary;
    use objc2_foundation::{NSArray, NSDictionary, NSNumber, NSString};
    use std::ffi::{c_void, CStr};
    use std::ptr::NonNull;
    use std::sync::Mutex;
    use std::time::Duration;

    /// Mono samples since the last read. Never grows past this, so the audio thread never allocates.
    const MAX_SAMPLES: usize = 32_768;
    static SAMPLES: Mutex<Vec<f32>> = Mutex::new(Vec::new());

    unsafe extern "C-unwind" fn on_audio(
        _device: AudioObjectID,
        _now: NonNull<AudioTimeStamp>,
        input: NonNull<AudioBufferList>,
        _input_time: NonNull<AudioTimeStamp>,
        _output: NonNull<AudioBufferList>,
        _output_time: NonNull<AudioTimeStamp>,
        _client: *mut c_void,
    ) -> i32 {
        // The stereo tap delivers one interleaved buffer.
        let list = input.as_ref();
        let buffer = &list.mBuffers[0];
        if list.mNumberBuffers == 0 || buffer.mData.is_null() {
            return 0;
        }
        // Process taps always deliver 32-bit float samples.
        let samples = std::slice::from_raw_parts(
            buffer.mData as *const f32,
            buffer.mDataByteSize as usize / std::mem::size_of::<f32>(),
        );
        let channels = buffer.mNumberChannels.max(1) as usize;
        // try_lock: the realtime audio thread must never wait.
        if let Ok(mut out) = SAMPLES.try_lock() {
            let room = out.capacity() - out.len();
            out.extend(samples.chunks_exact(channels).take(room).map(|f| f.iter().sum::<f32>() / channels as f32));
        }
        0
    }

    pub struct Capture {
        tap: AudioObjectID,
        device: AudioObjectID,
        proc_id: AudioDeviceIOProcID,
        rate: u32,
        /// Swapped with `SAMPLES` on each read, so the lock is held only for an instant.
        spare: Vec<f32>,
    }

    fn check(what: &str, status: i32) -> Result<(), String> {
        if status == 0 { Ok(()) } else { Err(format!("{what} failed ({status})")) }
    }

    fn key(name: &CStr) -> objc2::rc::Retained<NSString> {
        NSString::from_str(name.to_str().unwrap_or_default())
    }

    fn sample_rate(device: AudioObjectID) -> Result<u32, String> {
        let address = AudioObjectPropertyAddress {
            mSelector: kAudioDevicePropertyNominalSampleRate,
            mScope: kAudioObjectPropertyScopeGlobal,
            mElement: kAudioObjectPropertyElementMain,
        };
        let mut rate = 0.0f64;
        let mut size = std::mem::size_of::<f64>() as u32;
        check("Audio sample rate", unsafe {
            AudioObjectGetPropertyData(
                device,
                NonNull::from(&address),
                0,
                std::ptr::null(),
                NonNull::from(&mut size),
                NonNull::from(&mut rate).cast(),
            )
        })?;
        Ok(rate as u32)
    }

    impl Capture {
        pub fn new() -> Result<Self, String> {
            *SAMPLES.lock().map_err(|e| e.to_string())? = Vec::with_capacity(MAX_SAMPLES);
            unsafe {
                let tap_desc = CATapDescription::initStereoGlobalTapButExcludeProcesses(
                    CATapDescription::alloc(),
                    &NSArray::new(),
                );
                tap_desc.setName(&NSString::from_str("Lumos glow"));
                tap_desc.setPrivate(true);
                tap_desc.setMuteBehavior(CATapMuteBehavior::Unmuted);

                let mut capture = Self {
                    tap: 0,
                    device: 0,
                    proc_id: None,
                    rate: 0,
                    spare: Vec::with_capacity(MAX_SAMPLES),
                };
                check("Audio tap", AudioHardwareCreateProcessTap(Some(&tap_desc), &mut capture.tap))?;

                let tap_uid = tap_desc.UUID().UUIDString();
                let sub_tap = NSDictionary::<NSString, AnyObject>::from_slices::<NSString>(
                    &[&key(kAudioSubTapUIDKey)],
                    &[tap_uid.as_ref()],
                );
                let taps = NSArray::from_slice(&[&*sub_tap]);
                let uid = NSString::from_str(&format!("dev.lumos.glow.{tap_uid}"));
                let name = NSString::from_str("Lumos glow");
                let yes = NSNumber::new_bool(true);
                let desc = NSDictionary::<NSString, AnyObject>::from_slices::<NSString>(
                    &[
                        &key(kAudioAggregateDeviceUIDKey),
                        &key(kAudioAggregateDeviceNameKey),
                        &key(kAudioAggregateDeviceIsPrivateKey),
                        &key(kAudioAggregateDeviceTapAutoStartKey),
                        &key(kAudioAggregateDeviceTapListKey),
                    ],
                    &[uid.as_ref(), name.as_ref(), yes.as_ref(), yes.as_ref(), taps.as_ref()],
                );
                // NSDictionary is toll-free bridged to CFDictionary.
                let desc = &*(&*desc as *const NSDictionary<NSString, AnyObject> as *const CFDictionary);
                check("Audio device", AudioHardwareCreateAggregateDevice(desc, NonNull::from(&mut capture.device)))?;
                check(
                    "Audio callback",
                    AudioDeviceCreateIOProcID(
                        capture.device,
                        Some(on_audio),
                        std::ptr::null_mut(),
                        NonNull::from(&mut capture.proc_id),
                    ),
                )?;
                check("Audio start", AudioDeviceStart(capture.device, capture.proc_id))?;
                capture.rate = sample_rate(capture.device)?;
                Ok(capture)
            }
        }

        pub fn rate(&self) -> u32 {
            self.rate
        }

        /// Feeds every mono sample played since the last call.
        pub fn read(&mut self, wait: Duration, feed: impl FnMut(f32)) -> Result<(), String> {
            // Some outputs deliver less often than `wait`; an empty read would look like a gap in the music.
            for _ in 0..6 {
                std::thread::sleep(wait);
                std::mem::swap(&mut *SAMPLES.lock().map_err(|e| e.to_string())?, &mut self.spare);
                if !self.spare.is_empty() {
                    break;
                }
            }
            self.spare.drain(..).for_each(feed);
            Ok(())
        }
    }

    impl Drop for Capture {
        fn drop(&mut self) {
            unsafe {
                if self.proc_id.is_some() {
                    AudioDeviceStop(self.device, self.proc_id);
                    AudioDeviceDestroyIOProcID(self.device, self.proc_id);
                }
                if self.device != 0 {
                    AudioHardwareDestroyAggregateDevice(self.device);
                }
                if self.tap != 0 {
                    AudioHardwareDestroyProcessTap(self.tap);
                }
            }
        }
    }
}

/// Default output monitor through `parec`, which works on both PulseAudio and PipeWire.
#[cfg(target_os = "linux")]
pub mod capture {
    use crate::host;
    use std::io::Read;
    use std::process::{ChildStdout, Stdio};
    use std::time::{Duration, Instant};

    const RATE: u32 = 11_025;

    pub struct Capture {
        stdout: ChildStdout,
        last_sound: Instant,
    }

    impl Capture {
        pub fn new() -> Result<Self, String> {
            let mut cmd = host::command("parec");
            cmd.args(["--device=@DEFAULT_MONITOR@", "--raw", "--format=s16le", "--channels=1", "--latency-msec=40"])
                .arg("--client-name=Lumos")
                .arg(format!("--rate={RATE}"))
                .stdout(Stdio::piped());
            let stdout = host::start("parec", cmd).map_err(|e| format!("parec: {e}"))?.ok_or("No parec output")?;
            Ok(Self { stdout, last_sound: Instant::now() })
        }

        pub fn rate(&self) -> u32 {
            RATE
        }

        /// Feeds the next `wait` worth of mono samples, blocking until they have played.
        pub fn read(&mut self, wait: Duration, feed: impl FnMut(f32)) -> Result<(), String> {
            let samples = (RATE as f64 * wait.as_secs_f64()) as usize;
            let mut buf = vec![0u8; samples * 2];
            self.stdout.read_exact(&mut buf).map_err(|e| format!("parec: {e}"))?;
            // The monitor stays on the old device after the user switches outputs, so reopen on long silence.
            if buf.iter().any(|&b| b != 0) {
                self.last_sound = Instant::now();
            } else if self.last_sound.elapsed() > Duration::from_secs(15) {
                return Err("silent, reopening default output".into());
            }
            buf.chunks_exact(2).map(|b| i16::from_le_bytes([b[0], b[1]]) as f32 / 32_768.0).for_each(feed);
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{BandAnalyzer, LevelMeter};

    #[test]
    fn pulses_on_sound_and_settles_on_silence() {
        let mut meter = LevelMeter::new();
        for _ in 0..50 {
            meter.push(0.02);
        }
        let quiet = meter.push(0.02);
        let hit = (0..5).map(|_| meter.push(0.4)).last().unwrap();
        assert!(hit > quiet + 0.4, "beat should raise the glow: {quiet} -> {hit}");
        let rest = (0..200).map(|_| meter.push(0.0)).last().unwrap();
        assert!(rest < 0.01, "silence should settle: {rest}");
        assert!((0..500).all(|i| (0.0..=1.0).contains(&meter.push((i % 7) as f32 / 7.0))));
    }

    #[test]
    fn separates_low_and_high_energy() {
        let sr = 48_000;
        let mut low = BandAnalyzer::new(sr);
        let mut high = BandAnalyzer::new(sr);
        for n in 0..4800 {
            let t = n as f32 / sr as f32;
            low.feed((2.0 * std::f32::consts::PI * 80.0 * t).sin() * 0.4);
            high.feed((2.0 * std::f32::consts::PI * 6000.0 * t).sin() * 0.4);
        }
        let (_, b_low) = low.flush();
        let (_, b_high) = high.flush();
        assert!(b_low.bass > b_low.treble, "80Hz should favor bass: {b_low:?}");
        assert!(b_high.treble > b_high.bass, "6kHz should favor treble: {b_high:?}");
    }

    #[test]
    fn detects_periodic_120bpm_kicks_and_waveform() {
        // Windows and macOS run near 48 kHz; the Linux monitor is read at 11,025 Hz.
        for sr in [48_000u32, 11_025] {
            check_120bpm_kicks(sr);
        }
    }

    fn check_120bpm_kicks(sr: u32) {
        let frame = (sr / 50) as usize; // 20ms chunks (~50 Hz)
        let mut analyzer = BandAnalyzer::new(sr);
        let mut beats = 0usize;
        let mut prev_beat = 0.0f32;
        let mut last_bpm = 0.0f32;
        let mut saw_wave = false;
        // 4 seconds of synthetic 120 BPM kick drum (every 0.5s).
        for chunk in 0..200 {
            let t0 = chunk as f32 * 0.02;
            let in_beat = t0 % 0.5;
            let env = if in_beat < 0.12 { (-in_beat * 26.0).exp() } else { 0.0 };
            for i in 0..frame {
                let t = t0 + i as f32 / sr as f32;
                let s = (2.0 * std::f32::consts::PI * 62.0 * t).sin() * env * 0.8 + 0.01 * (t * 440.0).sin();
                analyzer.feed(s);
            }
            let (_, bands) = analyzer.flush();
            if bands.beat >= 0.68 && bands.beat > prev_beat + 0.15 {
                beats += 1;
            }
            prev_beat = bands.beat;
            if bands.bpm > 0.0 {
                last_bpm = bands.bpm;
            }
            if bands.waveform.iter().any(|&v| v.abs() > 0.1) {
                saw_wave = true;
            }
        }
        assert!(saw_wave, "waveform should capture live peaks");
        assert!((6..=9).contains(&beats), "expected ~8 beats in 4s @ 120 BPM, {sr} Hz, got {beats}");
        assert!((105.0..=135.0).contains(&last_bpm), "expected ~120 BPM estimate at {sr} Hz, got {last_bpm}");
    }

    #[test]
    fn detects_quiet_laptop_kicks_and_ignores_nan_or_silence() {
        let sr = 48_000u32;
        let frame = 960usize;
        let mut analyzer = BandAnalyzer::new(sr);
        let mut beats = 0usize;
        let mut prev_beat = 0.0f32;
        // Inject NaN/Inf garbage first — analyzer must remain finite and silent.
        for _ in 0..frame {
            analyzer.feed(f32::NAN);
            analyzer.feed(f32::INFINITY);
        }
        let (_, clean) = analyzer.flush();
        assert!(clean.level.is_finite() && clean.beat == 0.0);

        // 4 seconds of very quiet 120 BPM kicks (amp 0.06, simulating low laptop volume).
        for chunk in 0..200 {
            let t0 = chunk as f32 * 0.02;
            let in_beat = t0 % 0.5;
            let env = if in_beat < 0.12 { (-in_beat * 26.0).exp() } else { 0.0 };
            for i in 0..frame {
                let t = t0 + i as f32 / sr as f32;
                let s = (2.0 * std::f32::consts::PI * 62.0 * t).sin() * env * 0.06;
                analyzer.feed(s);
            }
            let (_, bands) = analyzer.flush();
            if bands.beat >= 0.68 && bands.beat > prev_beat + 0.15 {
                beats += 1;
            }
            prev_beat = bands.beat;
        }
        assert!((6..=9).contains(&beats), "expected quiet kicks to detect ~8 beats, got {beats}");
    }
}
