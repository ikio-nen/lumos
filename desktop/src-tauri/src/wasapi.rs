// Audio level loop and the Windows WASAPI loopback reader (in-memory RMS only — NO audio is ever saved or sent).
// Stops immediately when `running` becomes false and suppresses redundant IPC emits when silent.

use crate::audio::AudioBands;
#[cfg(target_os = "windows")]
use crate::audio::BandAnalyzer;
#[cfg(not(target_os = "windows"))]
use crate::audio::LevelMeter;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

/// `AUDCLNT_BUFFERFLAGS_SILENT` — Windows signals the buffer holds silence (memory may be stale).
#[cfg(target_os = "windows")]
const AUDCLNT_BUFFERFLAGS_SILENT: u32 = 0x2;

#[cfg(any(target_os = "windows", test))]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum SampleFormat {
    Float32,
    Pcm16,
    Pcm24Packed,
    Pcm32 { valid_bits: u16 },
}

/// Decodes one interleaved buffer of PCM/float samples to finite clamped mono `f32` values.
/// Handles `f32`, `i16`, packed 24-bit `i24`, 24-in-32, and `i32` across any channel count.
#[cfg(any(target_os = "windows", test))]
pub(crate) fn decode_buffer_to_mono<F: FnMut(f32)>(
    bytes: &[u8],
    num_frames: usize,
    channels: usize,
    format: SampleFormat,
    mut on_sample: F,
) {
    let ch = channels.max(1);
    let inv_ch = 1.0 / ch as f32;
    match format {
        SampleFormat::Float32 => {
            let frame_bytes = ch * 4;
            for frame in bytes.chunks_exact(frame_bytes).take(num_frames) {
                let mut sum = 0.0f32;
                for s in frame.chunks_exact(4) {
                    let v = f32::from_le_bytes([s[0], s[1], s[2], s[3]]);
                    if v.is_finite() {
                        sum += v.clamp(-2.0, 2.0);
                    }
                }
                on_sample(sum * inv_ch);
            }
        }
        SampleFormat::Pcm16 => {
            let frame_bytes = ch * 2;
            for frame in bytes.chunks_exact(frame_bytes).take(num_frames) {
                let mut sum = 0.0f32;
                for s in frame.chunks_exact(2) {
                    sum += i16::from_le_bytes([s[0], s[1]]) as f32 / 32_768.0;
                }
                on_sample(sum * inv_ch);
            }
        }
        SampleFormat::Pcm24Packed => {
            let frame_bytes = ch * 3;
            for frame in bytes.chunks_exact(frame_bytes).take(num_frames) {
                let mut sum = 0.0f32;
                for s in frame.chunks_exact(3) {
                    // Sign-extend 24-bit little-endian integer into i32.
                    let raw = (i32::from_le_bytes([s[0], s[1], s[2], 0]) << 8) >> 8;
                    sum += raw as f32 / 8_388_608.0;
                }
                on_sample(sum * inv_ch);
            }
        }
        SampleFormat::Pcm32 { valid_bits } => {
            let frame_bytes = ch * 4;
            let shift = 32u16.saturating_sub(valid_bits.clamp(8, 32));
            for frame in bytes.chunks_exact(frame_bytes).take(num_frames) {
                let mut sum = 0.0f32;
                for s in frame.chunks_exact(4) {
                    // Left-justified integer PCM inside a 32-bit container (24-in-32 or 32-bit).
                    let raw = i32::from_le_bytes([s[0], s[1], s[2], s[3]]);
                    let aligned = if shift > 0 { (raw >> shift) << shift } else { raw };
                    sum += aligned as f32 / 2_147_483_648.0;
                }
                on_sample(sum * inv_ch);
            }
        }
    }
}

pub fn spawn_wasapi_loop(app: AppHandle, shared_level: Arc<AtomicU32>, running: Arc<AtomicBool>) {
    thread::spawn(move || {
        while running.load(Ordering::Relaxed) {
            if let Err(err) = run_loopback(&app, &shared_level, &running) {
                eprintln!("lumos audio loopback retry: {err}");
                for _ in 0..15 {
                    if !running.load(Ordering::Relaxed) {
                        return;
                    }
                    thread::sleep(Duration::from_millis(100));
                }
            }
        }
    });
}

#[cfg(not(target_os = "windows"))]
fn run_loopback(
    app: &AppHandle,
    shared_level: &Arc<AtomicU32>,
    running: &Arc<AtomicBool>,
) -> Result<(), String> {
    let mut capture = crate::audio::capture::Capture::new()?;
    let mut meter = LevelMeter::new();
    let mut last_emitted = AudioBands::default();
    let mut last_wave_emit = Instant::now();
    while running.load(Ordering::Relaxed) {
        let level = meter.push(capture.read(Duration::from_millis(45))?);
        let bands = AudioBands {
            level,
            bass: level,
            mid: level * 0.85,
            treble: level * 0.65,
            beat: if level > 0.72 { level } else { 0.0 },
            bpm: 0.0,
            waveform: vec![level * 0.5; crate::audio::WAVEFORM_POINTS],
        };
        publish(app, shared_level, bands, &mut last_emitted, &mut last_wave_emit);
    }
    Ok(())
}

fn publish(
    app: &AppHandle,
    shared_level: &AtomicU32,
    mut bands: AudioBands,
    last_emitted: &mut AudioBands,
    last_wave_emit: &mut Instant,
) {
    shared_level.store(bands.level.to_bits(), Ordering::Relaxed);
    let fresh_beat = bands.beat >= 0.64 && bands.beat > last_emitted.beat + 0.08;
    let changed = bands.max_diff(last_emitted) >= 0.012;
    if fresh_beat || changed {
        let _ = app.emit("audio-level", bands.level);
        // Send the 32-float waveform at ~30 Hz (or immediately on fresh beat) to stay light on older laptops.
        let send_wave = fresh_beat || last_wave_emit.elapsed() >= Duration::from_millis(33);
        if send_wave {
            *last_wave_emit = Instant::now();
            let _ = app.emit("audio-bands", &bands);
            *last_emitted = bands;
        } else {
            bands.waveform = last_emitted.waveform.clone();
            let _ = app.emit("audio-bands", &bands);
            *last_emitted = bands;
        }
    }
}

#[cfg(target_os = "windows")]
unsafe fn detect_sample_format(pwfx: *const windows::Win32::Media::Audio::WAVEFORMATEX) -> Option<SampleFormat> {
    use windows::Win32::Media::Audio::{WAVEFORMATEX, WAVEFORMATEXTENSIBLE};
    // KSDATAFORMAT_SUBTYPE_IEEE_FLOAT: {00000003-0000-0010-8000-00aa00389b71}
    const IEEE_FLOAT_DATA1: u32 = 0x0000_0003;
    // KSDATAFORMAT_SUBTYPE_PCM:        {00000001-0000-0010-8000-00aa00389b71}
    const PCM_DATA1: u32 = 0x0000_0001;
    const COMMON_TAIL: [u8; 8] = [0x80, 0x00, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71];

    let fmt: WAVEFORMATEX = *pwfx;
    let bits = fmt.wBitsPerSample;
    match fmt.wFormatTag {
        3 if bits == 32 => Some(SampleFormat::Float32),
        1 => match bits {
            16 => Some(SampleFormat::Pcm16),
            24 => Some(SampleFormat::Pcm24Packed),
            32 => Some(SampleFormat::Pcm32 { valid_bits: 32 }),
            _ => None,
        },
        0xFFFE if fmt.cbSize >= 22 => {
            let ext = &*(pwfx as *const WAVEFORMATEXTENSIBLE);
            let sub = ext.SubFormat;
            let is_common_tail = sub.data2 == 0x0000 && sub.data3 == 0x0010 && sub.data4 == COMMON_TAIL;
            let valid_bits = ext.Samples.wValidBitsPerSample;
            if is_common_tail && sub.data1 == IEEE_FLOAT_DATA1 && bits == 32 {
                Some(SampleFormat::Float32)
            } else if is_common_tail && sub.data1 == PCM_DATA1 {
                match bits {
                    16 => Some(SampleFormat::Pcm16),
                    24 => Some(SampleFormat::Pcm24Packed),
                    32 => Some(SampleFormat::Pcm32 {
                        valid_bits: if valid_bits == 0 { 32 } else { valid_bits },
                    }),
                    _ => None,
                }
            } else {
                None
            }
        }
        0xFFFE if bits == 32 => Some(SampleFormat::Float32),
        0xFFFE if bits == 16 => Some(SampleFormat::Pcm16),
        0xFFFE if bits == 24 => Some(SampleFormat::Pcm24Packed),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn run_loopback(
    app: &AppHandle,
    shared_level: &Arc<AtomicU32>,
    running: &Arc<AtomicBool>,
) -> Result<(), String> {
    use windows::Win32::Media::Audio::{
        eConsole, eRender, IAudioCaptureClient, IAudioClient, IMMDeviceEnumerator,
        MMDeviceEnumerator, AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK,
        WAVEFORMATEX,
    };
    use windows::Win32::System::Com::{
        CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
        COINIT_MULTITHREADED,
    };

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| format!("MMDeviceEnumerator: {e}"))?;

        let device = enumerator
            .GetDefaultAudioEndpoint(eRender, eConsole)
            .map_err(|e| format!("GetDefaultAudioEndpoint: {e}"))?;

        let audio_client: IAudioClient = device
            .Activate(CLSCTX_ALL, None)
            .map_err(|e| format!("Activate IAudioClient: {e}"))?;

        let pwfx = audio_client
            .GetMixFormat()
            .map_err(|e| format!("GetMixFormat: {e}"))?;

        let fmt: WAVEFORMATEX = *pwfx;
        let sample_rate = fmt.nSamplesPerSec;
        let channels = fmt.nChannels.max(1) as usize;
        let format_tag = fmt.wFormatTag;
        let bits_per_sample = fmt.wBitsPerSample;
        let block_align = (fmt.nBlockAlign as usize).max(channels * (bits_per_sample as usize / 8).max(1));
        let sample_fmt = detect_sample_format(pwfx);

        // 100ms ring buffer in 100ns units
        let init_res = audio_client.Initialize(
            AUDCLNT_SHAREMODE_SHARED,
            AUDCLNT_STREAMFLAGS_LOOPBACK,
            1_000_000,
            0,
            pwfx,
            None,
        );
        // Free mix format immediately after Initialize so no heap allocation leaks on success or error.
        CoTaskMemFree(Some(pwfx as *const _));
        init_res.map_err(|e| format!("Initialize loopback: {e}"))?;

        let Some(sample_fmt) = sample_fmt else {
            CoUninitialize();
            return Err(format!(
                "Unsupported WASAPI mix format: tag=0x{format_tag:x} bits={bits_per_sample} ch={channels}"
            ));
        };

        let capture: IAudioCaptureClient = audio_client
            .GetService()
            .map_err(|e| format!("GetService IAudioCaptureClient: {e}"))?;

        audio_client.Start().map_err(|e| format!("Start: {e}"))?;

        let mut analyzer = BandAnalyzer::new(sample_rate);
        let mut last_emitted = AudioBands { level: -1.0, ..Default::default() };
        let mut last_wave_emit = Instant::now();
        let mut quiet_ticks: u32 = 0;
        let mut loop_err: Option<String> = None;

        while running.load(Ordering::Relaxed) {
            // Back off when silent to keep CPU and WebView2 GC near zero; crisp ~60 Hz (16ms) polling while music plays.
            let sleep_ms = if quiet_ticks > 24 { 90 } else { 16 };
            thread::sleep(Duration::from_millis(sleep_ms));
            if !running.load(Ordering::Relaxed) {
                break;
            }

            let mut packet_len = match capture.GetNextPacketSize() {
                Ok(n) => n,
                Err(e) => {
                    loop_err = Some(format!("Audio device changed or stopped: {e}"));
                    break;
                }
            };

            while packet_len > 0 {
                let mut data_ptr = std::ptr::null_mut();
                let mut num_frames = 0u32;
                let mut flags = 0u32;
                match capture.GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None) {
                    Ok(()) => {
                        let frames = num_frames as usize;
                        // Honor AUDCLNT_BUFFERFLAGS_SILENT: never read stale ring-buffer bytes during silence.
                        if (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 {
                            for _ in 0..frames {
                                analyzer.feed(0.0);
                            }
                        } else if !data_ptr.is_null() && frames > 0 {
                            let byte_len = frames.saturating_mul(block_align);
                            let bytes = std::slice::from_raw_parts(data_ptr, byte_len);
                            decode_buffer_to_mono(bytes, frames, channels, sample_fmt, |mono| {
                                analyzer.feed(mono);
                            });
                        }
                        let _ = capture.ReleaseBuffer(num_frames);
                    }
                    Err(e) => {
                        loop_err = Some(format!("GetBuffer failed: {e}"));
                        break;
                    }
                }
                packet_len = match capture.GetNextPacketSize() {
                    Ok(n) => n,
                    Err(e) => {
                        loop_err = Some(format!("Audio device invalidated: {e}"));
                        break;
                    }
                };
            }

            if loop_err.is_some() {
                break;
            }

            let (rms, bands) = analyzer.flush();

            if rms < 0.0008 {
                quiet_ticks = quiet_ticks.saturating_add(1);
            } else {
                quiet_ticks = 0;
            }

            publish(app, shared_level, bands, &mut last_emitted, &mut last_wave_emit);
        }

        let _ = audio_client.Stop();
        CoUninitialize();
        if let Some(err) = loop_err {
            return Err(err);
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::{decode_buffer_to_mono, SampleFormat};

    #[test]
    fn decodes_float32_and_sanitizes_non_finite() {
        let mut bytes = Vec::new();
        for v in [0.5f32, -0.5, f32::NAN, f32::INFINITY] {
            bytes.extend_from_slice(&v.to_le_bytes());
        }
        let mut out = Vec::new();
        decode_buffer_to_mono(&bytes, 2, 2, SampleFormat::Float32, |s| out.push(s));
        assert_eq!(out.len(), 2);
        assert!(out[0].abs() < 1e-6);
        assert!(out[1].abs() < 1e-6);
    }

    #[test]
    fn decodes_pcm16_pcm24_packed_and_pcm32() {
        // 16-bit stereo: [+16384, +16384] -> +0.5
        let mut b16 = Vec::new();
        b16.extend_from_slice(&16_384i16.to_le_bytes());
        b16.extend_from_slice(&16_384i16.to_le_bytes());
        let mut out16 = Vec::new();
        decode_buffer_to_mono(&b16, 1, 2, SampleFormat::Pcm16, |s| out16.push(s));
        assert!((out16[0] - 0.5).abs() < 1e-4, "pcm16 got {:?}", out16);

        // 24-bit packed mono: +0x400000 -> +0.5
        let b24 = [0x00u8, 0x00, 0x40];
        let mut out24 = Vec::new();
        decode_buffer_to_mono(&b24, 1, 1, SampleFormat::Pcm24Packed, |s| out24.push(s));
        assert!((out24[0] - 0.5).abs() < 1e-4, "pcm24 got {:?}", out24);

        // 24-in-32 container mono: -0x40000000 -> -0.5
        let b32 = (-0x4000_0000i32).to_le_bytes();
        let mut out32 = Vec::new();
        decode_buffer_to_mono(&b32, 1, 1, SampleFormat::Pcm32 { valid_bits: 24 }, |s| out32.push(s));
        assert!((out32[0] + 0.5).abs() < 1e-4, "pcm32 got {:?}", out32);
    }
}
