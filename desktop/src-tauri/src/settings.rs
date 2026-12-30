use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AppSettings {
    pub settings_version: u32,
    pub opacity: f64,
    pub edge_bar_opacity: f64,
    pub glow_size: u32,
    pub glow_power: f64,
    pub lyric_style: String,
    pub font_pack: String,
    pub lyric_size: f64,
    pub lyric_position: String,
    pub lyric_offset_x: i32,
    pub lyric_offset_y: i32,
    pub palette: String,
    pub always_on_top: bool,
    pub click_through: bool,
    pub show_exit_button: bool,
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
    pub art_blur: u32,
    pub art_brightness: f64,
    pub art_saturation: f64,
    pub art_contrast: f64,
    pub art_vignette: f64,
    pub show_cover_card: bool,
    pub cover_card_style: String,
    pub art_scale: f64,
    pub art_card_opacity: f64,
    pub art_position: String,
    pub art_spin: bool,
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
    pub mix_mode: bool,
    pub glow_preset: String,
    pub glow_single_color: bool,
    pub glow_primary_weight: u32,
    pub stage_backdrop_mode: String,
    pub lyric_align: String,
    pub hide_controls_playing: bool,
}

pub const SETTINGS_VERSION: u32 = 2;

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            settings_version: SETTINGS_VERSION,
            opacity: 0.72,
            edge_bar_opacity: 0.2,
            glow_size: 18,
            glow_power: 0.75,
            lyric_style: "sing".into(),
            font_pack: "auto".into(),
            lyric_size: 1.0,
            lyric_position: "center".into(),
            lyric_offset_x: 0,
            lyric_offset_y: 0,
            palette: "from the art".into(),
            always_on_top: true,
            click_through: true,
            show_exit_button: true,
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
            art_blur: 28,
            art_brightness: 0.55,
            art_saturation: 1.35,
            art_contrast: 1.05,
            art_vignette: 0.65,
            show_cover_card: false,
            cover_card_style: "rounded".into(),
            art_scale: 1.0,
            art_card_opacity: 0.78,
            art_position: "behind".into(),
            art_spin: false,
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
            mix_mode: false,
            glow_preset: "medium".into(),
            glow_single_color: false,
            glow_primary_weight: 60,
            stage_backdrop_mode: "auto".into(),
            lyric_align: "center".into(),
            hide_controls_playing: true,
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
    if !matches!(s.glow_preset.as_str(), "thin" | "medium" | "thick") {
        s.glow_preset = "medium".into();
        changed = true;
    }
    if !matches!(s.stage_backdrop_mode.as_str(), "auto" | "dark" | "haze") {
        s.stage_backdrop_mode = "auto".into();
        changed = true;
    }
    if !matches!(s.lyric_align.as_str(), "left" | "center") {
        s.lyric_align = "center".into();
        changed = true;
    }
    let clamped_blur = s.art_blur.min(80);
    if clamped_blur != s.art_blur {
        s.art_blur = clamped_blur;
        changed = true;
    }
    let clamped_bright = s.art_brightness.clamp(0.1, 1.2);
    if (clamped_bright - s.art_brightness).abs() > f64::EPSILON {
        s.art_brightness = clamped_bright;
        changed = true;
    }
    let clamped_sat = s.art_saturation.clamp(0.5, 2.2);
    if (clamped_sat - s.art_saturation).abs() > f64::EPSILON {
        s.art_saturation = clamped_sat;
        changed = true;
    }
    let clamped_contrast = s.art_contrast.clamp(0.6, 1.6);
    if (clamped_contrast - s.art_contrast).abs() > f64::EPSILON {
        s.art_contrast = clamped_contrast;
        changed = true;
    }
    let clamped_vig = s.art_vignette.clamp(0.0, 1.0);
    if (clamped_vig - s.art_vignette).abs() > f64::EPSILON {
        s.art_vignette = clamped_vig;
        changed = true;
    }
    let clamped_scale = s.art_scale.clamp(0.5, 1.8);
    if (clamped_scale - s.art_scale).abs() > f64::EPSILON {
        s.art_scale = clamped_scale;
        changed = true;
    }
    let clamped_card_op = s.art_card_opacity.clamp(0.15, 1.0);
    if (clamped_card_op - s.art_card_opacity).abs() > f64::EPSILON {
        s.art_card_opacity = clamped_card_op;
        changed = true;
    }
    if !matches!(
        s.cover_card_style.as_str(),
        "rounded" | "square" | "circle" | "sleeve" | "frameless"
    ) {
        s.cover_card_style = "rounded".into();
        changed = true;
    }
    if !matches!(s.art_position.as_str(), "behind" | "right" | "left") {
        s.art_position = "behind".into();
        changed = true;
    }
    let clamped_bg = s.stage_bg_opacity.clamp(0.0, 1.0);
    if (clamped_bg - s.stage_bg_opacity).abs() > f64::EPSILON {
        s.stage_bg_opacity = clamped_bg;
        changed = true;
    }
    let clamped_bar = s.edge_bar_opacity.clamp(0.0, 1.0);
    if (clamped_bar - s.edge_bar_opacity).abs() > f64::EPSILON {
        s.edge_bar_opacity = clamped_bar;
        changed = true;
    }
    let clamped_weight = s.glow_primary_weight.clamp(20, 80);
    if clamped_weight != s.glow_primary_weight {
        s.glow_primary_weight = clamped_weight;
        changed = true;
    }
    let clamped_ox = s.lyric_offset_x.clamp(-45, 45);
    if clamped_ox != s.lyric_offset_x {
        s.lyric_offset_x = clamped_ox;
        changed = true;
    }
    let clamped_oy = s.lyric_offset_y.clamp(-45, 45);
    if clamped_oy != s.lyric_offset_y {
        s.lyric_offset_y = clamped_oy;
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
