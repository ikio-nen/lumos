// macOS now-playing via the bundled MediaRemoteAdapter (BSD-3, github.com/ungive/mediaremote-adapter).
// macOS 15.4+ only lets Apple-signed programs read MediaRemote, so /usr/bin/perl loads the adapter for us.

use crate::host;
use crate::smtc::{now_ms, NowPlayingPayload, SmtcStatus, OWN_ALBUM};
use serde::Deserialize;
use std::io::{BufRead, BufReader};
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

const STREAM: &str = "mediaremote";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Track {
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    bundle_identifier: Option<String>,
    parent_application_bundle_identifier: Option<String>,
    playing: Option<bool>,
    playback_rate: Option<f64>,
    duration_micros: Option<f64>,
    elapsed_time_micros: Option<f64>,
    timestamp_epoch_micros: Option<f64>,
    artwork_data: Option<String>,
    artwork_mime_type: Option<String>,
}

#[derive(Deserialize)]
struct Message {
    payload: Track,
}

impl Track {
    fn into_payload(self, now: i64) -> Option<NowPlayingPayload> {
        let title = self.title.filter(|t| !t.is_empty())?;
        if self.album.as_deref() == Some(OWN_ALBUM) {
            return None;
        }
        let playing = self.playing.unwrap_or(false);
        let duration = self.duration_micros.unwrap_or(0.0).max(0.0) / 1e6;
        let mut position = self.elapsed_time_micros.unwrap_or(0.0).max(0.0) / 1e6;
        // elapsedTime was true at `timestamp`; players only report again on play, pause or seek.
        if let (true, Some(ts)) = (playing, self.timestamp_epoch_micros) {
            let rate = self.playback_rate.filter(|r| *r > 0.0).unwrap_or(1.0);
            position += ((now as f64) / 1000.0 - ts / 1e6).max(0.0) * rate;
        }
        if duration > 0.0 {
            position = position.min(duration);
        }
        let thumbnail_data_url = self
            .artwork_data
            .map(|data| data.split_whitespace().collect::<String>())
            .filter(|data| !data.is_empty())
            .map(|data| {
                let mime = self.artwork_mime_type.as_deref().unwrap_or("image/jpeg");
                format!("data:{mime};base64,{data}")
            });
        Some(NowPlayingPayload {
            source_app: self.parent_application_bundle_identifier.or(self.bundle_identifier),
            title,
            artist: self.artist.unwrap_or_default(),
            album: self.album.unwrap_or_default(),
            duration,
            position,
            playing,
            thumbnail_data_url,
            updated_at_ms: now,
        })
    }
}

fn adapter() -> Result<Command, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let contents = exe.parent().and_then(|p| p.parent()).unwrap_or(&exe).to_path_buf();
    let mut dirs = vec![(contents.join("Resources"), contents.join("Frameworks"))];
    if cfg!(debug_assertions) {
        let vendor = PathBuf::from(concat!(env!("CARGO_MANIFEST_DIR"), "/vendor"));
        dirs.push((vendor.clone(), vendor));
    }
    for (resources, frameworks) in dirs {
        let script = resources.join("mediaremote-adapter.pl");
        let framework = frameworks.join("MediaRemoteAdapter.framework");
        if script.exists() && framework.exists() {
            let mut cmd = host::command("/usr/bin/perl");
            cmd.arg(script).arg(framework);
            return Ok(cmd);
        }
    }
    Err("Media helper is missing from the app bundle. Reinstall Lumos.".into())
}

pub struct Reader {
    latest: Arc<Mutex<Option<Track>>>,
    alive: Arc<AtomicBool>,
}

impl Reader {
    pub fn new() -> Result<Self, String> {
        let mut cmd = adapter()?;
        cmd.args(["stream", "--no-diff", "--micros", "--debounce=100"]).stdout(Stdio::piped());
        let stdout = host::start(STREAM, cmd).map_err(|e| e.to_string())?.ok_or("No adapter output")?;
        let latest = Arc::new(Mutex::new(None));
        let alive = Arc::new(AtomicBool::new(true));
        let (out, flag) = (latest.clone(), alive.clone());
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                if let Ok(msg) = serde_json::from_str::<Message>(&line) {
                    if let Ok(mut guard) = out.lock() {
                        *guard = Some(msg.payload);
                    }
                }
            }
            flag.store(false, Ordering::Relaxed);
        });
        Ok(Self { latest, alive })
    }

    pub fn is_alive(&self) -> bool {
        self.alive.load(Ordering::Relaxed)
    }

    pub fn poll(&mut self) -> Option<NowPlayingPayload> {
        self.latest.lock().ok()?.clone()?.into_payload(now_ms())
    }
}

pub fn probe_status() -> SmtcStatus {
    let result = adapter().and_then(|mut cmd| {
        cmd.args(["get", "--micros", "--no-artwork"]).output().map_err(|e| e.to_string()).and_then(|out| {
            if out.status.success() {
                Ok(serde_json::from_slice::<Option<Track>>(&out.stdout).ok().flatten())
            } else {
                Err(format!("macOS refused media access: {}", String::from_utf8_lossy(&out.stderr).trim()))
            }
        })
    });
    match result {
        Ok(track) => {
            let now = track.and_then(|t| t.into_payload(now_ms()));
            SmtcStatus {
                readable: true,
                session_count: usize::from(now.is_some()),
                is_playing: now.as_ref().is_some_and(|n| n.playing),
                active_player: now.and_then(|n| n.source_app),
                error: None,
            }
        }
        Err(error) => SmtcStatus {
            readable: false,
            session_count: 0,
            active_player: None,
            is_playing: false,
            error: Some(error),
        },
    }
}

pub fn control_media(action: &str) -> Result<(), String> {
    // MRCommand IDs: 2 toggle play/pause, 4 next track, 5 previous track.
    let id = match action {
        "toggle" => "2",
        "next" => "4",
        "prev" => "5",
        other => return Err(format!("Unknown media action: {other}")),
    };
    let out = adapter()?.args(["send", id]).output().map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track(json: &str) -> Track {
        serde_json::from_str::<Message>(json).unwrap().payload
    }

    #[test]
    fn position_advances_only_while_playing() {
        let json = |playing| {
            format!(
                r#"{{"type":"data","diff":false,"payload":{{"title":"Song","playing":{playing},"playbackRate":1,
                "bundleIdentifier":"com.apple.WebKit.GPU","parentApplicationBundleIdentifier":"com.apple.Safari",
                "durationMicros":200000000,"elapsedTimeMicros":10000000,"timestampEpochMicros":1000000000}}}}"#
            )
        };
        let playing = track(&json(true)).into_payload(1_005_000).unwrap();
        assert_eq!(playing.position, 15.0);
        assert_eq!(playing.source_app.as_deref(), Some("com.apple.Safari"));
        assert_eq!(track(&json(false)).into_payload(1_005_000).unwrap().position, 10.0);
        assert_eq!(track(&json(true)).into_payload(9_000_000).unwrap().position, 200.0);
    }

    #[test]
    fn skips_our_own_local_file() {
        let json = r#"{"payload":{"title":"Song","album":"Lumos local file","playing":true}}"#;
        assert!(track(json).into_payload(0).is_none());
    }

    #[test]
    fn empty_payload_means_no_player() {
        assert!(track(r#"{"type":"data","diff":false,"payload":{}}"#).into_payload(0).is_none());
    }
}
