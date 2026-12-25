use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub settings_version: u32,
    pub opacity: f64,
    pub glow_size: u32,
    pub glow_power: f64,
    pub lyric_style: String,
    pub font_pack: String,
    pub lyric_size: f64,
    pub lyric_position: String,
    pub palette: String,
    pub always_on_top: bool,
    pub click_through: bool,
    pub show_chip: bool,
    pub ambient_idle: bool,
    pub game_mode_low_gpu: bool,
    pub reduce_motion: bool,
    pub autostart: bool,
    pub keep_awake: bool,
    pub reset_sync_on_next_song: bool,
    pub match_cover_colors: bool,
    pub lyric_color_text: String,
    pub lyric_color_highlight: String,
    pub lyric_color_secondary: String,
    pub portal_url: String,
    pub sync_offset_ms: i32,
    pub monitor_index: usize,
    pub stage_bg_opacity: f64,
    pub rotate_glow: bool,
    pub lyric_color_mode: String,
    pub custom_rim: bool,
    pub rim_primary: String,
    pub rim_secondary: String,
    pub rim_accent: String,
    pub glow_mode: String,
    pub motion_speed: f64,
    pub glow_spread: f64,
    pub beat_react: f64,
    pub corner_glow: bool,
}

pub const SETTINGS_VERSION: u32 = 2;

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            settings_version: SETTINGS_VERSION,
            opacity: 0.72,
            glow_size: 10,
            glow_power: 0.75,
            lyric_style: "sing".into(),
            font_pack: "auto".into(),
            lyric_size: 1.0,
            lyric_position: "center".into(),
            palette: "from the art".into(),
            always_on_top: true,
            click_through: true,
            show_chip: false,
            ambient_idle: false,
            game_mode_low_gpu: false,
            reduce_motion: false,
            autostart: false,
            keep_awake: true,
            reset_sync_on_next_song: true,
            match_cover_colors: true,
            lyric_color_text: "#ffffff".into(),
            lyric_color_highlight: "#e8b4ff".into(),
            lyric_color_secondary: "#b9b4c4".into(),
            portal_url: "https://lumos.745482.xyz/listen".into(),
            sync_offset_ms: 0,
            monitor_index: 0,
            stage_bg_opacity: 0.78,
            rotate_glow: true,
            lyric_color_mode: "tint".into(),
            custom_rim: false,
            rim_primary: "#b06cd9".into(),
            rim_secondary: "#569ed6".into(),
            rim_accent: "#f3eef8".into(),
            glow_mode: "backlit".into(),
            motion_speed: 1.0,
            glow_spread: 1.1,
            beat_react: 1.0,
            corner_glow: true,
        }
    }
}

fn migrate_palette(name: &str) -> String {
    match name {
        "magenta" => "velvet".into(),
        "ocean" => "glacier".into(),
        "ember" => "afterglow".into(),
        "lime" => "emerald".into(),
        "white" => "silver".into(),
        other => other.into(),
    }
}

fn migrate_style(name: &str) -> String {
    match name {
        "karaoke" | "big" => "sing".into(),
        "bubbles" => "thread".into(),
        other => other.into(),
    }
}

fn migrate_settings(mut s: AppSettings, raw_has_v2: bool) -> (AppSettings, bool) {
    let mut changed = false;
    let mapped_palette = migrate_palette(&s.palette);
    if mapped_palette != s.palette {
        s.palette = mapped_palette;
        changed = true;
    }
    let mapped_style = migrate_style(&s.lyric_style);
    if mapped_style != s.lyric_style {
        s.lyric_style = mapped_style;
        changed = true;
    }
    if !raw_has_v2 || s.settings_version < SETTINGS_VERSION {
        s.opacity = s.opacity.min(0.72);
        s.glow_size = (s.glow_size / 2).clamp(4, 18);
        s.glow_power = s.glow_power.min(0.75);
        s.settings_version = SETTINGS_VERSION;
        changed = true;
    }
    (s, changed)
}

fn app_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("Lumos");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn settings_path() -> PathBuf {
    app_dir().join("settings.json")
}

fn cache_path() -> PathBuf {
    app_dir().join("lyrics-cache.json")
}

pub fn load_settings() -> AppSettings {
    match fs::read_to_string(settings_path()) {
        Ok(raw) => {
            let raw_has_v2 = serde_json::from_str::<serde_json::Value>(&raw)
                .ok()
                .and_then(|v| v.get("settingsVersion").and_then(|n| n.as_u64()))
                .map(|n| n >= SETTINGS_VERSION as u64)
                .unwrap_or(false);
            let parsed = serde_json::from_str::<AppSettings>(&raw).unwrap_or_default();
            let (migrated, changed) = migrate_settings(parsed, raw_has_v2);
            if changed {
                let _ = write_settings(&migrated);
            }
            migrated
        }
        Err(_) => AppSettings::default(),
    }
}

pub fn write_settings(settings: &AppSettings) -> Result<(), String> {
    let json = serde_json::to_string_pretty(settings).map_err(|e| e.to_string())?;
    fs::write(settings_path(), json).map_err(|e| e.to_string())
}

fn load_cache_map() -> HashMap<String, String> {
    match fs::read_to_string(cache_path()) {
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_default(),
        Err(_) => HashMap::new(),
    }
}

pub fn get_cached(key: &str) -> Option<String> {
    load_cache_map().get(key).cloned()
}

pub fn put_cached(key: String, value: String) -> Result<(), String> {
    if value.len() > 65_536 {
        return Ok(());
    }
    let mut map = load_cache_map();
    while map.len() >= 80 {
        if let Some(first) = map.keys().next().cloned() {
            map.remove(&first);
        } else {
            break;
        }
    }
    map.insert(key, value);
    let json = serde_json::to_string(&map).map_err(|e| e.to_string())?;
    fs::write(cache_path(), json).map_err(|e| e.to_string())
}

pub fn clear_cache() -> Result<(), String> {
    let p = cache_path();
    if p.exists() {
        fs::remove_file(p).map_err(|e| e.to_string())?;
    }
    Ok(())
}
