// Now-playing detector: shared payload and event loop, plus the Windows reader
// (Global System Media Transport Controls). macOS and Linux readers live in media_*.rs.
// Detects Spotify, Chrome/YouTube, Edge, VLC, Apple Music, Media Player within ~0.5s.
// Interpolates playback position using LastUpdatedTime for <0.5s lyric sync accuracy.

use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

#[cfg(target_os = "linux")]
use crate::media_linux as platform;
#[cfg(target_os = "macos")]
use crate::media_macos as platform;
#[cfg(target_os = "windows")]
use win as platform;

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

/// Album name the Controls window gives its own local playback (see useSong.ts), so readers can skip it.
pub(crate) const OWN_ALBUM: &str = "Lumos local file";

pub(crate) fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(target_os = "windows")]
mod win {
    use super::{now_ms, NowPlayingPayload, OWN_ALBUM};
    use base64::Engine;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager,
        GlobalSystemMediaTransportControlsSessionMediaProperties as MediaProperties,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus,
    };
    use windows::Storage::Streams::{Buffer, InputStreamOptions};

    pub struct Reader {
        manager: GlobalSystemMediaTransportControlsSessionManager,
        last_thumb_key: String,
        last_thumb_url: Option<String>,
        last_track_key: String,
        last_raw_pos: f64,
        last_raw_upd_ms: i64,
        last_est_pos: f64,
        last_emit_ms: i64,
    }

    impl Reader {
        pub fn new() -> Result<Self, String> {
            let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .map_err(|e| e.to_string())?
                .get()
                .map_err(|e| e.to_string())?;
            Ok(Self {
                manager,
                last_thumb_key: String::new(),
                last_thumb_url: None,
                last_track_key: String::new(),
                last_raw_pos: 0.0,
                last_raw_upd_ms: 0,
                last_est_pos: 0.0,
                last_emit_ms: 0,
            })
        }

        pub fn is_alive(&self) -> bool {
            true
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
                            chosen = media_properties(&s).map(|props| (s, props));
                            if chosen.is_some() {
                                break;
                            }
                        }
                    }
                }
            }

            let (session, props) = chosen.or_else(|| {
                let s = self.manager.GetCurrentSession().ok()?;
                media_properties(&s).map(|props| (s, props))
            })?;
            let source_app = session.SourceAppUserModelId().ok().map(|s| s.to_string());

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
            let track_key = format!("{}|{}|{}", source_app.as_deref().unwrap_or(""), artist, title);
            let now = now_ms();
            let raw_pos = timeline
                .Position()
                .map(|t| (t.Duration as f64) / 10_000_000.0)
                .unwrap_or(0.0)
                .max(0.0);
            let raw_upd_ms = timeline
                .LastUpdatedTime()
                .ok()
                .map(|last_upd| (last_upd.UniversalTime - 116_444_736_000_000_000i64) / 10_000)
                .unwrap_or(0);

            let same_track = track_key == self.last_track_key;
            let mut position = raw_pos;

            if !same_track {
                // Fresh track: extrapolate using LastUpdatedTime (up to full song duration, not 30s).
                if playing && raw_upd_ms > 0 {
                    let elapsed = (now - raw_upd_ms) as f64 / 1000.0;
                    let max_ext = if duration > 0.0 { duration } else { 600.0 };
                    if elapsed > 0.0 && elapsed < max_ext {
                        position += elapsed;
                    }
                }
            } else if playing {
                let dt = ((now - self.last_emit_ms) as f64 / 1000.0).clamp(0.0, 5.0);
                let fresh_timeline = raw_upd_ms > 0 && raw_upd_ms != self.last_raw_upd_ms;
                let real_seek = fresh_timeline && (raw_pos - self.last_raw_pos).abs() > 1.5;

                if real_seek {
                    // Genuine user seek (forward or backward) reported with a new LastUpdatedTime.
                    let elapsed = (now - raw_upd_ms) as f64 / 1000.0;
                    let max_ext = if duration > 0.0 { duration } else { 600.0 };
                    position = raw_pos + if elapsed > 0.0 && elapsed < max_ext { elapsed } else { 0.0 };
                } else {
                    // Keep advancing smoothly even when Spotify/Chrome stops updating SMTC
                    // mid-song (fixes the 30s jump-back-to-start bug).
                    let from_raw = if raw_upd_ms > 0 {
                        let elapsed = (now - raw_upd_ms) as f64 / 1000.0;
                        let max_ext = if duration > 0.0 { duration } else { 600.0 };
                        if elapsed > 0.0 && elapsed < max_ext {
                            raw_pos + elapsed
                        } else {
                            self.last_est_pos + dt
                        }
                    } else {
                        self.last_est_pos + dt
                    };
                    let drift = (from_raw - (self.last_est_pos + dt)).abs();
                    position = if drift <= 2.5 && from_raw >= self.last_est_pos - 0.5 {
                        from_raw
                    } else {
                        self.last_est_pos + dt
                    };
                }
            } else {
                // Paused on the same track: hold last known estimate if raw_pos drops to 0.
                if raw_pos < 0.5 && self.last_est_pos > 2.0 {
                    position = self.last_est_pos;
                }
            }

            if duration > 0.0 && position > duration {
                position = duration;
            }
            self.last_track_key = track_key.clone();
            if raw_upd_ms > 0 || !same_track {
                self.last_raw_pos = raw_pos;
                self.last_raw_upd_ms = raw_upd_ms;
            }
            self.last_est_pos = position;
            self.last_emit_ms = now;

            // Extract album cover thumbnail only when track changes
            if track_key != self.last_thumb_key {
                self.last_thumb_key = track_key;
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
                updated_at_ms: now,
            })
        }
    }

    /// What the session plays, or None when it is unreadable or our own local file.
    fn media_properties(session: &Session) -> Option<MediaProperties> {
        let props = session.TryGetMediaPropertiesAsync().ok()?.get().ok()?;
        let ours = props.AlbumTitle().is_ok_and(|album| album.to_string() == OWN_ALBUM);
        (!ours).then_some(props)
    }

    fn read_thumbnail(props: &MediaProperties) -> Option<String> {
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
    platform::probe_status()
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
    platform::control_media(action)
}

pub fn spawn_smtc_loop(
    app: AppHandle,
    latest: Arc<Mutex<Option<NowPlayingPayload>>>,
    running: Arc<AtomicBool>,
) {
    thread::spawn(move || {
        let mut reader: Option<platform::Reader> = None;
        let mut last_emitted_track = String::new();
        let mut last_emitted_thumb: Option<String> = None;
        let mut last_payload: Option<NowPlayingPayload> = None;
        let mut empty_polls = 0;
        while running.load(Ordering::Relaxed) {
            if !reader.as_ref().is_some_and(|r| r.is_alive()) {
                reader = platform::Reader::new().ok();
            }
            let mut sleep_ms = 1200u64;
            if let Some(ref mut r) = reader {
                let payload = r.poll();
                if let Ok(mut guard) = latest.lock() {
                    *guard = payload.clone();
                }
                if let Some(mut p) = payload {
                    empty_polls = 0;
                    let track_key = format!(
                        "{}|{}|{}",
                        p.source_app.as_deref().unwrap_or(""),
                        p.artist,
                        p.title
                    );
                    let is_new_track = track_key != last_emitted_track;
                    let play_changed = last_payload.as_ref().map(|l| l.playing) != Some(p.playing);
                    // Artwork can arrive a moment after the title on macOS and Linux.
                    let new_thumb = p.thumbnail_data_url.is_some() && p.thumbnail_data_url != last_emitted_thumb;
                    if p.playing {
                        sleep_ms = 500;
                    }
                    if is_new_track || new_thumb {
                        last_emitted_thumb = p.thumbnail_data_url.clone();
                    } else {
                        // Avoid IPC-serializing large base64 thumbnails on every poll tick.
                        p.thumbnail_data_url = None;
                    }
                    if is_new_track || play_changed || new_thumb || p.playing {
                        last_emitted_track = track_key;
                        last_payload = Some(NowPlayingPayload { thumbnail_data_url: None, ..p.clone() });
                        let _ = app.emit("now-playing", p);
                    }
                } else if let Some(p) = last_payload.as_mut().filter(|p| p.playing) {
                    // The player quit mid-song: pause, or the lyrics would keep scrolling.
                    // One empty poll is normal between songs, so look again before believing it.
                    sleep_ms = 500;
                    empty_polls += 1;
                    if empty_polls >= 2 {
                        let now = now_ms();
                        p.position += (now - p.updated_at_ms) as f64 / 1000.0;
                        p.updated_at_ms = now;
                        p.playing = false;
                        let _ = app.emit("now-playing", p.clone());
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
    });
}
