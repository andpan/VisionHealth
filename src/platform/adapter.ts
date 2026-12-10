import type {
  ReminderWindowAction,
  ReminderWindowPayload,
} from '../types/vision';

export type { ReminderWindowAction, ReminderWindowPayload };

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

export interface DndStatus {
  isBusy: boolean;
  state: string;
  reason: string;
}

export interface TrayStatePayload {
  statusText: string;
  tooltip: string;
  isPaused: boolean;
  isRunning: boolean;
  canStartNow?: boolean;
  canSnooze?: boolean;
}

export type TrayAction = 'start_now' | 'snooze' | 'toggle_pause' | 'show';

export interface PlatformInfo {
  os: string;
  appVersion: string;
  isTauri: boolean;
}

/**
 * Decoupled platform capability boundary shared by Phase 1 Web SPA
 * and Phase 2 Tauri 2 desktop shell (Windows & macOS).
 */
export interface PlatformAdapter {
  readonly kind: 'web' | 'tauri';
  readonly supportsAutoStart: boolean;
  readonly supportsIdleDetection: boolean;
  readonly supportsTray: boolean;
  readonly supportsDndDetection: boolean;
  readonly supportsStandaloneReminder: boolean;

  requestNotificationPermission(): Promise<NotificationPermissionState>;
  getNotificationPermission(): NotificationPermissionState;
  syncNotificationPermission(): Promise<NotificationPermissionState>;
  sendNotification(
    title: string,
    body: string,
    options?: PlatformNotificationOptions,
  ): Promise<boolean>;
  setWindowAttention(active: boolean, label?: string): void;
  getCapabilitiesNote(): string;
  getPlatformInfo(): Promise<PlatformInfo>;

  getAutoStart(): Promise<boolean>;
  setAutoStart(enabled: boolean): Promise<boolean>;
  getSystemIdleSeconds(): Promise<number>;
  getDndStatus(): Promise<DndStatus>;
  syncTrayState(payload: TrayStatePayload): Promise<void>;
  onTrayAction(handler: (action: TrayAction) => void): () => void;
  setCloseToTray(enabled: boolean): Promise<void>;
  presentReminderWindow(bringToFront?: boolean): Promise<void>;
  showStandaloneReminder(payload: ReminderWindowPayload): Promise<boolean>;
  hideStandaloneReminder(): Promise<void>;
  getPendingReminderPayload(): Promise<ReminderWindowPayload | null>;
  onReminderPayload(handler: (payload: ReminderWindowPayload) => void): () => void;
  emitReminderAction(action: ReminderWindowAction): Promise<void>;
  onReminderAction(handler: (action: ReminderWindowAction) => void): () => void;
  showMainForTraining(hideReminder?: boolean): Promise<void>;
  setFullscreen(fullscreen: boolean): Promise<boolean>;
}
