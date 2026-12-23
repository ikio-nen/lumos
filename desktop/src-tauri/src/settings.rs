use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub opacity: f64,
    pub glow_size: u32,
    pub glow_power: f64,
    pub lyric_style: String,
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
    pub sync_offset_ms: i32,
    pub monitor_index: usize,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            opacity: 0.95,
            glow_size: 20,
            glow_power: 1.0,
            lyric_style: "karaoke".into(),
            lyric_size: 1.0,
            lyric_position: "center".into(),
            palette: "from the art".into(),
            always_on_top: true,
            click_through: true,
            show_chip: true,
            ambient_idle: true,
            game_mode_low_gpu: false,
            reduce_motion: false,
            autostart: false,
            sync_offset_ms: 0,
            monitor_index: 0,
        }
    }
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
        Ok(raw) => serde_json::from_str(&raw).unwrap_or_default(),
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
    let mut map = load_cache_map();
    if map.len() > 250 {
        if let Some(first) = map.keys().next().cloned() {
            map.remove(&first);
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
