import { useEffect } from 'react';
import {
  BellRing,
  Monitor,
  Power,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  TimerReset,
  X,
} from 'lucide-react';
import { platformAdapter, type PlatformInfo } from '../platform';
import {
  IDLE_THRESHOLD_OPTIONS,
  MAX_TRANSITION_DURATION_SEC,
  MIN_TRANSITION_DURATION_SEC,
  clampTransitionDurationSec,
} from '../store/storage';
import type { DesktopSettings, IdleThresholdMinutes } from '../types/vision';

export interface DesktopSettingsModalProps {
  isOpen: boolean;
  transitionDurationSec: number;
  desktopSettings: DesktopSettings;
  autoStartEnabled: boolean;
  autoStartBusy: boolean;
  platformInfo: PlatformInfo | null;
  dndDeferReason: string | null;
  onClose: () => void;
  onTransitionDurationChange: (sec: number) => void;
  onUpdateDesktopSettings: (patch: Partial<DesktopSettings>) => void;
  onToggleAutoStart: (enabled: boolean) => void;
}

const TRANSITION_PRESETS: readonly { sec: number; label: string }[] = [
  { sec: 2, label: '2 秒' },
  { sec: 3, label: '3 秒' },
  { sec: 5, label: '5 秒（推荐）' },
  { sec: 8, label: '8 秒' },
] as const;

interface SwitchRowProps {
  id: string;
  icon: React.ReactNode;
  title: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  badge?: string;
  disabledNote?: string;
  onToggle: (next: boolean) => void;
}

function SettingSwitchRow({
  id,
  icon,
  title,
  description,
  checked,
  disabled = false,
  badge,
  disabledNote,
  onToggle,
}: SwitchRowProps) {
  return (
    <div className={`desktop-setting-row${disabled ? ' is-disabled' : ''}`}>
      <div className="desktop-setting-main">
        <div className="desktop-setting-title-line">
          <span className="desktop-setting-icon" aria-hidden="true">
            {icon}
          </span>
          <label htmlFor={id} className="desktop-setting-title">
            {title}
          </label>
          {badge && <span className="badge badge-amber">{badge}</span>}
          {disabled && disabledNote && (
            <span className="badge badge-muted">{disabledNote}</span>
          )}
        </div>
        <p className="desktop-setting-desc">{description}</p>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className={`vh-switch${checked ? ' is-checked' : ''}`}
        onClick={() => onToggle(!checked)}
      >
        <span className="vh-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}

function formatDesktopProductLabel(os?: string): string {
  const normalized = (os ?? '').toLowerCase();
  if (normalized === 'windows') {
    return 'VisionHealth for Windows';
  }
  if (normalized === 'macos' || normalized === 'darwin') {
    return 'VisionHealth for macOS';
  }
  if (normalized === 'linux') {
    return 'VisionHealth for Linux';
  }
  return 'VisionHealth 桌面版';
}

export function DesktopSettingsModal({
  isOpen,
  transitionDurationSec,
  desktopSettings,
  autoStartEnabled,
  autoStartBusy,
  platformInfo,
  dndDeferReason,
  onClose,
  onTransitionDurationChange,
  onUpdateDesktopSettings,
  onToggleAutoStart,
}: DesktopSettingsModalProps) {
  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const safeTransitionSec = clampTransitionDurationSec(transitionDurationSec);
  const isDesktop = platformAdapter.kind === 'tauri';
  const idleSupported = platformAdapter.supportsIdleDetection;
  const traySupported = platformAdapter.supportsTray;
  const dndSupported = platformAdapter.supportsDndDetection;
  const autoStartSupported = platformAdapter.supportsAutoStart;

  const envLabel = isDesktop
    ? formatDesktopProductLabel(platformInfo?.os)
    : 'VisionHealth 网页版';
  const versionText =
    platformInfo?.appVersion && platformInfo.appVersion !== 'web'
      ? `v${platformInfo.appVersion}`
      : '浏览器运行';

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="modal-dialog desktop-settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="desktop-settings-title"
      >
        <div className="modal-header">
          <div className="desktop-settings-lead">
            <div className="desktop-settings-lead-icon" aria-hidden="true">
              <SlidersHorizontal size={18} />
            </div>
            <div>
              <h2 id="desktop-settings-title" className="desktop-settings-heading">
                偏好设置
              </h2>
              <p className="desktop-settings-sub">
                调整训练过渡、提醒方式与免打扰行为
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="关闭偏好设置"
            title="关闭 (ESC)"
          >
            <X size={18} />
          </button>
        </div>

        <div className="modal-body desktop-settings-body">
          {/* Section 1: Visual Training Transition (Web + Desktop) */}
          <div className="desktop-settings-group">
            <div className="transition-setting-box">
              <div className="transition-setting-head">
                <div className="desktop-setting-title-line">
                  <span className="desktop-setting-icon" aria-hidden="true">
                    <Sparkles size={15} />
                  </span>
                  <span className="desktop-setting-title">场景切换过渡</span>
                </div>
                <span className="badge badge-accent tabular-nums">
                  {safeTransitionSec} 秒
                </span>
              </div>

              <p className="desktop-setting-desc">
                模块衔接时的柔和缓冲时长，减少画面跳变
              </p>

              <div
                className="transition-presets-row"
                role="group"
                aria-label="场景切换过渡时长预设"
              >
                {TRANSITION_PRESETS.map((preset) => {
                  const isActive = safeTransitionSec === preset.sec;
                  return (
                    <button
                      key={preset.sec}
                      type="button"
                      className={`ps-preset-btn tabular-nums${
                        isActive ? ' is-active' : ''
                      }`}
                      aria-pressed={isActive}
                      onClick={() => onTransitionDurationChange(preset.sec)}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="transition-slider-row">
                <span className="transition-slider-bound tabular-nums">
                  {MIN_TRANSITION_DURATION_SEC}s
                </span>
                <input
                  type="range"
                  className="transition-range-input"
                  min={MIN_TRANSITION_DURATION_SEC}
                  max={MAX_TRANSITION_DURATION_SEC}
                  step={1}
                  value={safeTransitionSec}
                  onChange={(e) =>
                    onTransitionDurationChange(
                      clampTransitionDurationSec(Number(e.target.value)),
                    )
                  }
                  aria-label="场景切换过渡时长滑块"
                />
                <span className="transition-slider-bound tabular-nums">
                  {MAX_TRANSITION_DURATION_SEC}s
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: Desktop Resident & Reminder */}
          <div className="desktop-settings-group">
            <SettingSwitchRow
              id="setting-autostart"
              icon={<Power size={15} />}
              title="开机自启"
              description="系统登录后自动在后台运行"
              checked={autoStartSupported && autoStartEnabled}
              disabled={!autoStartSupported || autoStartBusy}
              disabledNote={autoStartSupported ? undefined : '仅桌面端支持'}
              onToggle={onToggleAutoStart}
            />

            <SettingSwitchRow
              id="setting-close-to-tray"
              icon={<Monitor size={15} />}
              title="关闭时最小化到托盘"
              description="关闭主窗口后保持后台计时"
              checked={traySupported && desktopSettings.closeToTray}
              disabled={!traySupported}
              disabledNote="仅桌面端支持"
              onToggle={(next) => onUpdateDesktopSettings({ closeToTray: next })}
            />

            <SettingSwitchRow
              id="setting-gentle-popup"
              icon={<BellRing size={15} />}
              title="悬浮提醒卡"
              description="到点弹出轻量悬浮窗，关闭后仅通过系统通知提醒"
              checked={isDesktop && desktopSettings.gentlePopupOnReminder}
              disabled={!isDesktop}
              disabledNote="仅桌面端支持"
              onToggle={(next) =>
                onUpdateDesktopSettings({ gentlePopupOnReminder: next })
              }
            />
          </div>

          {/* Section 3: Idle Auto-Reset */}
          <div className="desktop-settings-group">
            <SettingSwitchRow
              id="setting-idle-reset"
              icon={<TimerReset size={15} />}
              title="离席自动重置"
              description="无键鼠操作达阈值后暂挂，返回时重新计时"
              checked={idleSupported && desktopSettings.idleResetEnabled}
              disabled={!idleSupported}
              disabledNote="仅桌面端支持"
              onToggle={(next) =>
                onUpdateDesktopSettings({ idleResetEnabled: next })
              }
            />

            <div
              className={`desktop-threshold-row${
                !idleSupported || !desktopSettings.idleResetEnabled
                  ? ' is-disabled'
                  : ''
              }`}
            >
              <span className="desktop-threshold-label">判定阈值</span>
              <div
                className="desktop-threshold-pills"
                role="group"
                aria-label="离席空闲判定阈值"
              >
                {IDLE_THRESHOLD_OPTIONS.map((minutes: IdleThresholdMinutes) => {
                  const isActive =
                    desktopSettings.idleThresholdMinutes === minutes;
                  return (
                    <button
                      key={minutes}
                      type="button"
                      className={`ps-preset-btn tabular-nums${
                        isActive ? ' is-active' : ''
                      }`}
                      disabled={
                        !idleSupported || !desktopSettings.idleResetEnabled
                      }
                      aria-pressed={isActive}
                      onClick={() =>
                        onUpdateDesktopSettings({
                          idleThresholdMinutes: minutes,
                        })
                      }
                    >
                      {minutes} 分钟
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Section 4: Smart DND */}
          <div className="desktop-settings-group">
            <SettingSwitchRow
              id="setting-dnd-auto"
              icon={<ShieldAlert size={15} />}
              title="全屏 / 演示自动勿扰"
              description="全屏观影、演示或会议期间自动延后 5 分钟"
              checked={dndSupported && desktopSettings.dndAutoDeferEnabled}
              disabled={!dndSupported}
              disabledNote="仅桌面端支持"
              onToggle={(next) =>
                onUpdateDesktopSettings({ dndAutoDeferEnabled: next })
              }
            />

            <SettingSwitchRow
              id="setting-dnd-manual"
              icon={<ShieldAlert size={15} />}
              title="手动勿扰"
              description="开启后静音延后定时提醒"
              checked={desktopSettings.manualDnd}
              badge={desktopSettings.manualDnd ? '勿扰开启中' : undefined}
              onToggle={(next) => onUpdateDesktopSettings({ manualDnd: next })}
            />
          </div>

          <div className="desktop-env-card">
            <div className="desktop-env-head">
              <span
                className={`badge ${isDesktop ? 'badge-accent' : 'badge-muted'}`}
              >
                {envLabel}
              </span>
              <span className="desktop-env-version tabular-nums">
                {versionText}
              </span>
            </div>
            {dndDeferReason && (
              <p className="desktop-env-dnd-note">
                当前勿扰状态：勿扰延后中（{dndDeferReason}）
              </p>
            )}
            <p className="desktop-env-note">
              {platformAdapter.getCapabilitiesNote()}
            </p>
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            完成
          </button>
        </div>
      </div>
    </div>
  );
}
