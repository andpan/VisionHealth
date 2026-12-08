import type {
  NotificationPermissionState,
  PlatformAdapter,
  PlatformNotificationOptions,
} from './adapter';

const DEFAULT_ATTENTION_LABEL = '护眼提醒';
const TITLE_BLINK_INTERVAL_MS = 1200;

export class WebPlatformAdapter implements PlatformAdapter {
  readonly kind = 'web' as const;
  readonly supportsAutoStart = false;
  readonly supportsIdleDetection = false;

  private baseTitle: string | null = null;
  private attentionTimer: number | null = null;
  private attentionToggle = false;

  getNotificationPermission(): NotificationPermissionState {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return window.Notification.permission;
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
    return '当前为 Phase 1 网页版：保持标签页开启即可触发桌面通知、温和提示音与标题栏提醒；开机自启、系统托盘与全局键鼠闲置重置将在 Phase 2 Tauri 桌面版提供。';
  }
}

export const webPlatformAdapter: PlatformAdapter = new WebPlatformAdapter();

export function createPlatformAdapter(): PlatformAdapter {
  return webPlatformAdapter;
}
