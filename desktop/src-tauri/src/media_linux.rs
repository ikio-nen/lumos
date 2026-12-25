// Linux now-playing over MPRIS (D-Bus): Spotify, Firefox, Chromium, VLC, Rhythmbox and most players.

use crate::smtc::{now_ms, NowPlayingPayload, SmtcStatus};
use base64::Engine;
use mpris::{PlaybackStatus, Player, PlayerFinder};
use std::io::Read;
use std::time::Duration;

const MAX_ART_BYTES: u64 = 2_000_000;

pub struct Reader {
    finder: PlayerFinder,
    track: String,
    raw_position: f64,
    position: f64,
    polled_at: i64,
    art_url: String,
    art: Option<String>,
}

fn is_playing(player: &Player) -> bool {
    player.get_playback_status().is_ok_and(|s| s == PlaybackStatus::Playing)
}

impl Reader {
    pub fn new() -> Result<Self, String> {
        Ok(Self {
            finder: PlayerFinder::new().map_err(|e| e.to_string())?,
            track: String::new(),
            raw_position: 0.0,
            position: 0.0,
            polled_at: 0,
            art_url: String::new(),
            art: None,
        })
    }

    pub fn is_alive(&self) -> bool {
        true
    }

    pub fn poll(&mut self) -> Option<NowPlayingPayload> {
        let player = self.finder.find_active().ok()?;
        let meta = player.get_metadata().ok()?;
        let title = meta.title().filter(|t| !t.is_empty())?.to_string();
        let artist = meta.artists().map(|a| a.join(", ")).unwrap_or_default();
        let playing = is_playing(&player);
        let duration = meta.length().unwrap_or_default().as_secs_f64();
        let raw = player.get_position().unwrap_or_default().as_secs_f64();
        let now = now_ms();

        let track = format!("{}|{artist}|{title}", player.bus_name());
        let same_track = track == self.track;
        let elapsed = (now - self.polled_at) as f64 / 1000.0;
        self.position = next_position(same_track && playing, raw, self.raw_position, self.position, elapsed);
        if duration > 0.0 {
            self.position = self.position.min(duration);
        }
        self.track = track;
        self.raw_position = raw;
        self.polled_at = now;

        let art_url = meta.art_url().unwrap_or_default();
        if art_url != self.art_url {
            self.art_url = art_url.to_string();
            self.art = load_art(art_url);
        }

        Some(NowPlayingPayload {
            source_app: Some(player.identity().to_string()),
            title,
            artist,
            album: meta.album_name().unwrap_or_default().to_string(),
            duration,
            position: self.position,
            playing,
            thumbnail_data_url: self.art.clone(),
            updated_at_ms: now,
        })
    }
}

/// Some players never update Position while playing, so keep time ourselves when it is stuck.
fn next_position(playing_same_track: bool, raw: f64, last_raw: f64, last: f64, elapsed: f64) -> f64 {
    if playing_same_track && raw == last_raw {
        last + elapsed
    } else {
        raw
    }
}

fn load_art(url: &str) -> Option<String> {
    let mut bytes = Vec::new();
    if url.starts_with("file://") {
        let path = tauri::Url::parse(url).ok()?.to_file_path().ok()?;
        std::fs::File::open(path).ok()?.take(MAX_ART_BYTES + 1).read_to_end(&mut bytes).ok()?;
    } else if url.starts_with("https://") {
        let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(3)).build();
        agent.get(url).call().ok()?.into_reader().take(MAX_ART_BYTES + 1).read_to_end(&mut bytes).ok()?;
    }
    let mime = match bytes.as_slice() {
        b if b.len() as u64 > MAX_ART_BYTES => return None,
        [0xff, 0xd8, ..] => "image/jpeg",
        [0x89, b'P', b'N', b'G', ..] => "image/png",
        [b'R', b'I', b'F', b'F', ..] => "image/webp",
        _ => return None,
    };
    Some(format!("data:{mime};base64,{}", base64::engine::general_purpose::STANDARD.encode(&bytes)))
}

pub fn probe_status() -> SmtcStatus {
    let players = PlayerFinder::new().map_err(|e| e.to_string()).and_then(|finder| {
        let count = finder.find_all().map_err(|e| e.to_string())?.len();
        Ok((count, finder.find_active().ok()))
    });
    match players {
        Ok((session_count, active)) => SmtcStatus {
            readable: true,
            session_count,
            is_playing: active.as_ref().is_some_and(is_playing),
            active_player: active.map(|p| p.identity().to_string()),
            error: None,
        },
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
    let finder = PlayerFinder::new().map_err(|e| e.to_string())?;
    let player = finder.find_active().map_err(|_| "No active media session".to_string())?;
    match action {
        "toggle" => player.play_pause(),
        "next" => player.next(),
        "prev" => player.previous(),
        other => return Err(format!("Unknown media action: {other}")),
    }
    .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::next_position;

    #[test]
    fn keeps_time_when_player_does_not() {
        assert_eq!(next_position(true, 5.0, 5.0, 5.0, 0.5), 5.5); // stuck: advance
        assert_eq!(next_position(true, 5.5, 5.0, 5.0, 0.5), 5.5); // moving: trust it
        assert_eq!(next_position(true, 90.0, 5.0, 60.0, 0.5), 90.0); // seek
        assert_eq!(next_position(false, 5.0, 5.0, 60.0, 0.5), 5.0); // paused or new track
    }
}
