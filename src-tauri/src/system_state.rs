use serde::Serialize;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DndStatus {
    pub is_busy: bool,
    pub state: String,
    pub reason: String,
}

/// Computes elapsed idle seconds from 32-bit Windows millisecond tick counters,
/// handling the 49.7-day `u32` wraparound safely via `wrapping_sub`.
pub fn compute_idle_seconds(now_tick_ms: u32, last_input_tick_ms: u32) -> u64 {
    let elapsed_ms = now_tick_ms.wrapping_sub(last_input_tick_ms);
    // Guard against tiny monotonic clock skew where `last_input` appears marginally ahead of `now`.
    if elapsed_ms > 0xF000_0000 {
        return 0;
    }
    u64::from(elapsed_ms) / 1000
}

/// Maps Windows `QUERY_USER_NOTIFICATION_STATE` numeric values to `DndStatus`.
///
/// Reference values from `shellapi.h`:
/// - `1`: `QUNS_NOT_PRESENT`
/// - `2`: `QUNS_BUSY`
/// - `3`: `QUNS_RUNNING_D3D_FULL_SCREEN`
/// - `4`: `QUNS_PRESENTATION_MODE`
/// - `5`: `QUNS_ACCEPTS_NOTIFICATIONS`
/// - `6`: `QUNS_QUIET_TIME`
/// - `7`: `QUNS_APP`
pub fn map_quns_state(quns_code: i32) -> DndStatus {
    match quns_code {
        2 => DndStatus {
            is_busy: true,
            state: "busy".to_string(),
            reason: "系统处于忙碌/勿扰态".to_string(),
        },
        3 => DndStatus {
            is_busy: true,
            state: "d3d_full_screen".to_string(),
            reason: "检测到全屏应用或游戏".to_string(),
        },
        4 => DndStatus {
            is_busy: true,
            state: "presentation_mode".to_string(),
            reason: "检测到演示模式".to_string(),
        },
        1 => DndStatus {
            is_busy: false,
            state: "not_present".to_string(),
            reason: String::new(),
        },
        5 => DndStatus {
            is_busy: false,
            state: "accepts_notifications".to_string(),
            reason: String::new(),
        },
        6 => DndStatus {
            is_busy: false,
            state: "quiet_time".to_string(),
            reason: String::new(),
        },
        7 => DndStatus {
            is_busy: false,
            state: "app".to_string(),
            reason: String::new(),
        },
        _ => DndStatus {
            is_busy: false,
            state: "unknown".to_string(),
            reason: String::new(),
        },
    }
}

#[cfg(windows)]
pub fn query_system_idle_seconds() -> u64 {
    use std::mem::size_of;
    use windows_sys::Win32::System::SystemInformation::GetTickCount;
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};

    let mut last_input = LASTINPUTINFO {
        cbSize: size_of::<LASTINPUTINFO>() as u32,
        dwTime: 0,
    };

    // SAFETY: `last_input` is properly initialized with `cbSize` matching `LASTINPUTINFO`.
    let ok = unsafe { GetLastInputInfo(&mut last_input) };
    if ok == 0 {
        return 0;
    }

    // SAFETY: `GetTickCount` has no preconditions and returns the system uptime in milliseconds.
    let now_tick = unsafe { GetTickCount() };
    compute_idle_seconds(now_tick, last_input.dwTime)
}

#[cfg(not(windows))]
pub fn query_system_idle_seconds() -> u64 {
    0
}

#[cfg(windows)]
pub fn query_dnd_status() -> DndStatus {
    use windows_sys::Win32::Foundation::S_OK;
    use windows_sys::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUERY_USER_NOTIFICATION_STATE, QUNS_ACCEPTS_NOTIFICATIONS,
    };

    let mut state: QUERY_USER_NOTIFICATION_STATE = QUNS_ACCEPTS_NOTIFICATIONS;
    // SAFETY: `state` is a valid mutable pointer to `QUERY_USER_NOTIFICATION_STATE`.
    let hr = unsafe { SHQueryUserNotificationState(&mut state) };
    if hr == S_OK {
        map_quns_state(state)
    } else {
        DndStatus {
            is_busy: false,
            state: "unavailable".to_string(),
            reason: String::new(),
        }
    }
}

#[cfg(not(windows))]
pub fn query_dnd_status() -> DndStatus {
    DndStatus {
        is_busy: false,
        state: "unsupported".to_string(),
        reason: String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn idle_seconds_normal_elapsed() {
        assert_eq!(compute_idle_seconds(10_500, 10_000), 0);
        assert_eq!(compute_idle_seconds(15_000, 10_000), 5);
        assert_eq!(compute_idle_seconds(310_999, 10_000), 300);
    }

    #[test]
    fn idle_seconds_handles_49_day_u32_wraparound() {
        let last_input = u32::MAX - 4_999; // 5 seconds before u32 rollover
        let now_tick = 5_000; // 5 seconds after rollover
        assert_eq!(compute_idle_seconds(now_tick, last_input), 10);

        let last_input_edge = u32::MAX;
        let now_tick_edge = 1_000;
        assert_eq!(compute_idle_seconds(now_tick_edge, last_input_edge), 1);
    }

    #[test]
    fn idle_seconds_guards_negative_tick_skew() {
        assert_eq!(compute_idle_seconds(10_000, 10_005), 0);
        assert_eq!(compute_idle_seconds(0, 10), 0);
    }

    #[test]
    fn dnd_mapping_marks_busy_and_fullscreen_states() {
        let busy = map_quns_state(2);
        assert!(busy.is_busy);
        assert_eq!(busy.state, "busy");
        assert!(!busy.reason.is_empty());

        let d3d = map_quns_state(3);
        assert!(d3d.is_busy);
        assert_eq!(d3d.state, "d3d_full_screen");
        assert!(d3d.reason.contains("全屏"));

        let presentation = map_quns_state(4);
        assert!(presentation.is_busy);
        assert_eq!(presentation.state, "presentation_mode");
        assert!(presentation.reason.contains("演示"));
    }

    #[test]
    fn dnd_mapping_marks_accepts_and_other_states_non_busy() {
        for code in [1, 5, 6, 7, 99, -1] {
            let status = map_quns_state(code);
            assert!(!status.is_busy, "expected code {code} to be non-busy");
            assert!(status.reason.is_empty());
        }
    }

    #[test]
    fn dnd_status_serializes_with_camel_case() {
        let status = map_quns_state(3);
        let value = serde_json::to_value(&status).expect("serialize DndStatus");
        assert_eq!(value["isBusy"], true);
        assert_eq!(value["state"], "d3d_full_screen");
        assert_eq!(value["reason"], "检测到全屏应用或游戏");
    }

    #[cfg(windows)]
    #[test]
    fn win32_quns_constants_match_mapping_codes() {
        use windows_sys::Win32::UI::Shell::{
            QUNS_ACCEPTS_NOTIFICATIONS, QUNS_APP, QUNS_BUSY, QUNS_NOT_PRESENT,
            QUNS_PRESENTATION_MODE, QUNS_QUIET_TIME, QUNS_RUNNING_D3D_FULL_SCREEN,
        };

        assert_eq!(QUNS_NOT_PRESENT, 1);
        assert_eq!(QUNS_BUSY, 2);
        assert_eq!(QUNS_RUNNING_D3D_FULL_SCREEN, 3);
        assert_eq!(QUNS_PRESENTATION_MODE, 4);
        assert_eq!(QUNS_ACCEPTS_NOTIFICATIONS, 5);
        assert_eq!(QUNS_QUIET_TIME, 6);
        assert_eq!(QUNS_APP, 7);
    }

    #[cfg(windows)]
    #[test]
    fn live_win32_queries_succeed_without_panic() {
        let _idle = query_system_idle_seconds();
        let dnd = query_dnd_status();
        assert!(!dnd.state.is_empty());
    }
}
