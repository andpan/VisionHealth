mod system_state;
mod tray;

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};

use serde::Serialize;
use tauri::{
    AppHandle, Emitter, Manager, State, UserAttentionType, WebviewUrl, WebviewWindowBuilder,
    WindowEvent,
};

use system_state::{query_dnd_status, query_system_idle_seconds, DndStatus};
use tray::{
    apply_tray_state, init_tray, show_and_focus_main_window, TrayHandles, TrayStatePayload,
};

pub const BASE_WINDOW_TITLE: &str = "舒目 VisionHealth";
pub const MAIN_WINDOW_LABEL: &str = "main";
pub const REMINDER_WINDOW_LABEL: &str = "reminder";
pub const REMINDER_WINDOW_TITLE: &str = "舒目 · 护眼提醒";
pub const REMINDER_WINDOW_URL: &str = "index.html?window=reminder";
pub const REMINDER_PAYLOAD_EVENT: &str = "reminder://payload";
pub const REMINDER_ACTION_EVENT: &str = "reminder://action";

pub struct AppRuntimeState {
    pub close_to_tray: AtomicBool,
    pub is_quitting: AtomicBool,
    pub pending_reminder_payload: Mutex<Option<serde_json::Value>>,
}

impl Default for AppRuntimeState {
    fn default() -> Self {
        Self {
            close_to_tray: AtomicBool::new(true),
            is_quitting: AtomicBool::new(false),
            pending_reminder_payload: Mutex::new(None),
        }
    }
}

impl AppRuntimeState {
    pub fn set_pending_reminder_payload(&self, payload: serde_json::Value) {
        let mut guard = self
            .pending_reminder_payload
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *guard = Some(payload);
    }

    pub fn get_pending_reminder_payload(&self) -> Option<serde_json::Value> {
        self.pending_reminder_payload
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    pub fn should_hide_on_close(&self, window_label: &str) -> bool {
        if self.is_quitting.load(Ordering::SeqCst) {
            return false;
        }
        if window_label == REMINDER_WINDOW_LABEL {
            return true;
        }
        self.close_to_tray.load(Ordering::SeqCst)
    }
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    pub os: String,
    pub app_version: String,
    pub is_tauri: bool,
}

fn format_window_title(active: bool, label: Option<&str>) -> String {
    if active {
        if let Some(prefix) = label.map(str::trim).filter(|s| !s.is_empty()) {
            return format!("{prefix} · {BASE_WINDOW_TITLE}");
        }
    }
    BASE_WINDOW_TITLE.to_string()
}

#[tauri::command]
fn get_system_idle_seconds() -> u64 {
    query_system_idle_seconds()
}

#[tauri::command]
fn get_dnd_status() -> DndStatus {
    query_dnd_status()
}

#[tauri::command]
fn update_tray_state(
    app: AppHandle,
    handles: State<'_, TrayHandles>,
    payload: TrayStatePayload,
) -> Result<(), String> {
    apply_tray_state(&app, &handles, &payload)
}

#[tauri::command]
fn set_close_to_tray(state: State<'_, AppRuntimeState>, enabled: bool) {
    state.close_to_tray.store(enabled, Ordering::SeqCst);
}

#[tauri::command]
fn set_window_attention(app: AppHandle, active: bool, label: Option<String>) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };

    let attention = if active {
        Some(UserAttentionType::Informational)
    } else {
        None
    };
    window
        .request_user_attention(attention)
        .map_err(|err| format!("failed to request user attention: {err}"))?;

    let title = format_window_title(active, label.as_deref());
    let _ = window.set_title(&title);

    Ok(())
}

#[tauri::command]
fn show_gentle_reminder_window(app: AppHandle, bring_to_front: bool) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };

    if window.is_minimized().unwrap_or(false) {
        window
            .unminimize()
            .map_err(|err| format!("failed to unminimize window: {err}"))?;
    }

    if !window.is_visible().unwrap_or(true) {
        window
            .show()
            .map_err(|err| format!("failed to show window: {err}"))?;
    }

    let _ = window.request_user_attention(Some(UserAttentionType::Informational));

    // Gentle opt-in focus only; never enforce always-on-top or lock screen.
    if bring_to_front {
        let _ = window.set_focus();
    }

    Ok(())
}

#[tauri::command]
fn set_window_fullscreen(app: AppHandle, fullscreen: bool) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Ok(());
    };

    window
        .set_fullscreen(fullscreen)
        .map_err(|err| format!("failed to toggle fullscreen: {err}"))
}

fn build_reminder_window(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    if let Some(existing) = app.get_webview_window(REMINDER_WINDOW_LABEL) {
        return Ok(existing);
    }

    WebviewWindowBuilder::new(
        app,
        REMINDER_WINDOW_LABEL,
        WebviewUrl::App(REMINDER_WINDOW_URL.into()),
    )
    .title(REMINDER_WINDOW_TITLE)
    .inner_size(628.0, 494.0)
    .resizable(false)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .center()
    .visible(false)
    .build()
    .map_err(|err| format!("failed to build reminder window: {err}"))
}

#[tauri::command]
async fn show_standalone_reminder(
    app: AppHandle,
    state: State<'_, AppRuntimeState>,
    payload: serde_json::Value,
) -> Result<(), String> {
    state.set_pending_reminder_payload(payload.clone());

    let window = build_reminder_window(&app)?;

    let _ = window.emit_to(REMINDER_WINDOW_LABEL, REMINDER_PAYLOAD_EVENT, payload);

    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }
    let _ = window.center();
    window
        .show()
        .map_err(|err| format!("failed to show reminder window: {err}"))?;
    let _ = window.set_focus();

    Ok(())
}

#[tauri::command]
fn get_pending_reminder_payload(state: State<'_, AppRuntimeState>) -> Option<serde_json::Value> {
    state.get_pending_reminder_payload()
}

#[tauri::command]
fn hide_standalone_reminder(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window(REMINDER_WINDOW_LABEL) {
        window
            .hide()
            .map_err(|err| format!("failed to hide reminder window: {err}"))?;
    }
    Ok(())
}

fn offset_json_rect(rect: &mut serde_json::Value, dx: f64, dy: f64) {
    if let Some(obj) = rect.as_object_mut() {
        if let Some(x) = obj.get("x").and_then(|v| v.as_f64()) {
            obj.insert("x".to_string(), serde_json::json!(x + dx));
        }
        if let Some(y) = obj.get("y").and_then(|v| v.as_f64()) {
            obj.insert("y".to_string(), serde_json::json!(y + dy));
        }
    }
}

#[tauri::command]
fn emit_reminder_action(app: AppHandle, mut action: serde_json::Value) -> Result<(), String> {
    let is_start = action.get("type").and_then(|v| v.as_str()) == Some("start");

    if let Some(reminder) = app.get_webview_window(REMINDER_WINDOW_LABEL) {
        if is_start {
            // Translate window-local CSS coords to monitor-relative fullscreen logical coords
            // so the main fullscreen stage morphs smoothly from the exact reminder screen position.
            if let (Ok(win_pos), Ok(scale)) = (reminder.outer_position(), reminder.scale_factor()) {
                let scale = if scale > 0.0 { scale } else { 1.0 };
                let (mon_x, mon_y) = reminder
                    .current_monitor()
                    .ok()
                    .flatten()
                    .map(|m| {
                        let p = m.position();
                        (p.x, p.y)
                    })
                    .unwrap_or((0, 0));
                let offset_x = (win_pos.x - mon_x) as f64 / scale;
                let offset_y = (win_pos.y - mon_y) as f64 / scale;

                if let Some(origin) = action.get_mut("launchOrigin") {
                    if let Some(btn) = origin.get_mut("buttonRect") {
                        offset_json_rect(btn, offset_x, offset_y);
                    }
                    if let Some(card) = origin.get_mut("cardRect") {
                        offset_json_rect(card, offset_x, offset_y);
                    }
                }
            }
            // Keep reminder visible for ~2 frames until main fullscreen stage paints its handoff frame
        } else {
            let _ = reminder.hide();
        }
    }

    if let Some(main) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let _ = main.emit_to(MAIN_WINDOW_LABEL, REMINDER_ACTION_EVENT, action);
    }

    Ok(())
}

#[tauri::command]
fn show_main_for_training(app: AppHandle, hide_reminder: Option<bool>) -> Result<(), String> {
    if hide_reminder.unwrap_or(true) {
        if let Some(reminder) = app.get_webview_window(REMINDER_WINDOW_LABEL) {
            let _ = reminder.hide();
        }
    }

    let Some(main) = app.get_webview_window(MAIN_WINDOW_LABEL) else {
        return Ok(());
    };

    if main.is_minimized().unwrap_or(false) {
        main.unminimize()
            .map_err(|err| format!("failed to unminimize main window: {err}"))?;
    }

    main.show()
        .map_err(|err| format!("failed to show main window: {err}"))?;
    let _ = main.set_fullscreen(true);
    let _ = main.set_focus();

    Ok(())
}

#[tauri::command]
fn get_platform_info(app: AppHandle) -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS.to_string(),
        app_version: app.package_info().version.to_string(),
        is_tauri: true,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            show_and_focus_main_window(app);
        }))
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .manage(AppRuntimeState::default())
        .setup(|app| {
            let handles = init_tray(app)?;
            app.manage(handles);

            // Pre-create hidden standalone reminder window off the UI command path
            // so subsequent triggers are instantaneous and immune to WebView2 init stalls.
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = build_reminder_window(&handle);
            });

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<AppRuntimeState>();
                if state.should_hide_on_close(window.label()) {
                    api.prevent_close();
                    let _ = window.hide();
                } else if window.label() == MAIN_WINDOW_LABEL {
                    state.is_quitting.store(true, Ordering::SeqCst);
                    if let Some(reminder) = window
                        .app_handle()
                        .get_webview_window(REMINDER_WINDOW_LABEL)
                    {
                        let _ = reminder.destroy();
                    }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_system_idle_seconds,
            get_dnd_status,
            update_tray_state,
            set_close_to_tray,
            set_window_attention,
            show_gentle_reminder_window,
            set_window_fullscreen,
            show_standalone_reminder,
            get_pending_reminder_payload,
            hide_standalone_reminder,
            emit_reminder_action,
            show_main_for_training,
            get_platform_info,
        ])
        .build(tauri::generate_context!())
        .expect("error while building VisionHealth desktop application");

    app.run(|app_handle, event| {
        #[cfg(target_os = "macos")]
        if let tauri::RunEvent::Reopen {
            has_visible_windows,
            ..
        } = event
        {
            if !has_visible_windows {
                show_and_focus_main_window(app_handle);
            }
        }
        #[cfg(not(target_os = "macos"))]
        let _ = (app_handle, event);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attention_title_formats_prefix_and_resets_cleanly() {
        assert_eq!(
            format_window_title(true, Some("护眼提醒")),
            "护眼提醒 · 舒目 VisionHealth"
        );
        assert_eq!(format_window_title(true, Some("   ")), "舒目 VisionHealth");
        assert_eq!(format_window_title(true, None), "舒目 VisionHealth");
        assert_eq!(
            format_window_title(false, Some("护眼提醒")),
            "舒目 VisionHealth"
        );
    }

    #[test]
    fn platform_info_serializes_with_camel_case() {
        let info = PlatformInfo {
            os: "windows".to_string(),
            app_version: "0.1.0".to_string(),
            is_tauri: true,
        };
        let value = serde_json::to_value(&info).expect("serialize PlatformInfo");
        assert_eq!(value["os"], "windows");
        assert_eq!(value["appVersion"], "0.1.0");
        assert_eq!(value["isTauri"], true);
    }

    #[test]
    fn pending_reminder_payload_stores_and_clones_cleanly() {
        let state = AppRuntimeState::default();
        assert_eq!(state.get_pending_reminder_payload(), None);

        let first = serde_json::json!({
            "activePlanId": "quick-relax",
            "theme": "eye-care",
            "plans": []
        });
        state.set_pending_reminder_payload(first.clone());
        assert_eq!(state.get_pending_reminder_payload(), Some(first.clone()));
        assert_eq!(state.get_pending_reminder_payload(), Some(first));

        let updated = serde_json::json!({
            "activePlanId": "deep-focus",
            "theme": "light",
            "plans": []
        });
        state.set_pending_reminder_payload(updated.clone());
        assert_eq!(state.get_pending_reminder_payload(), Some(updated));
    }

    #[test]
    fn close_policy_hides_reminder_until_quitting_and_respects_main_tray_setting() {
        let state = AppRuntimeState::default();

        // Default: close_to_tray = true, is_quitting = false
        assert!(state.should_hide_on_close(REMINDER_WINDOW_LABEL));
        assert!(state.should_hide_on_close(MAIN_WINDOW_LABEL));

        // When close_to_tray = false, reminder still hides on normal close, while main exits.
        state.close_to_tray.store(false, Ordering::SeqCst);
        assert!(state.should_hide_on_close(REMINDER_WINDOW_LABEL));
        assert!(!state.should_hide_on_close(MAIN_WINDOW_LABEL));

        // When quitting, neither window blocks exit.
        state.close_to_tray.store(true, Ordering::SeqCst);
        state.is_quitting.store(true, Ordering::SeqCst);
        assert!(!state.should_hide_on_close(REMINDER_WINDOW_LABEL));
        assert!(!state.should_hide_on_close(MAIN_WINDOW_LABEL));
    }
}
