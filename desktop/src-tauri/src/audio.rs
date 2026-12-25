// Turns raw loudness into the 0..1 glow pulse, plus system-audio capture for macOS and Linux.
// Loudness is computed in memory only. No audio is ever saved or sent.

/// Self-levelling meter so both quiet acoustic tracks and loud drops pulse cleanly.
pub struct LevelMeter {
    floor: f32,
    peak: f32,
    smooth: f32,
}

impl LevelMeter {
    pub fn new() -> Self {
        Self { floor: 0.01, peak: 0.15, smooth: 0.0 }
    }

    pub fn push(&mut self, rms: f32) -> f32 {
        self.floor = (self.floor * 0.992 + rms * 0.008).min(rms + 0.005);
        self.peak = (self.peak * 0.995).max(rms).max(self.floor + 0.06);
        let norm = ((rms - self.floor) / (self.peak - self.floor)).clamp(0.0, 1.0);
        self.smooth += (norm - self.smooth) * if norm > self.smooth { 0.55 } else { 0.14 };
        self.smooth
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

    /// Sum of squares and sample count since the last read.
    static SUM: Mutex<(f64, usize)> = Mutex::new((0.0, 0));

    unsafe extern "C-unwind" fn on_audio(
        _device: AudioObjectID,
        _now: NonNull<AudioTimeStamp>,
        input: NonNull<AudioBufferList>,
        _input_time: NonNull<AudioTimeStamp>,
        _output: NonNull<AudioBufferList>,
        _output_time: NonNull<AudioTimeStamp>,
        _client: *mut c_void,
    ) -> i32 {
        let list = input.as_ref();
        let buffers = std::slice::from_raw_parts(list.mBuffers.as_ptr(), list.mNumberBuffers as usize);
        let (mut sum, mut count) = (0.0f64, 0usize);
        for buffer in buffers {
            if buffer.mData.is_null() {
                continue;
            }
            // Process taps always deliver 32-bit float samples.
            let samples = std::slice::from_raw_parts(
                buffer.mData as *const f32,
                buffer.mDataByteSize as usize / std::mem::size_of::<f32>(),
            );
            sum += samples.iter().map(|&s| (s as f64) * (s as f64)).sum::<f64>();
            count += samples.len();
        }
        // try_lock: the realtime audio thread must never wait.
        if let Ok(mut total) = SUM.try_lock() {
            total.0 += sum;
            total.1 += count;
        }
        0
    }

    pub struct Capture {
        tap: AudioObjectID,
        device: AudioObjectID,
        proc_id: AudioDeviceIOProcID,
    }

    fn check(what: &str, status: i32) -> Result<(), String> {
        if status == 0 { Ok(()) } else { Err(format!("{what} failed ({status})")) }
    }

    fn key(name: &CStr) -> objc2::rc::Retained<NSString> {
        NSString::from_str(name.to_str().unwrap_or_default())
    }

    impl Capture {
        pub fn new() -> Result<Self, String> {
            unsafe {
                let tap_desc = CATapDescription::initStereoGlobalTapButExcludeProcesses(
                    CATapDescription::alloc(),
                    &NSArray::new(),
                );
                tap_desc.setName(&NSString::from_str("Lumos glow"));
                tap_desc.setPrivate(true);
                tap_desc.setMuteBehavior(CATapMuteBehavior::Unmuted);

                let mut capture = Self { tap: 0, device: 0, proc_id: None };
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
                Ok(capture)
            }
        }

        /// Loudness of everything played since the last call.
        pub fn read(&mut self, wait: Duration) -> Result<f32, String> {
            std::thread::sleep(wait);
            let (sum, count) = std::mem::take(&mut *SUM.lock().map_err(|e| e.to_string())?);
            Ok(if count > 0 { (sum / count as f64).sqrt() as f32 } else { 0.0 })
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

    const RATE: usize = 11_025;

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

        pub fn read(&mut self, wait: Duration) -> Result<f32, String> {
            let samples = (RATE as f64 * wait.as_secs_f64()) as usize;
            let mut buf = vec![0u8; samples * 2];
            self.stdout.read_exact(&mut buf).map_err(|e| format!("parec: {e}"))?;
            let sum: f64 = buf
                .chunks_exact(2)
                .map(|b| (i16::from_le_bytes([b[0], b[1]]) as f64 / 32768.0).powi(2))
                .sum();
            let rms = (sum / samples as f64).sqrt() as f32;
            // The monitor stays on the old device after the user switches outputs, so reopen on long silence.
            if rms > 0.0 {
                self.last_sound = Instant::now();
            } else if self.last_sound.elapsed() > Duration::from_secs(15) {
                return Err("silent, reopening default output".into());
            }
            Ok(rms)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::LevelMeter;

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
}
