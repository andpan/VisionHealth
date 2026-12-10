use std::sync::atomic::Ordering;

use serde::{Deserialize, Serialize};
#[cfg(not(target_os = "macos"))]
use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
use tauri::{
    image::Image,
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    App, AppHandle, Emitter, Manager, Wry,
};

use crate::AppRuntimeState;

pub const TRAY_ID: &str = "main-tray";
pub const TRAY_ACTION_EVENT: &str = "tray://action";

const MENU_ID_STATUS: &str = "tray_status";
const MENU_ID_SHOW: &str = "tray_show";
const MENU_ID_START_NOW: &str = "tray_start_now";
const MENU_ID_SNOOZE: &str = "tray_snooze";
const MENU_ID_TOGGLE_PAUSE: &str = "tray_toggle_pause";
const MENU_ID_QUIT: &str = "tray_quit";

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayStatePayload {
    pub status_text: String,
    pub tooltip: String,
    pub is_paused: bool,
    pub is_running: bool,
    #[serde(default = "default_true")]
    pub can_start_now: bool,
    #[serde(default = "default_true")]
    pub can_snooze: bool,
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize)]
struct TrayActionPayload {
    action: &'static str,
}

pub struct TrayHandles {
    status_item: MenuItem<Wry>,
    start_now_item: MenuItem<Wry>,
    snooze_item: MenuItem<Wry>,
    toggle_pause_item: MenuItem<Wry>,
}

pub fn toggle_pause_menu_label(is_running: bool, is_paused: bool) -> &'static str {
    if is_running && !is_paused {
        "暂停计时"
    } else if is_paused {
        "恢复计时"
    } else {
        "开始计时"
    }
}

pub fn show_and_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        if window.is_minimized().unwrap_or(false) {
            let _ = window.unminimize();
        }
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn emit_tray_action(app: &AppHandle, action: &'static str) {
    let _ = app.emit(TRAY_ACTION_EVENT, TrayActionPayload { action });
}

pub fn init_tray(app: &App) -> tauri::Result<TrayHandles> {
    let status_item = MenuItem::with_id(
        app,
        MENU_ID_STATUS,
        "舒目 VisionHealth · 待命中",
        false,
        None::<&str>,
    )?;
    let sep_top = PredefinedMenuItem::separator(app)?;
    let show_item = MenuItem::with_id(app, MENU_ID_SHOW, "显示主窗口", true, None::<&str>)?;
    let start_now_item =
        MenuItem::with_id(app, MENU_ID_START_NOW, "立即开始护眼", true, None::<&str>)?;
    let snooze_item = MenuItem::with_id(app, MENU_ID_SNOOZE, "5 分钟后提醒", true, None::<&str>)?;
    let toggle_pause_item =
        MenuItem::with_id(app, MENU_ID_TOGGLE_PAUSE, "开始计时", true, None::<&str>)?;
    let sep_bottom = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_ID_QUIT, "退出舒目", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &status_item,
            &sep_top,
            &show_item,
            &start_now_item,
            &snooze_item,
            &toggle_pause_item,
            &sep_bottom,
            &quit_item,
        ],
    )?;

    #[cfg(target_os = "macos")]
    let tray_icon = Image::from_bytes(include_bytes!("../icons/tray-icon-macos.png"))
        .ok()
        .or_else(|| app.default_window_icon().cloned());

    #[cfg(not(target_os = "macos"))]
    let tray_icon = Image::from_bytes(include_bytes!("../icons/tray-icon.png"))
        .ok()
        .or_else(|| app.default_window_icon().cloned());

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("舒目 VisionHealth")
        .show_menu_on_left_click(cfg!(target_os = "macos"))
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_ID_SHOW => {
                show_and_focus_main_window(app);
                emit_tray_action(app, "show");
            }
            MENU_ID_START_NOW => {
                if let Some(reminder) = app.get_webview_window(crate::REMINDER_WINDOW_LABEL) {
                    let _ = reminder.hide();
                }
                emit_tray_action(app, "start_now");
            }
            MENU_ID_SNOOZE => {
                emit_tray_action(app, "snooze");
            }
            MENU_ID_TOGGLE_PAUSE => {
                emit_tray_action(app, "toggle_pause");
            }
            MENU_ID_QUIT => {
                if let Some(runtime) = app.try_state::<AppRuntimeState>() {
                    runtime.is_quitting.store(true, Ordering::SeqCst);
                }
                if let Some(reminder) = app.get_webview_window(crate::REMINDER_WINDOW_LABEL) {
                    let _ = reminder.destroy();
                }
                app.exit(0);
            }
            _ => {}
        });

    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.on_tray_icon_event(|tray, event| match event {
            TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            }
            | TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } => {
                let app = tray.app_handle();
                show_and_focus_main_window(app);
                emit_tray_action(app, "show");
            }
            _ => {}
        });
    }

    if let Some(icon) = tray_icon {
        #[cfg(target_os = "macos")]
        {
            builder = builder.icon_templated(icon);
        }
        #[cfg(not(target_os = "macos"))]
        {
            builder = builder.icon(icon);
        }
    }

    builder.build(app)?;

    Ok(TrayHandles {
        status_item,
        start_now_item,
        snooze_item,
        toggle_pause_item,
    })
}

pub fn apply_tray_state(
    app: &AppHandle,
    handles: &TrayHandles,
    payload: &TrayStatePayload,
) -> Result<(), String> {
    if !payload.status_text.is_empty() {
        handles
            .status_item
            .set_text(&payload.status_text)
            .map_err(|err| format!("failed to update tray status text: {err}"))?;
    }

    let _ = handles.start_now_item.set_enabled(payload.can_start_now);
    let _ = handles.snooze_item.set_enabled(payload.can_snooze);

    let toggle_label = toggle_pause_menu_label(payload.is_running, payload.is_paused);
    handles
        .toggle_pause_item
        .set_text(toggle_label)
        .map_err(|err| format!("failed to update tray toggle text: {err}"))?;

    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        let tooltip = if payload.tooltip.is_empty() {
            "舒目 VisionHealth"
        } else {
            payload.tooltip.as_str()
        };
        tray.set_tooltip(Some(tooltip))
            .map_err(|err| format!("failed to update tray tooltip: {err}"))?;
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toggle_pause_label_reflects_timer_state() {
        assert_eq!(toggle_pause_menu_label(true, false), "暂停计时");
        assert_eq!(toggle_pause_menu_label(false, true), "恢复计时");
        assert_eq!(toggle_pause_menu_label(true, true), "恢复计时");
        assert_eq!(toggle_pause_menu_label(false, false), "开始计时");
    }

    #[test]
    fn tray_payload_deserializes_from_camel_case() {
        let raw = r#"{
            "statusText": "下次护眼 18:40",
            "tooltip": "舒目 VisionHealth · 18:40",
            "isPaused": false,
            "isRunning": true
        }"#;
        let payload: TrayStatePayload =
            serde_json::from_str(raw).expect("deserialize TrayStatePayload");
        assert_eq!(payload.status_text, "下次护眼 18:40");
        assert_eq!(payload.tooltip, "舒目 VisionHealth · 18:40");
        assert!(!payload.is_paused);
        assert!(payload.is_running);
        assert!(payload.can_start_now);
        assert!(payload.can_snooze);
    }

    #[test]
    fn tray_action_payload_serializes_expected_shape() {
        let value = serde_json::to_value(TrayActionPayload {
            action: "start_now",
        })
        .expect("serialize TrayActionPayload");
        assert_eq!(value["action"], "start_now");
    }
}
