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

const DEFAULT_ATTENTION_LABEL = '护眼提醒';
const TITLE_BLINK_INTERVAL_MS = 1200;

function detectBrowserOs(): string {
  if (typeof navigator === 'undefined') {
    return 'web';
  }
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('win')) {
    return 'windows';
  }
  if (ua.includes('mac')) {
    return 'macos';
  }
  if (ua.includes('linux')) {
    return 'linux';
  }
  return 'web';
}

export class WebPlatformAdapter implements PlatformAdapter {
  readonly kind = 'web' as const;
  readonly supportsAutoStart = false;
  readonly supportsIdleDetection = false;
  readonly supportsTray = false;
  readonly supportsDndDetection = false;
  readonly supportsStandaloneReminder = false;

  private baseTitle: string | null = null;
  private attentionTimer: number | null = null;
  private attentionToggle = false;

  getNotificationPermission(): NotificationPermissionState {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return window.Notification.permission;
  }

  async syncNotificationPermission(): Promise<NotificationPermissionState> {
    return this.getNotificationPermission();
  }

  async requestNotificationPermission(): Promise<NotificationPermissionState> {
    const current = this.getNotificationPermission();
    if (current === 'unsupported' || current === 'granted' || current === 'denied') {
      return current;
    }
    try {
      const result = await window.Notification.requestPermission();
      return result;
    } catch {
      return this.getNotificationPermission();
    }
  }

  async sendNotification(
    title: string,
    body: string,
    options?: PlatformNotificationOptions,
  ): Promise<boolean> {
    if (this.getNotificationPermission() !== 'granted') {
      return false;
    }
    try {
      const notification = new window.Notification(title, {
        body,
        tag: options?.tag ?? 'vision-health-reminder',
        silent: options?.silent ?? true,
      });
      notification.onclick = () => {
        try {
          window.focus();
        } catch {
          // Ignore focus restrictions
        }
        options?.onClick?.();
        notification.close();
      };
      return true;
    } catch {
      return false;
    }
  }

  setWindowAttention(active: boolean, label = DEFAULT_ATTENTION_LABEL): void {
    if (typeof document === 'undefined') {
      return;
    }

    if (!active) {
      if (this.attentionTimer !== null) {
        window.clearInterval(this.attentionTimer);
        this.attentionTimer = null;
      }
      if (this.baseTitle !== null) {
        document.title = this.baseTitle;
      }
      this.attentionToggle = false;
      return;
    }

    if (this.baseTitle === null) {
      this.baseTitle = document.title;
    }

    if (this.attentionTimer !== null) {
      window.clearInterval(this.attentionTimer);
      this.attentionTimer = null;
    }

    const base = this.baseTitle;
    const prefixPrimary = `【${label}】${base}`;
    const prefixSecondary = `● ${label} · ${base}`;

    this.attentionToggle = false;
    document.title = prefixPrimary;

    this.attentionTimer = window.setInterval(() => {
      this.attentionToggle = !this.attentionToggle;
      document.title = this.attentionToggle ? prefixSecondary : prefixPrimary;
    }, TITLE_BLINK_INTERVAL_MS);
  }

  getCapabilitiesNote(): string {
    return '网页模式下支持基础计时、通知与全屏训练';
  }

  async getPlatformInfo(): Promise<PlatformInfo> {
    return {
      os: detectBrowserOs(),
      appVersion: 'web',
      isTauri: false,
    };
  }

  async getAutoStart(): Promise<boolean> {
    return false;
  }

  async setAutoStart(_enabled: boolean): Promise<boolean> {
    return false;
  }

  async getSystemIdleSeconds(): Promise<number> {
    return 0;
  }

  async getDndStatus(): Promise<DndStatus> {
    return {
      isBusy: false,
      state: 'unsupported',
      reason: '',
    };
  }

  async syncTrayState(_payload: TrayStatePayload): Promise<void> {
    // No-op in Web SPA mode
  }

  onTrayAction(_handler: (action: TrayAction) => void): () => void {
    return () => {};
  }

  async setCloseToTray(_enabled: boolean): Promise<void> {
    // No-op in Web SPA mode
  }

  async presentReminderWindow(_bringToFront = false): Promise<void> {
    // No-op in Web SPA mode
  }

  async showStandaloneReminder(_payload: ReminderWindowPayload): Promise<boolean> {
    return false;
  }

  async hideStandaloneReminder(): Promise<void> {
    // No-op in Web SPA mode
  }

  async getPendingReminderPayload(): Promise<ReminderWindowPayload | null> {
    return null;
  }

  onReminderPayload(_handler: (payload: ReminderWindowPayload) => void): () => void {
    return () => {};
  }

  async emitReminderAction(_action: ReminderWindowAction): Promise<void> {
    // No-op in Web SPA mode
  }

  onReminderAction(_handler: (action: ReminderWindowAction) => void): () => void {
    return () => {};
  }

  async showMainForTraining(_hideReminder = true): Promise<void> {
    // No-op in Web SPA mode
  }

  async setFullscreen(fullscreen: boolean): Promise<boolean> {
    if (typeof document === 'undefined') {
      return false;
    }
    try {
      if (fullscreen) {
        if (
          !document.fullscreenElement &&
          typeof document.documentElement.requestFullscreen === 'function'
        ) {
          await document.documentElement.requestFullscreen();
        }
        return Boolean(document.fullscreenElement);
      }
      if (
        document.fullscreenElement &&
        typeof document.exitFullscreen === 'function'
      ) {
        await document.exitFullscreen();
      }
      return Boolean(document.fullscreenElement);
    } catch {
      return Boolean(document.fullscreenElement);
    }
  }
}

export const webPlatformAdapter: PlatformAdapter = new WebPlatformAdapter();
