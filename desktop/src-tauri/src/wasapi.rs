// Audio level loop and the Windows WASAPI loopback reader (in-memory RMS only — NO audio is ever saved or sent).
// Stops immediately when `running` becomes false and suppresses redundant IPC emits when silent.

use crate::audio::LevelMeter;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter};

pub fn spawn_wasapi_loop(app: AppHandle, shared_level: Arc<AtomicU32>, running: Arc<AtomicBool>) {
    thread::spawn(move || {
        while running.load(Ordering::Relaxed) {
            if let Err(err) = run_loopback(&app, &shared_level, &running) {
                eprintln!("lumos audio loopback retry: {err}");
                for _ in 0..20 {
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
    let mut last_emitted: f32 = -1.0;
    while running.load(Ordering::Relaxed) {
        let level = meter.push(capture.read(Duration::from_millis(45))?);
        publish(app, shared_level, level, &mut last_emitted);
    }
    Ok(())
}

fn publish(app: &AppHandle, shared_level: &AtomicU32, level: f32, last_emitted: &mut f32) {
    shared_level.store(level.to_bits(), Ordering::Relaxed);
    if (level - *last_emitted).abs() >= 0.015 {
        *last_emitted = level;
        let _ = app.emit("audio-level", level);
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
        let channels = fmt.nChannels.max(1) as usize;
        let bits = fmt.wBitsPerSample;
        let is_float = fmt.wFormatTag == 3 || fmt.wFormatTag == 0xFFFE;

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

        let capture: IAudioCaptureClient = audio_client
            .GetService()
            .map_err(|e| format!("GetService IAudioCaptureClient: {e}"))?;

        audio_client.Start().map_err(|e| format!("Start: {e}"))?;

        let mut meter = LevelMeter::new();
        let mut last_emitted: f32 = -1.0;
        let mut quiet_ticks: u32 = 0;

        while running.load(Ordering::Relaxed) {
            // Back off when silent to keep CPU and WebView2 GC near zero.
            let sleep_ms = if quiet_ticks > 20 { 120 } else { 45 };
            thread::sleep(Duration::from_millis(sleep_ms));
            if !running.load(Ordering::Relaxed) {
                break;
            }

            let mut packet_len = capture.GetNextPacketSize().unwrap_or(0);
            let mut sum_sq: f64 = 0.0;
            let mut samples: usize = 0;

            while packet_len > 0 {
                let mut data_ptr = std::ptr::null_mut();
                let mut num_frames = 0u32;
                let mut flags = 0u32;
                if capture
                    .GetBuffer(&mut data_ptr, &mut num_frames, &mut flags, None, None)
                    .is_ok()
                {
                    let total = (num_frames as usize) * channels;
                    if !data_ptr.is_null() && total > 0 {
                        if bits == 32 && is_float {
                            let slice = std::slice::from_raw_parts(data_ptr as *const f32, total);
                            for &v in slice {
                                let vf = v as f64;
                                sum_sq += vf * vf;
                            }
                            samples += total;
                        } else if bits == 16 {
                            let slice = std::slice::from_raw_parts(data_ptr as *const i16, total);
                            for &v in slice {
                                let vf = (v as f64) / 32768.0;
                                sum_sq += vf * vf;
                            }
                            samples += total;
                        }
                    }
                    let _ = capture.ReleaseBuffer(num_frames);
                }
                packet_len = capture.GetNextPacketSize().unwrap_or(0);
            }

            let rms = if samples > 0 {
                (sum_sq / samples as f64).sqrt() as f32
            } else {
                0.0
            };

            if rms < 0.002 {
                quiet_ticks = quiet_ticks.saturating_add(1);
            } else {
                quiet_ticks = 0;
            }

            publish(app, shared_level, meter.push(rms), &mut last_emitted);
        }

        let _ = audio_client.Stop();
        CoUninitialize();
        Ok(())
    }
}
