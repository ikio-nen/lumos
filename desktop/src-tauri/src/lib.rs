mod audio;
mod external;
#[cfg(not(target_os = "windows"))]
mod host;
#[cfg(target_os = "linux")]
mod media_linux;
#[cfg(target_os = "macos")]
mod media_macos;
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

const USER_AGENT: &str =
    concat!("Lumos/", env!("CARGO_PKG_VERSION"), " (https://github.com/ikio-nen/lumos)");

/// Newest published Windows installer. Its signature sits next to it as `<url>.sig`.
const UPDATE_URL: &str =
    "https://github.com/ikio-nen/lumos/releases/latest/download/Lumos-Windows-Setup.exe";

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
    #[cfg(not(target_os = "windows"))]
    host::stop_all();
    // Destroy overlay explicitly so both webview child processes exit immediately.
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

/// Lightly watches cursor movement on Windows so the overlay's Exit pill reveals on mouse move
/// and becomes clickable on hover even while the rest of the overlay stays click-through.
#[cfg(target_os = "windows")]
fn spawn_overlay_cursor_loop(app: AppHandle, running: Arc<AtomicBool>) {
    use windows::Win32::Foundation::POINT;
    use windows::Win32::UI::WindowsAndMessaging::GetCursorPos;

    std::thread::spawn(move || {
        let mut last = POINT { x: i32::MIN, y: i32::MIN };
        let mut hovering_exit = false;
        let mut cached_rect: Option<(i32, i32, i32, i32)> = None;
        let mut rect_tick: u8 = 0;
        let mut last_emit = std::time::Instant::now()
            .checked_sub(std::time::Duration::from_secs(10))
            .unwrap_or_else(std::time::Instant::now);

        while running.load(Ordering::Relaxed) {
            let (show_exit, want_click_through) = app
                .try_state::<AppState>()
                .and_then(|s| s.settings.lock().ok().map(|g| (g.show_exit_button, g.click_through)))
                .unwrap_or((true, true));

            let Some(win) = app.get_webview_window("overlay") else {
                std::thread::sleep(std::time::Duration::from_millis(350));
                continue;
            };
            let visible = win.is_visible().unwrap_or(false);
            if !visible || !show_exit {
                cached_rect = None;
                if hovering_exit {
                    hovering_exit = false;
                    let _ = win.set_ignore_cursor_events(want_click_through);
                }
                std::thread::sleep(std::time::Duration::from_millis(350));
                continue;
            }

            let mut pt = POINT { x: 0, y: 0 };
            let ok = unsafe { GetCursorPos(&mut pt) }.is_ok();
            if ok {
                let moved = (pt.x - last.x).abs() > 2 || (pt.y - last.y).abs() > 2;
                if moved {
                    last = pt;
                    if last_emit.elapsed() >= std::time::Duration::from_millis(180) {
                        last_emit = std::time::Instant::now();
                        let _ = win.emit("overlay-cursor", true);
                    }
                }

                if want_click_through {
                    if cached_rect.is_none() || rect_tick % 10 == 0 {
                        if let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) {
                            let scale = win.scale_factor().unwrap_or(1.0);
                            let cx = pos.x + size.width as i32 / 2;
                            let half_w = (76.0 * scale) as i32;
                            cached_rect = Some((
                                cx - half_w,
                                cx + half_w,
                                pos.y + (12.0 * scale) as i32,
                                pos.y + (56.0 * scale) as i32,
                            ));
                        }
                    }
                    rect_tick = rect_tick.wrapping_add(1);
                    if let Some((left, right, top, bottom)) = cached_rect {
                        let inside = pt.x >= left && pt.x <= right && pt.y >= top && pt.y <= bottom;
                        if inside != hovering_exit {
                            hovering_exit = inside;
                            let _ = win.set_ignore_cursor_events(!inside);
                        }
                    }
                } else if hovering_exit {
                    hovering_exit = false;
                }
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    });
}

/// Keep the overlay above other windows. On macOS that also means the menu bar, every Space,
/// and other apps' full-screen windows, which a plain "always on top" window does not cover.
fn apply_on_top(app: &AppHandle, enabled: bool) {
    let Some(win) = app.get_webview_window("overlay") else {
        return;
    };
    let _ = win.set_always_on_top(enabled);
    #[cfg(target_os = "macos")]
    {
        use objc2_app_kit::{NSScreenSaverWindowLevel, NSWindow, NSWindowCollectionBehavior};
        let _ = win.clone().run_on_main_thread(move || {
            let Ok(ptr) = win.ns_window() else { return };
            // SAFETY: Tauri returns this window's live NSWindow, and we are on the main thread.
            let ns = unsafe { &*(ptr as *const NSWindow) };
            if enabled {
                ns.setLevel(NSScreenSaverWindowLevel);
            }
            ns.setCollectionBehavior(
                NSWindowCollectionBehavior::CanJoinAllSpaces
                    | NSWindowCollectionBehavior::FullScreenAuxiliary
                    | NSWindowCollectionBehavior::Stationary
                    | NSWindowCollectionBehavior::IgnoresCycle,
            );
        });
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

#[tauri::command(async)]
fn smtc_control(action: String) -> Result<(), String> {
    smtc::control_media(&action)
}

#[tauri::command(async)]
fn get_smtc_status() -> smtc::SmtcStatus {
    smtc::probe_status()
}

/// Native Rust HTTP GET helper strictly allowlisted to LRCLIB, iTunes Search, and Lumos update config.
/// Eliminates webview CORS preflight failures when fetching lyrics or checking for updates.
#[tauri::command(async)]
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
        .set("User-Agent", USER_AGENT)
        .set("Accept", "application/json")
        .call()
        .map_err(|e| format!("HTTP error: {e}"))?;
    res.into_string().map_err(|e| format!("Read error: {e}"))
}

/// Windows in-app updater: downloads the newest public installer, checks its signature against the
/// built-in key, and launches it. macOS and Linux users update from the download page.
#[tauri::command(async)]
fn download_and_run_update() -> Result<String, String> {
    if !cfg!(target_os = "windows") {
        return Err("Download the new version from the website".to_string());
    }
    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(90))
        .user_agent(USER_AGENT)
        .build();
    let signature = match agent.get(&format!("{UPDATE_URL}.sig")).call() {
        Ok(res) => res.into_string().map_err(|e| format!("Read error: {e}"))?,
        Err(ureq::Error::Status(404, _)) => String::new(),
        Err(e) => return Err(format!("Download failed: {e}")),
    };
    let mut bytes = Vec::new();
    let res = agent.get(UPDATE_URL).call().map_err(|e| format!("Download failed: {e}"))?;
    std::io::Read::read_to_end(&mut res.into_reader(), &mut bytes).map_err(|e| format!("Read error: {e}"))?;
    external::verify_update(&bytes, &signature, env!("CARGO_PKG_VERSION"))?;
    let temp_path = std::env::temp_dir().join("Lumos-Update-Setup.exe");
    std::fs::write(&temp_path, &bytes).map_err(|e| format!("Could not save installer: {e}"))?;

    external::shell_open(&temp_path.to_string_lossy())
        .map_err(|e| format!("Could not launch installer: {e}"))?;
    Ok(temp_path.to_string_lossy().to_string())
}

#[tauri::command(async)]
fn open_external_url(url: String) -> Result<(), String> {
    external::shell_open(external::checked_url(&url)?.as_str())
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
    // `caffeinate` exits by itself if Lumos dies, thanks to -w.
    #[cfg(target_os = "macos")]
    if enabled {
        let mut cmd = host::command("/usr/bin/caffeinate");
        cmd.args(["-d", "-i", "-w", &std::process::id().to_string()]);
        let _ = host::start("caffeinate", cmd);
    } else {
        host::stop("caffeinate");
    }
    // The desktop drops the inhibit when this D-Bus connection closes.
    #[cfg(target_os = "linux")]
    {
        use dbus::blocking::Connection;
        static INHIBIT: Mutex<Option<Connection>> = Mutex::new(None);
        let connection = enabled.then(Connection::new_session).and_then(Result::ok).filter(|c| {
            let proxy = c.with_proxy(
                "org.freedesktop.ScreenSaver",
                "/org/freedesktop/ScreenSaver",
                std::time::Duration::from_secs(2),
            );
            let reply: Result<(u32,), _> =
                proxy.method_call("org.freedesktop.ScreenSaver", "Inhibit", ("Lumos", "Showing lyrics"));
            reply.is_ok()
        });
        if let Ok(mut guard) = INHIBIT.lock() {
            *guard = connection;
        }
    }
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
    apply_on_top(&app, enabled);
    if let Ok(mut guard) = state.settings.lock() {
        guard.always_on_top = enabled;
        let _ = write_settings(&guard);
        let _ = app.emit("settings-changed", guard.clone());
    }
}

/// Every way of showing or hiding the overlay goes through here, so Controls always knows its state.
#[tauri::command]
fn set_overlay_visible(app: AppHandle, visible: bool) {
    if let Some(win) = app.get_webview_window("overlay") {
        let _ = if visible { win.show() } else { win.hide() };
        let _ = app.emit("overlay-visible", visible);
    }
}

fn flip_overlay(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("overlay") {
        set_overlay_visible(app.clone(), !win.is_visible().unwrap_or(false));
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
                primary: primary_name.as_ref().map_or(index == 0, |primary| *primary == name),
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
        .tooltip("Lumos (Right-click to Quit)")
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle_overlay" => flip_overlay(app),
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
                apply_on_top(app, next);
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

/// Wayland gives apps no way to place a window or keep it on top, so the overlay runs through
/// XWayland there. Users can override either variable.
#[cfg(target_os = "linux")]
fn prefer_x11() {
    use std::path::Path;
    if std::env::var_os("WAYLAND_DISPLAY").is_none() || std::env::var_os("DISPLAY").is_none() {
        return;
    }
    let mut defaults = vec![("GDK_BACKEND", "x11")];
    let nvidia = Path::new("/proc/driver/nvidia/version").exists();
    let has_gpu = std::fs::read_dir("/dev/dri")
        .is_ok_and(|dir| dir.flatten().any(|f| f.file_name().to_string_lossy().starts_with("renderD")));
    if !webkit_gpu_works(nvidia, has_gpu) {
        defaults.push(("WEBKIT_DISABLE_DMABUF_RENDERER", "1"));
    }
    for (name, value) in defaults {
        if std::env::var_os(name).is_none() {
            std::env::set_var(name, value);
        }
    }
}

/// WebKit's GPU renderer can leave windows blank with NVIDIA's driver. Without a GPU it still runs, but
/// emulates one and needs about twice the CPU of WebKit's plain software renderer.
#[cfg(any(target_os = "linux", test))]
fn webkit_gpu_works(nvidia: bool, has_gpu: bool) -> bool {
    has_gpu && !nvidia
}

pub fn run() {
    #[cfg(target_os = "linux")]
    prefer_x11();
    let initial = load_settings();
    let now_playing = Arc::new(Mutex::new(None));
    let audio_level = Arc::new(AtomicU32::new(0f32.to_bits()));
    let running = Arc::new(AtomicBool::new(true));
    let running_for_setup = running.clone();
    let running_for_cursor = running.clone();
    let running_for_exit = running.clone();

    #[allow(unused_mut)] // only macOS changes it
    let mut app = tauri::Builder::default()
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
                    let overlay_sc =
                        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyB);
                    let toggle_click =
                        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyL);
                    let quit_sc =
                        Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyQ);

                    if shortcut == &quit_sc {
                        clean_shutdown(app);
                    } else if shortcut == &overlay_sc {
                        flip_overlay(app);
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
            // Raise it first: macOS pushes windows at a normal level down below the menu bar.
            apply_on_top(&handle, initial.always_on_top);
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
            spawn_wasapi_loop(handle.clone(), audio_level.clone(), running_for_setup);
            #[cfg(target_os = "windows")]
            spawn_overlay_cursor_loop(handle, running_for_cursor);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Lumos");

    // macOS lets a window float above other apps' full-screen windows only if it was created while
    // its app had no Dock icon. So start without one and add it once the overlay is up.
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory);

    app.run(move |_app, event| {
        #[cfg(target_os = "macos")]
        if matches!(event, tauri::RunEvent::Ready) {
            let handle = _app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(500));
                let _ = handle.set_activation_policy(tauri::ActivationPolicy::Regular);
                if let Some(controls) = handle.get_webview_window("controls") {
                    let _ = controls.set_focus();
                }
            });
        }
        // Clicking the Dock icon.
        #[cfg(target_os = "macos")]
        if let (tauri::RunEvent::Reopen { .. }, Some(controls)) = (&event, _app.get_webview_window("controls")) {
            let _ = controls.show();
            let _ = controls.set_focus();
        }
        if matches!(event, tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }) {
            running_for_exit.store(false, Ordering::Relaxed);
            apply_keep_awake(false);
            #[cfg(not(target_os = "windows"))]
            host::stop_all();
        }
    });
}

#[cfg(test)]
mod tests {
    #[test]
    fn webkit_uses_the_gpu_only_where_it_is_safe() {
        assert!(super::webkit_gpu_works(false, true), "Intel and AMD");
        assert!(!super::webkit_gpu_works(true, true), "NVIDIA");
        assert!(!super::webkit_gpu_works(false, false), "no GPU");
    }
}
