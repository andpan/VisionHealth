import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  disable as disableAutostart,
  enable as enableAutostart,
  isEnabled as isAutostartEnabled,
} from '@tauri-apps/plugin-autostart';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification as sendNativeNotification,
} from '@tauri-apps/plugin-notification';
import type {
  DndStatus,
  NotificationPermissionState,
  PlatformAdapter,
  PlatformInfo,
  PlatformNotificationOptions,
  ReminderWindowAction,
  ReminderWindowPayload,
  TrayAction,
  TrayStatePayload,
} from './adapter';

const VALID_TRAY_ACTIONS: ReadonlySet<TrayAction> = new Set([
  'start_now',
  'snooze',
  'toggle_pause',
  'show',
]);

function isTrayAction(value: unknown): value is TrayAction {
  return typeof value === 'string' && VALID_TRAY_ACTIONS.has(value as TrayAction);
}

function isReminderWindowPayload(value: unknown): value is ReminderWindowPayload {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<ReminderWindowPayload>;
  return (
    Array.isArray(candidate.plans) &&
    typeof candidate.activePlanId === 'string' &&
    (candidate.theme === 'day' || candidate.theme === 'night')
  );
}

function isReminderWindowAction(value: unknown): value is ReminderWindowAction {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<ReminderWindowAction> & { planId?: unknown };
  if (candidate.type === 'start') {
    return typeof candidate.planId === 'string' && candidate.planId.length > 0;
  }
  return (
    candidate.type === 'snooze' ||
    candidate.type === 'skip' ||
    candidate.type === 'dismiss'
  );
}

export class TauriPlatformAdapter implements PlatformAdapter {
  readonly kind = 'tauri' as const;
  readonly supportsAutoStart = true;
  readonly supportsIdleDetection = true;
  readonly supportsTray = true;
  readonly supportsDndDetection = true;
  readonly supportsStandaloneReminder = true;

  private cachedPermission: NotificationPermissionState = 'default';

  constructor() {
    void this.syncNotificationPermission();
  }

  getNotificationPermission(): NotificationPermissionState {
    return this.cachedPermission;
  }

  async syncNotificationPermission(): Promise<NotificationPermissionState> {
    try {
      const granted = await isPermissionGranted();
      if (granted) {
        this.cachedPermission = 'granted';
      } else if (this.cachedPermission !== 'denied') {
        this.cachedPermission = 'default';
      }
      return this.cachedPermission;
    } catch {
      return this.cachedPermission;
    }
  }

  async requestNotificationPermission(): Promise<NotificationPermissionState> {
    try {
      const alreadyGranted = await isPermissionGranted();
      if (alreadyGranted) {
        this.cachedPermission = 'granted';
        return 'granted';
      }
      const permission = await requestPermission();
      if (permission === 'granted' || permission === 'denied' || permission === 'default') {
        this.cachedPermission = permission;
        return permission;
      }
      return this.cachedPermission;
    } catch {
      return this.cachedPermission;
    }
  }

  async sendNotification(
    title: string,
    body: string,
    _options?: PlatformNotificationOptions,
  ): Promise<boolean> {
    try {
      const granted = await isPermissionGranted();
      if (!granted) {
        if (this.cachedPermission === 'granted') {
          this.cachedPermission = 'default';
        }
        return false;
      }
      this.cachedPermission = 'granted';
      sendNativeNotification({ title, body });
      return true;
    } catch {
      return false;
    }
  }

  setWindowAttention(active: boolean, label?: string): void {
    void invoke<void>('set_window_attention', {
      active,
      label: label ?? null,
    }).catch(() => {
      // Ignore native window attention errors
    });
  }

  getCapabilitiesNote(): string {
    return '已开启系统通知、托盘后台驻留与智能勿扰';
  }

  async getPlatformInfo(): Promise<PlatformInfo> {
    try {
      const info = await invoke<PlatformInfo>('get_platform_info');
      if (info && typeof info.os === 'string') {
        return {
          os: info.os,
          appVersion: typeof info.appVersion === 'string' ? info.appVersion : '0.2.0',
          isTauri: Boolean(info.isTauri),
        };
      }
    } catch {
      // Fallback below
    }
    return {
      os: 'desktop',
      appVersion: '0.2.0',
      isTauri: true,
    };
  }

  async getAutoStart(): Promise<boolean> {
    try {
      return Boolean(await isAutostartEnabled());
    } catch {
      return false;
    }
  }

  async setAutoStart(enabled: boolean): Promise<boolean> {
    try {
      if (enabled) {
        await enableAutostart();
      } else {
        await disableAutostart();
      }
      return Boolean(await isAutostartEnabled());
    } catch {
      return this.getAutoStart();
    }
  }

  async getSystemIdleSeconds(): Promise<number> {
    try {
      const seconds = await invoke<number>('get_system_idle_seconds');
      return typeof seconds === 'number' && Number.isFinite(seconds) && seconds >= 0
        ? seconds
        : 0;
    } catch {
      return 0;
    }
  }

  async getDndStatus(): Promise<DndStatus> {
    try {
      const result = await invoke<DndStatus>('get_dnd_status');
      if (result && typeof result === 'object') {
        return {
          isBusy: Boolean(result.isBusy),
          state: typeof result.state === 'string' ? result.state : 'unknown',
          reason: typeof result.reason === 'string' ? result.reason : '',
        };
      }
    } catch {
      // Fallback below
    }
    return {
      isBusy: false,
      state: 'available',
      reason: '',
    };
  }

  async syncTrayState(payload: TrayStatePayload): Promise<void> {
    try {
      await invoke<void>('update_tray_state', { payload });
    } catch {
      // Ignore tray sync errors
    }
  }

  onTrayAction(handler: (action: TrayAction) => void): () => void {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void listen<{ action?: unknown } | string>('tray://action', (event) => {
      if (disposed) {
        return;
      }
      const raw = event.payload;
      const candidate =
        typeof raw === 'string'
          ? raw
          : raw && typeof raw === 'object'
            ? raw.action
            : undefined;
      if (isTrayAction(candidate)) {
        handler(candidate);
      }
    })
      .then((unlistenFn) => {
        if (disposed) {
          unlistenFn();
        } else {
          unlisten = unlistenFn;
        }
      })
      .catch(() => {
        // Ignore event subscription errors
      });

    return () => {
      disposed = true;
      if (unlisten) {
        unlisten();
        unlisten = null;
      }
    };
  }

  async setCloseToTray(enabled: boolean): Promise<void> {
    try {
      await invoke<void>('set_close_to_tray', { enabled });
    } catch {
      // Ignore close-to-tray errors
    }
  }

  async presentReminderWindow(bringToFront = false): Promise<void> {
    try {
      await invoke<void>('show_gentle_reminder_window', { bringToFront });
    } catch {
      // Ignore gentle reminder window errors
    }
  }

  async showStandaloneReminder(payload: ReminderWindowPayload): Promise<boolean> {
    const TIMEOUT_MS = 2500;
    let timerId: number | null = null;
    try {
      const invokePromise = invoke<void>('show_standalone_reminder', { payload }).then(
        () => true,
      );
      const timeoutPromise = new Promise<boolean>((resolve) => {
        timerId = window.setTimeout(() => resolve(false), TIMEOUT_MS);
      });
      return await Promise.race([invokePromise, timeoutPromise]);
    } catch {
      return false;
    } finally {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    }
  }

  async hideStandaloneReminder(): Promise<void> {
    try {
      await invoke<void>('hide_standalone_reminder');
    } catch {
      // Ignore standalone reminder hide errors
    }
  }

  async getPendingReminderPayload(): Promise<ReminderWindowPayload | null> {
    try {
      const payload = await invoke<unknown>('get_pending_reminder_payload');
      return isReminderWindowPayload(payload) ? payload : null;
    } catch {
      return null;
    }
  }

  onReminderPayload(handler: (payload: ReminderWindowPayload) => void): () => void {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void listen<unknown>('reminder://payload', (event) => {
      if (disposed) {
        return;
      }
      if (isReminderWindowPayload(event.payload)) {
        handler(event.payload);
      }
    })
      .then((unlistenFn) => {
        if (disposed) {
          unlistenFn();
        } else {
          unlisten = unlistenFn;
        }
      })
      .catch(() => {
        // Ignore reminder payload subscription errors
      });

    return () => {
      disposed = true;
      if (unlisten) {
        unlisten();
        unlisten = null;
      }
    };
  }

  async emitReminderAction(action: ReminderWindowAction): Promise<void> {
    try {
      await invoke<void>('emit_reminder_action', { action });
    } catch {
      // Ignore reminder action emit errors
    }
  }

  onReminderAction(handler: (action: ReminderWindowAction) => void): () => void {
    let disposed = false;
    let unlisten: (() => void) | null = null;

    void listen<unknown>('reminder://action', (event) => {
      if (disposed) {
        return;
      }
      if (isReminderWindowAction(event.payload)) {
        handler(event.payload);
      }
    })
      .then((unlistenFn) => {
        if (disposed) {
          unlistenFn();
        } else {
          unlisten = unlistenFn;
        }
      })
      .catch(() => {
        // Ignore reminder action subscription errors
      });

    return () => {
      disposed = true;
      if (unlisten) {
        unlisten();
        unlisten = null;
      }
    };
  }

  async showMainForTraining(hideReminder = true): Promise<void> {
    try {
      await invoke<void>('show_main_for_training', { hideReminder });
    } catch {
      // Ignore show main window errors
    }
  }

  async setFullscreen(fullscreen: boolean): Promise<boolean> {
    try {
      await invoke<void>('set_window_fullscreen', { fullscreen });
      return fullscreen;
    } catch {
      // Graceful fallback to WebView Fullscreen API
      if (typeof document !== 'undefined') {
        try {
          if (
            fullscreen &&
            !document.fullscreenElement &&
            typeof document.documentElement.requestFullscreen === 'function'
          ) {
            await document.documentElement.requestFullscreen();
            return Boolean(document.fullscreenElement);
          }
          if (
            !fullscreen &&
            document.fullscreenElement &&
            typeof document.exitFullscreen === 'function'
          ) {
            await document.exitFullscreen();
            return false;
          }
        } catch {
          // Ignore fallback errors
        }
      }
      return false;
    }
  }
}
