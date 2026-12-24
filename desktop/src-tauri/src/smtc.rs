// Windows Global System Media Transport Controls (SMTC) now-playing detector.
// Detects Spotify, Chrome/YouTube, Edge, VLC, Apple Music, Media Player within ~0.5s.
// Interpolates playback position using LastUpdatedTime for <0.5s lyric sync accuracy.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NowPlayingPayload {
    pub source_app: Option<String>,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration: f64,
    pub position: f64,
    pub playing: bool,
    pub thumbnail_data_url: Option<String>,
    pub updated_at_ms: i64,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(target_os = "windows")]
mod win {
    use super::{now_ms, NowPlayingPayload};
    use base64::Engine;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::{Buffer, InputStreamOptions};

    pub struct SmtcReader {
        manager: GlobalSystemMediaTransportControlsSessionManager,
        last_thumb_key: String,
        last_thumb_url: Option<String>,
    }

    impl SmtcReader {
        pub fn new() -> Result<Self, String> {
            let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
            Ok(Self {
                manager,
                last_thumb_key: String::new(),
                last_thumb_url: None,
            })
        }

        pub fn poll(&mut self) -> Option<NowPlayingPayload> {
            let sessions = self.manager.GetSessions().ok()?;
            let mut chosen = None;

            for i in 0..sessions.Size().ok()? {
                let s = sessions.GetAt(i).ok()?;
                if let Ok(info) = s.GetPlaybackInfo() {
                    if let Ok(status) = info.PlaybackStatus() {
                        if status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing
                        {
                            chosen = Some(s);
                            break;
                        }
                    }
                }
            }

            let session = chosen.or_else(|| self.manager.GetCurrentSession().ok())?;
            let source_app = session.SourceAppUserModelId().ok().map(|s| s.to_string());
            let props = session
                .TryGetMediaPropertiesAsync()
                .ok()?
                .get()
                .ok()?;

            let title = props.Title().map(|s| s.to_string()).unwrap_or_default();
            let artist = props.Artist().map(|s| s.to_string()).unwrap_or_default();
            let album = props.AlbumTitle().map(|s| s.to_string()).unwrap_or_default();

            if title.is_empty() {
                return None;
            }

            let playback = session.GetPlaybackInfo().ok()?;
            let playing = playback
                .PlaybackStatus()
                .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                .unwrap_or(false);

            let timeline = session.GetTimelineProperties().ok()?;
            let duration = timeline
                .EndTime()
                .map(|t| (t.Duration as f64) / 10_000_000.0)
                .unwrap_or(0.0)
                .max(0.0);
            let mut position = timeline
                .Position()
                .map(|t| (t.Duration as f64) / 10_000_000.0)
                .unwrap_or(0.0)
                .max(0.0);

            if playing {
                if let Ok(last_upd) = timeline.LastUpdatedTime() {
                    // WinRT DateTime.UniversalTime = 100ns ticks since 1601-01-01
                    let unix_100ns = last_upd.UniversalTime - 116_444_736_000_000_000i64;
                    let upd_ms = unix_100ns / 10_000;
                    let elapsed = (now_ms() - upd_ms) as f64 / 1000.0;
                    if elapsed > 0.0 && elapsed < 30.0 {
                        position += elapsed;
                    }
                }
            }
            if duration > 0.0 && position > duration {
                position = duration;
            }

            // Extract album cover thumbnail only when track changes
            let thumb_key = format!("{}|{}|{}", source_app.as_deref().unwrap_or(""), artist, title);
            if thumb_key != self.last_thumb_key {
                self.last_thumb_key = thumb_key;
                self.last_thumb_url = read_thumbnail(&props);
            }

            Some(NowPlayingPayload {
                source_app,
                title,
                artist,
                album,
                duration,
                position,
                playing,
                thumbnail_data_url: self.last_thumb_url.clone(),
                updated_at_ms: now_ms(),
            })
        }
    }

    fn read_thumbnail(
        props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties,
    ) -> Option<String> {
        let thumb_ref = props.Thumbnail().ok()?;
        let stream = thumb_ref.OpenReadAsync().ok()?.get().ok()?;
        let size = stream.Size().ok()?;
        if size == 0 || size > 512_000 {
            return None;
        }
        let len = size as u32;
        let buffer = Buffer::Create(len).ok()?;
        stream
            .ReadAsync(&buffer, len, InputStreamOptions::None)
            .ok()?
            .get()
            .ok()?;

        let reader = windows::Storage::Streams::DataReader::FromBuffer(&buffer).ok()?;
        let mut bytes = vec![0u8; len as usize];
        reader.ReadBytes(&mut bytes).ok()?;

        let mime = stream
            .ContentType()
            .map(|c| c.to_string())
            .unwrap_or_else(|_| "image/jpeg".to_string());
        let mime = if mime.is_empty() { "image/jpeg".to_string() } else { mime };
        let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
        Some(format!("data:{};base64,{}", mime, b64))
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SmtcStatus {
    pub readable: bool,
    pub session_count: usize,
    pub active_player: Option<String>,
    pub is_playing: bool,
    pub error: Option<String>,
}

pub fn probe_status() -> SmtcStatus {
    #[cfg(target_os = "windows")]
    {
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus,
        };
        let manager = match GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .and_then(|op| op.get())
        {
            Ok(m) => m,
            Err(e) => {
                return SmtcStatus {
                    readable: false,
                    session_count: 0,
                    active_player: None,
                    is_playing: false,
                    error: Some(e.to_string()),
                };
            }
        };
        let mut session_count = 0usize;
        let mut active_player = None;
        let mut is_playing = false;
        if let Ok(sessions) = manager.GetSessions() {
            session_count = sessions.Size().unwrap_or(0) as usize;
            for i in 0..session_count {
                if let Ok(s) = sessions.GetAt(i as u32) {
                    if let Ok(info) = s.GetPlaybackInfo() {
                        if let Ok(status) = info.PlaybackStatus() {
                            if status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing {
                                active_player = s.SourceAppUserModelId().ok().map(|v| v.to_string());
                                is_playing = true;
                                break;
                            }
                        }
                    }
                }
            }
        }
        if active_player.is_none() {
            if let Ok(cur) = manager.GetCurrentSession() {
                active_player = cur.SourceAppUserModelId().ok().map(|v| v.to_string());
                is_playing = cur
                    .GetPlaybackInfo()
                    .and_then(|i| i.PlaybackStatus())
                    .map(|st| st == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                    .unwrap_or(false);
            }
        }
        SmtcStatus {
            readable: true,
            session_count,
            active_player,
            is_playing,
            error: None,
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        SmtcStatus {
            readable: false,
            session_count: 0,
            active_player: None,
            is_playing: false,
            error: Some("SMTC is Windows-only".into()),
        }
    }
}

pub fn control_media(action: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use windows::Media::Control::{
            GlobalSystemMediaTransportControlsSessionManager,
            GlobalSystemMediaTransportControlsSessionPlaybackStatus,
        };
        let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
            .map_err(|e| e.to_string())?
            .get()
            .map_err(|e| e.to_string())?;

        let mut chosen = None;
        if let Ok(sessions) = manager.GetSessions() {
            for i in 0..sessions.Size().unwrap_or(0) {
                if let Ok(s) = sessions.GetAt(i) {
                    if let Ok(info) = s.GetPlaybackInfo() {
                        if let Ok(status) = info.PlaybackStatus() {
                            if status == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing {
                                chosen = Some(s);
                                break;
                            }
                        }
                    }
                }
            }
        }
        let session = chosen
            .or_else(|| manager.GetCurrentSession().ok())
            .ok_or_else(|| "No active media session".to_string())?;

        match action {
            "prev" => {
                session
                    .TrySkipPreviousAsync()
                    .map_err(|e| e.to_string())?
                    .get()
                    .map_err(|e| e.to_string())?;
            }
            "next" => {
                session
                    .TrySkipNextAsync()
                    .map_err(|e| e.to_string())?
                    .get()
                    .map_err(|e| e.to_string())?;
            }
            "toggle" => {
                session
                    .TryTogglePlayPauseAsync()
                    .map_err(|e| e.to_string())?
                    .get()
                    .map_err(|e| e.to_string())?;
            }
            other => return Err(format!("Unknown media action: {}", other)),
        }
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = action;
        Ok(())
    }
}

pub fn spawn_smtc_loop(
    app: AppHandle,
    latest: Arc<Mutex<Option<NowPlayingPayload>>>,
    running: Arc<AtomicBool>,
) {
    thread::spawn(move || {
        #[cfg(target_os = "windows")]
        {
            let mut reader = None;
            let mut last_emitted_track = String::new();
            let mut last_emitted_playing = false;
            while running.load(Ordering::Relaxed) {
                if reader.is_none() {
                    if let Ok(r) = win::SmtcReader::new() {
                        reader = Some(r);
                    }
                }
                let mut sleep_ms = 1200u64;
                if let Some(ref mut r) = reader {
                    let payload = r.poll();
                    if let Ok(mut guard) = latest.lock() {
                        *guard = payload.clone();
                    }
                    if let Some(mut p) = payload {
                        let track_key = format!(
                            "{}|{}|{}",
                            p.source_app.as_deref().unwrap_or(""),
                            p.artist,
                            p.title
                        );
                        let is_new_track = track_key != last_emitted_track;
                        let play_changed = p.playing != last_emitted_playing;
                        if p.playing {
                            sleep_ms = 500;
                        }
                        // Avoid cloning and IPC-serializing large base64 thumbnails on every poll tick.
                        if !is_new_track {
                            p.thumbnail_data_url = None;
                        }
                        if is_new_track || play_changed || p.playing {
                            last_emitted_track = track_key;
                            last_emitted_playing = p.playing;
                            let _ = app.emit("now-playing", p);
                        }
                    }
                }
                // Sleep in small slices so shutdown is near-instant.
                let mut remaining = sleep_ms;
                while remaining > 0 && running.load(Ordering::Relaxed) {
                    let step = remaining.min(100);
                    thread::sleep(Duration::from_millis(step));
                    remaining -= step;
                }
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (app, latest, running);
        }
    });
}
