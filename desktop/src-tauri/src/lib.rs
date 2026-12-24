mod settings;
mod smtc;
mod wasapi;

use serde::Serialize;
use settings::{clear_cache, get_cached, load_settings, put_cached, write_settings, AppSettings};
use smtc::{spawn_smtc_loop, NowPlayingPayload};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use wasapi::spawn_wasapi_loop;

struct AppState {
    settings: Mutex<AppSettings>,
    now_playing: Arc<Mutex<Option<NowPlayingPayload>>>,
    audio_level: Arc<AtomicU32>,
    running: Arc<AtomicBool>,
}

fn clean_shutdown(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        state.running.store(false, Ordering::Relaxed);
    }
    apply_keep_awake(false);
    // Destroy overlay explicitly so both WebView2 child processes exit immediately.
    if let Some(ov) = app.get_webview_window("overlay") {
        let _ = ov.close();
    }
    app.exit(0);
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct MonitorInfo {
    index: usize,
    name: String,
    width: u32,
    height: u32,
    x: i32,
    y: i32,
    primary: bool,
}

fn apply_click_through(app: &AppHandle, enabled: bool) {
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.set_ignore_cursor_events(enabled);
    }
}

fn apply_monitor(app: &AppHandle, index: usize) {
    let Some(win) = app.get_webview_window("overlay") else {
        return;
    };
    if let Ok(monitors) = win.available_monitors() {
        if let Some(m) = monitors.get(index).or_else(|| monitors.first()) {
            let pos = m.position();
            let size = m.size();
            let _ = win.set_fullscreen(false);
            let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
            // Stay 1px short of full monitor height so Windows DWM keeps alpha transparency
            // instead of promoting the borderless window to an opaque fullscreen surface.
            let h = size.height.saturating_sub(1).max(1);
            let _ = win.set_size(PhysicalSize::new(size.width, h));
        }
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    clean_shutdown(&app);
}

#[tauri::command]
fn smtc_control(action: String) -> Result<(), String> {
    smtc::control_media(&action)
}

#[tauri::command]
fn get_smtc_status() -> smtc::SmtcStatus {
    smtc::probe_status()
}

/// Native Rust HTTP GET helper strictly allowlisted to LRCLIB, iTunes Search, and Lumos update config.
/// Eliminates WebView2 CORS preflight failures when fetching lyrics or checking for updates.
#[tauri::command]
fn http_get_json(url: String) -> Result<String, String> {
    let allowed = url.starts_with("https://lrclib.net/")
        || url.starts_with("https://itunes.apple.com/")
        || url.starts_with("https://lumos.745482.xyz/api/config")
        || url.starts_with("https://lumos-windows.falacylabs.workers.dev/api/config");
    if !allowed {
        return Err("URL host is not allowlisted".to_string());
    }
    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(7))
        .build();
    let res = agent
        .get(&url)
        .set("User-Agent", "LumosWindows/0.2.0 (https://github.com/ikio-nen/lumos)")
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("HTTP error: {e}"))?;
    res.into_string().map_err(|e| format!("Read error: {e}"))
}

/// In-app hot updater: verifies email-bound token against Lumos Worker, streams the signed
/// NSIS setup exe to %TEMP%, validates size, and launches the installer without opening a browser.
#[tauri::command]
fn download_and_run_update(base_url: String, token: String, email: String) -> Result<String, String> {
    let base = base_url.trim_end_matches('/');
    let allowed = base == "https://lumos.745482.xyz"
        || base == "https://lumos-windows.falacylabs.workers.dev";
    if !allowed {
        return Err("Update server URL is not allowlisted".to_string());
    }
    if token.trim().len() < 8 {
        return Err("Enter a valid access token".to_string());
    }
    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(90))
        .build();
    let verify_url = format!("{base}/api/token/verify");
    let body = serde_json::json!({
        "token": token.trim(),
        "email": email.trim(),
    });
    let verify_res = agent
        .post(&verify_url)
        .set("User-Agent", "LumosWindows/0.2.0")
        .set("Content-Type", "application/json")
        .send_string(&body.to_string())
        .map_err(|e| format!("Token check failed: {e}"))?;
    let json_text = verify_res.into_string().map_err(|e| e.to_string())?;
    let parsed: serde_json::Value =
        serde_json::from_str(&json_text).map_err(|e| format!("Bad server response: {e}"))?;
    if parsed.get("ok").and_then(|v| v.as_bool()) != Some(true) {
        let msg = parsed
            .get("error")
            .and_then(|v| v.as_str())
            .unwrap_or("Token rejected");
        return Err(msg.to_string());
    }
    let dl_path = parsed
        .get("downloadUrl")
        .and_then(|v| v.as_str())
        .ok_or_else(|| "Server did not return a download link".to_string())?;
    let dl_url = if dl_path.starts_with("https://") {
        dl_path.to_string()
    } else {
        format!("{base}{dl_path}")
    };

    let dl_res = agent
        .get(&dl_url)
        .set("User-Agent", "LumosWindows/0.2.0")
        .call()
        .map_err(|e| format!("Download failed: {e}"))?;
    let mut reader = dl_res.into_reader();
    let mut bytes = Vec::new();
    std::io::Read::read_to_end(&mut reader, &mut bytes).map_err(|e| format!("Read error: {e}"))?;
    if bytes.len() < 400_000 {
        return Err("Downloaded file was too small to be a valid installer".to_string());
    }
    let temp_path = std::env::temp_dir().join("Lumos-Update-Setup.exe");
    std::fs::write(&temp_path, &bytes).map_err(|e| format!("Could not save installer: {e}"))?;

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &temp_path.to_string_lossy()])
            .spawn()
            .map_err(|e| format!("Could not launch installer: {e}"))?;
    }
    Ok(temp_path.to_string_lossy().to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://127.0.0.1") && !url.starts_with("http://localhost") {
        return Err("Only HTTPS or localhost URLs may be opened".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .args(["/C", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn apply_keep_awake(enabled: bool) {
    #[cfg(target_os = "windows")]
    unsafe {
        use windows::Win32::System::Power::{
            SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED,
        };
        if enabled {
            SetThreadExecutionState(ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED);
        } else {
            SetThreadExecutionState(ES_CONTINUOUS);
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = enabled;
}

#[tauri::command]
fn set_keep_awake(state: State<AppState>, enabled: bool) {
    apply_keep_awake(enabled);
    if let Ok(mut guard) = state.settings.lock() {
        guard.keep_awake = enabled;
        let _ = write_settings(&guard);
    };
}

#[tauri::command]
fn get_settings(state: State<AppState>) -> AppSettings {
    state.settings.lock().map(|s| s.clone()).unwrap_or_default()
}

#[tauri::command]
fn save_settings(app: AppHandle, state: State<AppState>, settings: AppSettings) -> Result<(), String> {
    write_settings(&settings)?;
    if let Ok(mut guard) = state.settings.lock() {
        *guard = settings.clone();
    }
    let _ = app.emit("settings-changed", settings);
    Ok(())
}

#[tauri::command]
fn get_now_playing(state: State<AppState>) -> Option<NowPlayingPayload> {
    state.now_playing.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
fn get_audio_level(state: State<AppState>) -> f32 {
    f32::from_bits(state.audio_level.load(Ordering::Relaxed))
}

#[tauri::command]
fn set_click_through(app: AppHandle, state: State<AppState>, enabled: bool) {
    apply_click_through(&app, enabled);
    if let Ok(mut guard) = state.settings.lock() {
        guard.click_through = enabled;
        let _ = write_settings(&guard);
        let _ = app.emit("settings-changed", guard.clone());
    }
}

#[tauri::command]
fn set_always_on_top(app: AppHandle, state: State<AppState>, enabled: bool) {
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = win.set_always_on_top(enabled);
    }
    if let Ok(mut guard) = state.settings.lock() {
        guard.always_on_top = enabled;
        let _ = write_settings(&guard);
        let _ = app.emit("settings-changed", guard.clone());
    }
}

#[tauri::command]
fn set_overlay_visible(app: AppHandle, visible: bool) {
    if let Some(win) = app.get_webview_window("overlay") {
        if visible {
            let _ = win.show();
        } else {
            let _ = win.hide();
        }
    }
}

#[tauri::command]
fn toggle_settings_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("controls") {
        if win.is_visible().unwrap_or(false) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            let _ = win.set_focus();
        }
    }
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let mgr = app.autolaunch();
    if enabled {
        mgr.enable().map_err(|e| e.to_string())
    } else {
        mgr.disable().map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn list_monitors(app: AppHandle) -> Vec<MonitorInfo> {
    let Some(win) = app.get_webview_window("overlay") else {
        return vec![];
    };
    let primary_name = win
        .primary_monitor()
        .ok()
        .flatten()
        .and_then(|m| m.name().cloned());

    win.available_monitors()
        .unwrap_or_default()
        .into_iter()
        .enumerate()
        .map(|(index, m)| {
            let name = m
                .name()
                .cloned()
                .unwrap_or_else(|| format!("Display {}", index + 1));
            let pos = m.position();
            let size = m.size();
            MonitorInfo {
                index,
                primary: primary_name.as_deref() == Some(name.as_str()) || index == 0,
                name,
                width: size.width,
                height: size.height,
                x: pos.x,
                y: pos.y,
            }
        })
        .collect()
}

#[tauri::command]
fn move_to_monitor(app: AppHandle, index: usize) {
    apply_monitor(&app, index);
}

#[tauri::command]
fn get_cached_lyrics(key: String) -> Option<String> {
    get_cached(&key)
}

#[tauri::command]
fn put_cached_lyrics(key: String, value: String) -> Result<(), String> {
    put_cached(key, value)
}

#[tauri::command]
fn clear_cache_cmd() -> Result<(), String> {
    clear_cache()
}

fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let toggle_overlay = MenuItem::with_id(app, "toggle_overlay", "Show / Hide Overlay (Ctrl+Shift+B)", true, None::<&str>)?;
    let toggle_click = MenuItem::with_id(app, "toggle_click", "Toggle Click-Through (Ctrl+Shift+L)", true, None::<&str>)?;
    let toggle_top = MenuItem::with_id(app, "toggle_top", "Toggle Always on Top", true, None::<&str>)?;
    let open_controls = MenuItem::with_id(app, "open_controls", "Open Controls & Local Player", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Lumos", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[&toggle_overlay, &toggle_click, &toggle_top, &open_controls, &sep, &quit],
    )?;

    let mut builder = TrayIconBuilder::new()
        .menu(&menu)
        .tooltip("Lumos Windows (Right-click to Quit)")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle_overlay" => {
                if let Some(win) = app.get_webview_window("overlay") {
                    if win.is_visible().unwrap_or(false) {
                        let _ = win.hide();
                    } else {
                        let _ = win.show();
                    }
                }
            }
            "toggle_click" => {
                let state = app.state::<AppState>();
                let next = !state.settings.lock().map(|s| s.click_through).unwrap_or(true);
                apply_click_through(app, next);
                if let Ok(mut guard) = state.settings.lock() {
                    guard.click_through = next;
                    let _ = write_settings(&guard);
                    let _ = app.emit("settings-changed", guard.clone());
                };
            }
            "toggle_top" => {
                let state = app.state::<AppState>();
                let next = !state.settings.lock().map(|s| s.always_on_top).unwrap_or(true);
                if let Some(win) = app.get_webview_window("overlay") {
                    let _ = win.set_always_on_top(next);
                }
                if let Ok(mut guard) = state.settings.lock() {
                    guard.always_on_top = next;
                    let _ = write_settings(&guard);
                    let _ = app.emit("settings-changed", guard.clone());
                };
            }
            "open_controls" => toggle_settings_window(app.clone()),
            "quit" => clean_shutdown(app),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_settings_window(tray.app_handle().clone());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

pub fn run() {
    let initial = load_settings();
    let now_playing = Arc::new(Mutex::new(None));
    let audio_level = Arc::new(AtomicU32::new(0f32.to_bits()));
    let running = Arc::new(AtomicBool::new(true));
    let running_for_setup = running.clone();
    let running_for_exit = running.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    let toggle_overlay =
                        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyB);
                    let toggle_click =
                        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyL);
                    let quit_sc =
                        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyQ);

                    if shortcut == &quit_sc {
                        clean_shutdown(app);
                    } else if shortcut == &toggle_overlay {
                        if let Some(win) = app.get_webview_window("overlay") {
                            if win.is_visible().unwrap_or(false) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                            }
                        }
                    } else if shortcut == &toggle_click {
                        let state = app.state::<AppState>();
                        let next = !state.settings.lock().map(|s| s.click_through).unwrap_or(true);
                        apply_click_through(app, next);
                        if let Ok(mut guard) = state.settings.lock() {
                            guard.click_through = next;
                            let _ = write_settings(&guard);
                            let _ = app.emit("settings-changed", guard.clone());
                        };
                    }
                })
                .build(),
        )
        .manage(AppState {
            settings: Mutex::new(initial.clone()),
            now_playing: now_playing.clone(),
            audio_level: audio_level.clone(),
            running: running.clone(),
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            get_now_playing,
            get_audio_level,
            set_click_through,
            set_always_on_top,
            set_overlay_visible,
            toggle_settings_window,
            set_autostart,
            list_monitors,
            move_to_monitor,
            get_cached_lyrics,
            put_cached_lyrics,
            clear_cache_cmd,
            quit_app,
            smtc_control,
            get_smtc_status,
            http_get_json,
            download_and_run_update,
            open_external_url,
            set_keep_awake,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();
            if let Some(ov) = handle.get_webview_window("overlay") {
                let _ = ov.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)));
                let _ = ov.set_shadow(false);
                let _ = ov.set_fullscreen(false);
            }
            apply_click_through(&handle, initial.click_through);
            apply_monitor(&handle, initial.monitor_index);
            apply_keep_awake(initial.keep_awake);
            let _ = setup_tray(&handle);

            // Register global shortcuts: Ctrl+Shift+B (show/hide), Ctrl+Shift+L (click-through), Ctrl+Shift+Q (quit)
            let sc_overlay = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyB);
            let sc_click = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyL);
            let sc_quit = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyQ);
            let _ = handle.global_shortcut().register(sc_overlay);
            let _ = handle.global_shortcut().register(sc_click);
            let _ = handle.global_shortcut().register(sc_quit);

            // Closing the main Lumos window exits cleanly (no lingering background process in Task Manager).
            if let Some(ctrl) = handle.get_webview_window("controls") {
                let app_handle = handle.clone();
                ctrl.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { .. } = event {
                        clean_shutdown(&app_handle);
                    }
                });
            }

            spawn_smtc_loop(handle.clone(), now_playing.clone(), running_for_setup.clone());
            spawn_wasapi_loop(handle, audio_level.clone(), running_for_setup);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Lumos Windows")
        .run(move |_app, event| {
            if matches!(event, tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }) {
                running_for_exit.store(false, Ordering::Relaxed);
                apply_keep_awake(false);
            }
        });
}
