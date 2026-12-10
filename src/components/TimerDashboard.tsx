import { BellRing, Pause, Play, RotateCcw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { getExerciseMeta, getPlanTotalDurationSec } from '../store/storage';
import type { IntervalUnit, TrainingLaunchOrigin, VisionPlan } from '../types/vision';

export type TimerStatus = 'idle' | 'running' | 'paused';

export interface TimerDashboardProps {
  plans: VisionPlan[];
  activePlan: VisionPlan;
  timerStatus: TimerStatus;
  remainingMs: number;
  totalDurationSec: number;
  isSnoozed: boolean;
  todaySessions: number;
  dndDeferReason?: string | null;
  manualDnd?: boolean;
  isIdleAway?: boolean;
  idleThresholdMinutes?: number;
  onSelectActivePlan: (planId: string) => void;
  onStart: () => void;
  onPause: () => void;
  onReset: () => void;
  onStartPlanNow: (launchOrigin?: TrainingLaunchOrigin) => void;
  onTestReminder: () => void;
  onEditActivePlan: () => void;
}

const RING_RADIUS = 104;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export function formatCountdown(remainingMs: number): {
  text: string;
  isLong: boolean;
} {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return {
      text: `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`,
      isLong: true,
    };
  }
  return {
    text: `${pad(minutes)}:${pad(seconds)}`,
    isLong: false,
  };
}

export function formatIntervalText(value: number, unit: IntervalUnit): string {
  const display = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));
  return unit === 'hours' ? `${display} 小时` : `${display} 分钟`;
}

export function formatIntervalCompact(value: number, unit: IntervalUnit): string {
  const display = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(1)));
  return unit === 'hours' ? `${display}时` : `${display}分`;
}

export function TimerDashboard({
  plans,
  activePlan,
  timerStatus,
  remainingMs,
  totalDurationSec,
  isSnoozed,
  todaySessions,
  dndDeferReason = null,
  manualDnd = false,
  isIdleAway = false,
  idleThresholdMinutes = 5,
  onSelectActivePlan,
  onStart,
  onPause,
  onReset,
  onStartPlanNow,
  onTestReminder,
  onEditActivePlan,
}: TimerDashboardProps) {
  const totalMs = Math.max(1000, totalDurationSec * 1000);
  const progressRatio = Math.min(1, Math.max(0, remainingMs / totalMs));
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progressRatio);

  const { text: clockText, isLong } = formatCountdown(remainingMs);
  const planTotalSec = getPlanTotalDurationSec(activePlan);

  const statusLabel = isIdleAway
    ? '离席暂挂'
    : timerStatus === 'running'
      ? dndDeferReason
        ? '勿扰延后中'
        : isSnoozed
          ? '推迟缓冲'
          : '护眼计时中'
      : timerStatus === 'paused'
        ? '已暂停'
        : '准备就绪';

  const statusPillVariant =
    isIdleAway || timerStatus === 'paused' || Boolean(dndDeferReason)
      ? ' is-paused'
      : timerStatus === 'running'
        ? ' is-running'
        : '';

  const ringIsAmber =
    timerStatus === 'paused' || isIdleAway || Boolean(dndDeferReason);

  const subHintText = isIdleAway
    ? '离席中 · 返回后自动重置'
    : dndDeferReason
      ? `勿扰（${dndDeferReason}）`
      : isSnoozed
        ? '推迟 5 分钟'
        : `${activePlan.name} · 每 ${formatIntervalText(
            activePlan.intervalValue,
            activePlan.intervalUnit,
          )}`;

  const statusStripText = isIdleAway
    ? `检测到键鼠空闲超过 ${idleThresholdMinutes} 分钟，恢复活动后将自动重置满周期计时`
    : dndDeferReason
      ? `勿扰延后中（${dndDeferReason}）· 已自动推迟 5 分钟，不弹窗不播音`
      : manualDnd
        ? `手动勿扰已开启 · 到点将自动延后 5 分钟（今日已护眼 ${todaySessions} 次）`
        : todaySessions > 0
          ? `今日已护眼 ${todaySessions} 次 · 到点按启用方案提醒`
          : '今日尚未休息 · 到点按启用方案提醒';

  const stepFlowSummary =
    activePlan.steps.length > 0
      ? `${activePlan.steps
          .map((step) => `${getExerciseMeta(step.exerciseId).name} ${step.durationSec}s`)
          .join(' → ')} · 共 ${planTotalSec} 秒`
      : '当前方案暂无步骤，点击右侧编辑添加';

  return (
    <section className="timer-focus-shell vh-view-enter" aria-label="护眼计时">
      <div
        className="timer-plan-switcher"
        role="group"
        aria-label="切换启用方案"
      >
        {plans.map((plan) => {
          const isActive = plan.id === activePlan.id;
          return (
            <button
              key={plan.id}
              type="button"
              className={`timer-plan-pill${isActive ? ' is-active' : ''}`}
              aria-pressed={isActive}
              onClick={() => onSelectActivePlan(plan.id)}
            >
              {isActive && (
                <span className="timer-plan-pill-dot" aria-hidden="true" />
              )}
              <span>{plan.name}</span>
              <span className="timer-plan-pill-meta tabular-nums">
                {formatIntervalCompact(plan.intervalValue, plan.intervalUnit)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="timer-ring-wrap">
        <svg
          className="timer-ring-svg"
          viewBox="0 0 236 236"
          aria-hidden="true"
        >
          <circle
            className="timer-ring-track"
            cx="118"
            cy="118"
            r={RING_RADIUS}
          />
          <circle
            className={`timer-ring-progress${ringIsAmber ? ' is-paused' : ''}`}
            cx="118"
            cy="118"
            r={RING_RADIUS}
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>
        <div className="timer-ring-center">
          <span className={`timer-status-pill${statusPillVariant}`}>
            {statusLabel}
          </span>
          <div
            className={`timer-clock tabular-nums${isLong ? ' is-long' : ''}`}
            aria-live="off"
          >
            {clockText}
          </div>
          <span className="timer-sub-hint" title={subHintText}>
            {subHintText}
          </span>
        </div>
      </div>

      <div className="timer-steps-preview">
        <span className="timer-steps-flow tabular-nums" title={stepFlowSummary}>
          {stepFlowSummary}
        </span>
        <button
          type="button"
          className="timer-edit-link"
          onClick={onEditActivePlan}
        >
          <SlidersHorizontal size={12} />
          编辑方案
        </button>
      </div>

      <div className="timer-actions-row">
        {timerStatus === 'running' ? (
          <button
            type="button"
            className="btn btn-primary timer-primary-cta"
            onClick={onPause}
          >
            <Pause size={17} />
            暂停
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary timer-primary-cta"
            onClick={onStart}
          >
            <Play size={17} />
            {timerStatus === 'paused' ? '继续计时' : '开始计时'}
          </button>
        )}

        <button
          type="button"
          className="btn btn-secondary"
          disabled={activePlan.steps.length === 0}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            onStartPlanNow({
              buttonRect: { x: r.left, y: r.top, width: r.width, height: r.height },
              buttonLabel: '立即开始方案',
              source: 'button',
            });
          }}
        >
          <Sparkles size={15} />
          立即开始方案
        </button>

        <button type="button" className="btn btn-ghost" onClick={onReset}>
          <RotateCcw size={15} />
          重置
        </button>

        <button
          type="button"
          className="btn btn-ghost"
          onClick={onTestReminder}
        >
          <BellRing size={15} />
          试看提醒
        </button>
      </div>

      <p className="timer-status-strip tabular-nums">{statusStripText}</p>
    </section>
  );
}
