export type NotificationPermissionState =
  | 'granted'
  | 'denied'
  | 'default'
  | 'unsupported';

export interface PlatformNotificationOptions {
  tag?: string;
  silent?: boolean;
  onClick?: () => void;
}

/**
 * Decoupled platform capability boundary shared by Phase 1 Web SPA
 * and Phase 2 Tauri 2 desktop shell (Windows & macOS).
 */
export interface PlatformAdapter {
  readonly kind: 'web' | 'tauri';
  readonly supportsAutoStart: boolean;
  readonly supportsIdleDetection: boolean;
  requestNotificationPermission(): Promise<NotificationPermissionState>;
  getNotificationPermission(): NotificationPermissionState;
  sendNotification(
    title: string,
    body: string,
    options?: PlatformNotificationOptions,
  ): Promise<boolean>;
  setWindowAttention(active: boolean, label?: string): void;
  getCapabilitiesNote(): string;
}
