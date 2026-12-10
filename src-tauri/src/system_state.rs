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
#[cfg_attr(not(windows), allow(dead_code))]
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
#[cfg_attr(not(windows), allow(dead_code))]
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

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ScreenRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

/// Converts a floating-point idle duration into whole seconds, clamping invalid or
/// negative clock readings to `0`.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn sanitize_idle_seconds_f64(seconds: f64) -> u64 {
    if !seconds.is_finite() || seconds <= 0.0 {
        return 0;
    }
    if seconds >= u64::MAX as f64 {
        return u64::MAX;
    }
    seconds.floor() as u64
}

/// Checks whether a normal-layer window fully covers the given display bounds
/// (including the menu bar area on macOS, distinguishing true fullscreen/presentation
/// windows from ordinary maximized windows).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn is_fullscreen_window_covering_display(window: ScreenRect, display: ScreenRect) -> bool {
    if display.width <= 0.0 || display.height <= 0.0 || window.width <= 0.0 || window.height <= 0.0
    {
        return false;
    }
    const TOLERANCE: f64 = 2.0;
    window.x <= display.x + TOLERANCE
        && window.y <= display.y + TOLERANCE
        && (window.x + window.width) >= (display.x + display.width - TOLERANCE)
        && (window.y + window.height) >= (display.y + display.height - TOLERANCE)
}

/// Returns `true` for macOS system shell owners that can legitimately span a full
/// display at normal window layer without representing a user fullscreen app.
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn is_ignored_macos_owner(owner_name: &str) -> bool {
    matches!(
        owner_name,
        "Dock"
            | "Finder"
            | "Window Server"
            | "WindowManager"
            | "Wallpaper"
            | "Control Center"
            | "SystemUIServer"
            | "Notification Center"
            | "loginwindow"
            | "Spotlight"
            | "ScreenSaverEngine"
    )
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

#[cfg(target_os = "macos")]
mod macos_native {
    use std::ffi::{c_char, c_void, CStr};
    use std::ptr;

    use super::{
        is_fullscreen_window_covering_display, is_ignored_macos_owner, sanitize_idle_seconds_f64,
        DndStatus, ScreenRect,
    };

    type CFTypeRef = *const c_void;
    type CFDictionaryRef = *const c_void;
    type CFArrayRef = *const c_void;
    type CFStringRef = *const c_void;
    type CFNumberRef = *const c_void;
    type CFBooleanRef = *const c_void;
    type CFIndex = isize;
    type CFStringEncoding = u32;
    type CFNumberType = isize;
    type CGDirectDisplayID = u32;
    type CGError = i32;
    type CGWindowListOption = u32;
    type CGWindowID = u32;

    const K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE: i32 = 0;
    const K_CG_ANY_INPUT_EVENT_TYPE: u32 = u32::MAX;
    const K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY: CGWindowListOption = 1 << 0;
    const K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS: CGWindowListOption = 1 << 4;
    const K_CG_NULL_WINDOW_ID: CGWindowID = 0;
    const K_CF_STRING_ENCODING_UTF8: CFStringEncoding = 0x0800_0100;
    const K_CF_NUMBER_SINT32_TYPE: CFNumberType = 3;
    const K_CF_NUMBER_FLOAT64_TYPE: CFNumberType = 13;

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct CGPoint {
        x: f64,
        y: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct CGSize {
        width: f64,
        height: f64,
    }

    #[repr(C)]
    #[derive(Clone, Copy, Default)]
    struct CGRect {
        origin: CGPoint,
        size: CGSize,
    }

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
        fn CGGetActiveDisplayList(
            max_displays: u32,
            active_displays: *mut CGDirectDisplayID,
            display_count: *mut u32,
        ) -> CGError;
        fn CGDisplayIsCaptured(display: CGDirectDisplayID) -> u8;
        fn CGDisplayBounds(display: CGDirectDisplayID) -> CGRect;
        fn CGSessionCopyCurrentDictionary() -> CFDictionaryRef;
        fn CGWindowListCopyWindowInfo(
            option: CGWindowListOption,
            relative_to_window: CGWindowID,
        ) -> CFArrayRef;
        fn CGRectMakeWithDictionaryRepresentation(dict: CFDictionaryRef, rect: *mut CGRect) -> u8;
    }

    #[link(name = "CoreFoundation", kind = "framework")]
    extern "C" {
        fn CFRelease(cf: CFTypeRef);
        fn CFArrayGetCount(the_array: CFArrayRef) -> CFIndex;
        fn CFArrayGetValueAtIndex(the_array: CFArrayRef, idx: CFIndex) -> *const c_void;
        fn CFDictionaryGetValue(the_dict: CFDictionaryRef, key: *const c_void) -> *const c_void;
        fn CFStringCreateWithBytes(
            alloc: CFTypeRef,
            bytes: *const u8,
            num_bytes: CFIndex,
            encoding: CFStringEncoding,
            is_external_representation: u8,
        ) -> CFStringRef;
        fn CFStringGetCString(
            the_string: CFStringRef,
            buffer: *mut c_char,
            buffer_size: CFIndex,
            encoding: CFStringEncoding,
        ) -> u8;
        fn CFNumberGetValue(
            number: CFNumberRef,
            the_type: CFNumberType,
            value_ptr: *mut c_void,
        ) -> u8;
        fn CFBooleanGetValue(boolean: CFBooleanRef) -> u8;
        fn CFGetTypeID(cf: CFTypeRef) -> usize;
        fn CFBooleanGetTypeID() -> usize;
        fn CFNumberGetTypeID() -> usize;
        fn CFStringGetTypeID() -> usize;
        fn CFDictionaryGetTypeID() -> usize;
    }

    struct OwnedCf(CFTypeRef);

    impl OwnedCf {
        fn new(ptr: CFTypeRef) -> Option<Self> {
            if ptr.is_null() {
                None
            } else {
                Some(Self(ptr))
            }
        }

        fn as_ptr(&self) -> CFTypeRef {
            self.0
        }
    }

    impl Drop for OwnedCf {
        fn drop(&mut self) {
            if !self.0.is_null() {
                // SAFETY: `OwnedCf` exclusively holds a CoreFoundation Create/Copy reference.
                unsafe { CFRelease(self.0) };
            }
        }
    }

    fn make_cf_string(text: &str) -> Option<OwnedCf> {
        // SAFETY: `text` provides a valid UTF-8 byte slice for the duration of the call.
        let raw = unsafe {
            CFStringCreateWithBytes(
                ptr::null(),
                text.as_ptr(),
                text.len() as CFIndex,
                K_CF_STRING_ENCODING_UTF8,
                0,
            )
        };
        OwnedCf::new(raw)
    }

    unsafe fn dict_get_value(dict: CFDictionaryRef, key: &str) -> Option<CFTypeRef> {
        let cf_key = make_cf_string(key)?;
        let val = CFDictionaryGetValue(dict, cf_key.as_ptr());
        if val.is_null() {
            None
        } else {
            Some(val)
        }
    }

    unsafe fn dict_get_bool(dict: CFDictionaryRef, key: &str) -> Option<bool> {
        let val = dict_get_value(dict, key)?;
        if CFGetTypeID(val) == CFBooleanGetTypeID() {
            Some(CFBooleanGetValue(val) != 0)
        } else if CFGetTypeID(val) == CFNumberGetTypeID() {
            let mut out: i32 = 0;
            let ok = CFNumberGetValue(
                val,
                K_CF_NUMBER_SINT32_TYPE,
                (&mut out as *mut i32).cast::<c_void>(),
            );
            if ok != 0 {
                Some(out != 0)
            } else {
                None
            }
        } else {
            None
        }
    }

    unsafe fn dict_get_i32(dict: CFDictionaryRef, key: &str) -> Option<i32> {
        let val = dict_get_value(dict, key)?;
        if CFGetTypeID(val) != CFNumberGetTypeID() {
            return None;
        }
        let mut out: i32 = 0;
        let ok = CFNumberGetValue(
            val,
            K_CF_NUMBER_SINT32_TYPE,
            (&mut out as *mut i32).cast::<c_void>(),
        );
        if ok != 0 {
            Some(out)
        } else {
            None
        }
    }

    unsafe fn dict_get_f64(dict: CFDictionaryRef, key: &str) -> Option<f64> {
        let val = dict_get_value(dict, key)?;
        if CFGetTypeID(val) != CFNumberGetTypeID() {
            return None;
        }
        let mut out: f64 = 0.0;
        let ok = CFNumberGetValue(
            val,
            K_CF_NUMBER_FLOAT64_TYPE,
            (&mut out as *mut f64).cast::<c_void>(),
        );
        if ok != 0 {
            Some(out)
        } else {
            None
        }
    }

    unsafe fn dict_get_string(dict: CFDictionaryRef, key: &str) -> Option<String> {
        let val = dict_get_value(dict, key)?;
        if CFGetTypeID(val) != CFStringGetTypeID() {
            return None;
        }
        let mut buf = [0 as c_char; 256];
        let ok = CFStringGetCString(
            val,
            buf.as_mut_ptr(),
            buf.len() as CFIndex,
            K_CF_STRING_ENCODING_UTF8,
        );
        if ok == 0 {
            return None;
        }
        CStr::from_ptr(buf.as_ptr())
            .to_str()
            .ok()
            .map(ToOwned::to_owned)
    }

    unsafe fn dict_get_rect(dict: CFDictionaryRef, key: &str) -> Option<ScreenRect> {
        let val = dict_get_value(dict, key)?;
        if CFGetTypeID(val) != CFDictionaryGetTypeID() {
            return None;
        }
        let mut rect = CGRect::default();
        if CGRectMakeWithDictionaryRepresentation(val, &mut rect) != 0 {
            Some(ScreenRect {
                x: rect.origin.x,
                y: rect.origin.y,
                width: rect.size.width,
                height: rect.size.height,
            })
        } else {
            None
        }
    }

    fn active_displays() -> Vec<CGDirectDisplayID> {
        let mut count: u32 = 0;
        // SAFETY: Querying display count with a null output buffer is standard CoreGraphics usage.
        let status = unsafe { CGGetActiveDisplayList(0, ptr::null_mut(), &mut count) };
        if status != 0 || count == 0 {
            return Vec::new();
        }
        let capped = count.min(16);
        let mut ids = vec![0_u32; capped as usize];
        let mut written: u32 = 0;
        // SAFETY: `ids` has capacity for `capped` display IDs.
        let status = unsafe { CGGetActiveDisplayList(capped, ids.as_mut_ptr(), &mut written) };
        if status != 0 {
            return Vec::new();
        }
        ids.truncate(written.min(capped) as usize);
        ids
    }

    fn is_screen_locked() -> bool {
        // SAFETY: `CGSessionCopyCurrentDictionary` returns a Copy-rule CFDictionary or null.
        let Some(dict) = OwnedCf::new(unsafe { CGSessionCopyCurrentDictionary() }) else {
            return false;
        };
        // SAFETY: `dict` is a valid non-null CFDictionary for this scope.
        unsafe { dict_get_bool(dict.as_ptr(), "CGSSessionScreenIsLocked") }.unwrap_or(false)
    }

    fn has_fullscreen_window(display_rects: &[ScreenRect]) -> bool {
        if display_rects.is_empty() {
            return false;
        }
        let options =
            K_CG_WINDOW_LIST_OPTION_ON_SCREEN_ONLY | K_CG_WINDOW_LIST_EXCLUDE_DESKTOP_ELEMENTS;
        // SAFETY: `CGWindowListCopyWindowInfo` returns a Copy-rule CFArray or null.
        let Some(list) =
            OwnedCf::new(unsafe { CGWindowListCopyWindowInfo(options, K_CG_NULL_WINDOW_ID) })
        else {
            return false;
        };

        let self_pid = std::process::id() as i32;
        // SAFETY: `list` is a valid CFArray of CFDictionary window entries.
        let count = unsafe { CFArrayGetCount(list.as_ptr()) };
        for idx in 0..count {
            // SAFETY: `idx` is within `0..count`.
            let entry = unsafe { CFArrayGetValueAtIndex(list.as_ptr(), idx) };
            if entry.is_null() {
                continue;
            }
            // SAFETY: Verify each element is a CFDictionary before reading keys.
            if unsafe { CFGetTypeID(entry) != CFDictionaryGetTypeID() } {
                continue;
            }

            // SAFETY: `entry` is verified as a CFDictionary.
            let layer = unsafe { dict_get_i32(entry, "kCGWindowLayer") }.unwrap_or(-1);
            if layer != 0 {
                continue;
            }

            // SAFETY: `entry` is verified as a CFDictionary.
            let owner_pid = unsafe { dict_get_i32(entry, "kCGWindowOwnerPID") }.unwrap_or(-1);
            if owner_pid == self_pid {
                continue;
            }

            // SAFETY: `entry` is verified as a CFDictionary.
            let alpha = unsafe { dict_get_f64(entry, "kCGWindowAlpha") }.unwrap_or(1.0);
            if alpha <= 0.01 {
                continue;
            }

            // SAFETY: `entry` is verified as a CFDictionary.
            if let Some(owner_name) = unsafe { dict_get_string(entry, "kCGWindowOwnerName") } {
                if is_ignored_macos_owner(&owner_name) {
                    continue;
                }
            }

            // SAFETY: `entry` is verified as a CFDictionary.
            let Some(win_rect) = (unsafe { dict_get_rect(entry, "kCGWindowBounds") }) else {
                continue;
            };

            if display_rects
                .iter()
                .any(|&display| is_fullscreen_window_covering_display(win_rect, display))
            {
                return true;
            }
        }

        false
    }

    pub fn query_system_idle_seconds() -> u64 {
        // SAFETY: `CGEventSourceSecondsSinceLastEventType` has no pointer arguments or preconditions.
        let secs = unsafe {
            CGEventSourceSecondsSinceLastEventType(
                K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION_STATE,
                K_CG_ANY_INPUT_EVENT_TYPE,
            )
        };
        sanitize_idle_seconds_f64(secs)
    }

    pub fn query_dnd_status() -> DndStatus {
        if is_screen_locked() {
            return DndStatus {
                is_busy: true,
                state: "screen_locked".to_string(),
                reason: "系统处于锁屏状态".to_string(),
            };
        }

        let displays = active_displays();
        for &display in &displays {
            // SAFETY: `display` was returned by `CGGetActiveDisplayList`.
            if unsafe { CGDisplayIsCaptured(display) } != 0 {
                return DndStatus {
                    is_busy: true,
                    state: "display_captured".to_string(),
                    reason: "检测到全屏独占应用或游戏".to_string(),
                };
            }
        }

        let display_rects: Vec<ScreenRect> = displays
            .iter()
            .map(|&display| {
                // SAFETY: `display` was returned by `CGGetActiveDisplayList`.
                let bounds = unsafe { CGDisplayBounds(display) };
                ScreenRect {
                    x: bounds.origin.x,
                    y: bounds.origin.y,
                    width: bounds.size.width,
                    height: bounds.size.height,
                }
            })
            .collect();

        if has_fullscreen_window(&display_rects) {
            return DndStatus {
                is_busy: true,
                state: "full_screen".to_string(),
                reason: "检测到全屏应用或演示".to_string(),
            };
        }

        DndStatus {
            is_busy: false,
            state: "available".to_string(),
            reason: String::new(),
        }
    }
}

#[cfg(target_os = "macos")]
pub fn query_system_idle_seconds() -> u64 {
    macos_native::query_system_idle_seconds()
}

#[cfg(not(any(windows, target_os = "macos")))]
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

#[cfg(target_os = "macos")]
pub fn query_dnd_status() -> DndStatus {
    macos_native::query_dnd_status()
}

#[cfg(not(any(windows, target_os = "macos")))]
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

    #[test]
    fn sanitize_idle_seconds_handles_edge_values() {
        assert_eq!(sanitize_idle_seconds_f64(0.0), 0);
        assert_eq!(sanitize_idle_seconds_f64(0.9), 0);
        assert_eq!(sanitize_idle_seconds_f64(12.8), 12);
        assert_eq!(sanitize_idle_seconds_f64(-5.0), 0);
        assert_eq!(sanitize_idle_seconds_f64(f64::NAN), 0);
        assert_eq!(sanitize_idle_seconds_f64(f64::INFINITY), 0);
        assert_eq!(sanitize_idle_seconds_f64(f64::NEG_INFINITY), 0);
    }

    #[test]
    fn fullscreen_window_detection_distinguishes_true_fullscreen_from_maximized() {
        let primary = ScreenRect {
            x: 0.0,
            y: 0.0,
            width: 1512.0,
            height: 982.0,
        };
        let true_fullscreen = ScreenRect {
            x: 0.0,
            y: 0.0,
            width: 1512.0,
            height: 982.0,
        };
        let maximized_below_menubar = ScreenRect {
            x: 0.0,
            y: 37.0,
            width: 1512.0,
            height: 945.0,
        };
        assert!(is_fullscreen_window_covering_display(
            true_fullscreen,
            primary
        ));
        assert!(!is_fullscreen_window_covering_display(
            maximized_below_menubar,
            primary
        ));

        let secondary = ScreenRect {
            x: 1512.0,
            y: 0.0,
            width: 2560.0,
            height: 1440.0,
        };
        let secondary_fullscreen = ScreenRect {
            x: 1512.0,
            y: 0.0,
            width: 2560.0,
            height: 1440.0,
        };
        assert!(is_fullscreen_window_covering_display(
            secondary_fullscreen,
            secondary
        ));
        assert!(!is_fullscreen_window_covering_display(
            secondary_fullscreen,
            primary
        ));
    }

    #[test]
    fn ignored_macos_owners_filter_system_shell_processes() {
        assert!(is_ignored_macos_owner("Dock"));
        assert!(is_ignored_macos_owner("Finder"));
        assert!(is_ignored_macos_owner("Window Server"));
        assert!(!is_ignored_macos_owner("Keynote"));
        assert!(!is_ignored_macos_owner("Google Chrome"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn live_macos_queries_succeed_without_panic() {
        let _idle = query_system_idle_seconds();
        let dnd = query_dnd_status();
        assert!(!dnd.state.is_empty());
    }
}
