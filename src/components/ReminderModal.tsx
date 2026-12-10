import { useEffect, useRef, useState } from 'react';
import { Bell, Clock, Play, SkipForward, X } from 'lucide-react';
import { getExerciseMeta, getPlanTotalDurationSec } from '../store/storage';
import type { TrainingLaunchOrigin, VisionPlan } from '../types/vision';
import { formatIntervalText } from './TimerDashboard';

export interface ReminderModalProps {
  isOpen: boolean;
  plans: VisionPlan[];
  activePlan: VisionPlan;
  standalone?: boolean;
  revision?: number;
  isPreview?: boolean;
  onStartPlan: (plan: VisionPlan, launchOrigin?: TrainingLaunchOrigin) => void;
  onSnooze: () => void;
  onSkip: () => void;
  onDismiss?: () => void;
}

export function ReminderModal({
  isOpen,
  plans,
  activePlan,
  standalone = false,
  revision = 0,
  isPreview = false,
  onStartPlan,
  onSnooze,
  onSkip,
  onDismiss,
}: ReminderModalProps) {
  const [chosenPlanId, setChosenPlanId] = useState<string>(activePlan.id);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const startBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setChosenPlanId(activePlan.id);
    }
  }, [isOpen, activePlan.id, revision]);

  const handleCloseAction = onDismiss ?? onSkip;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        handleCloseAction();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleCloseAction]);

  if (!isOpen) {
    return null;
  }

  const selectedPlan =
    plans.find((plan) => plan.id === chosenPlanId) ?? activePlan;
  const totalSec = getPlanTotalDurationSec(selectedPlan);

  const handleTriggerStart = () => {
    const btnRect = startBtnRef.current?.getBoundingClientRect();
    const cardRect = dialogRef.current?.getBoundingClientRect();
    const launchOrigin: TrainingLaunchOrigin | undefined = btnRect
      ? {
          buttonRect: {
            x: btnRect.left,
            y: btnRect.top,
            width: btnRect.width,
            height: btnRect.height,
          },
          ...(cardRect
            ? {
                cardRect: {
                  x: cardRect.left,
                  y: cardRect.top,
                  width: cardRect.width,
                  height: cardRect.height,
                },
              }
            : {}),
          buttonLabel: '开始',
          source: 'reminder',
        }
      : undefined;
    onStartPlan(selectedPlan, launchOrigin);
  };

  const dialogNode = (
    <div
      ref={dialogRef}
      className={`modal-dialog reminder-dialog${
        standalone ? ' is-standalone' : ''
      }`}
      role="dialog"
      aria-modal={!standalone}
      aria-labelledby="reminder-modal-title"
    >
      <div
        className="modal-header"
        data-tauri-drag-region={standalone ? '' : undefined}
      >
        <div
          className="reminder-lead"
          data-tauri-drag-region={standalone ? '' : undefined}
        >
          <div className="reminder-lead-icon" aria-hidden="true">
            <Bell size={19} />
          </div>
          <div data-tauri-drag-region={standalone ? '' : undefined}>
            <h2 id="reminder-modal-title" className="reminder-title">
              已连续用眼{' '}
              {formatIntervalText(
                activePlan.intervalValue,
                activePlan.intervalUnit,
              )}
              ，给眼睛放松一下吧
            </h2>
            <p className="reminder-subtitle">
              按已启用方案直接进入全屏训练，也可一键切换其他方案或推迟 5 分钟。
            </p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          onClick={handleCloseAction}
          aria-label={isPreview ? '关闭试看预览' : '跳过本次提醒'}
          title={isPreview ? '关闭预览 (ESC)' : '跳过本次 (ESC)'}
        >
          <X size={18} />
        </button>
      </div>

      <div className="modal-body">
        {plans.length > 1 && (
          <div
            className="reminder-plan-chips"
            role="group"
            aria-label="快速切换方案"
          >
            {plans.map((plan) => {
              const isCurrent = plan.id === selectedPlan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  className={`reminder-plan-chip${
                    isCurrent ? ' is-active' : ''
                  }`}
                  aria-pressed={isCurrent}
                  onClick={() => setChosenPlanId(plan.id)}
                >
                  {plan.name}
                </button>
              );
            })}
          </div>
        )}

        <div className="reminder-plan-box">
          <div className="reminder-plan-box-head">
            <span className="reminder-plan-name">{selectedPlan.name}</span>
            <span className="reminder-total-pill tabular-nums">
              {selectedPlan.steps.length} 步 · 共 {totalSec} 秒
            </span>
          </div>

          {selectedPlan.steps.length === 0 ? (
            <p className="reminder-subtitle">
              该方案暂未添加训练步骤，请切换其他方案或在「训练方案」中添加步骤。
            </p>
          ) : (
            <div className="reminder-step-flow">
              {selectedPlan.steps.map((step, idx) => (
                <span
                  key={step.id}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  <span className="reminder-step-chip tabular-nums">
                    <span className="reminder-step-idx">{idx + 1}.</span>
                    <span>{getExerciseMeta(step.exerciseId).name}</span>
                    <span className="reminder-step-sec">
                      {step.durationSec}s
                    </span>
                  </span>
                  {idx < selectedPlan.steps.length - 1 && (
                    <span className="reminder-step-arrow" aria-hidden="true">
                      →
                    </span>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="modal-footer reminder-footer">
        <div className="reminder-footer-left">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onSnooze}
          >
            <Clock size={15} />
            推迟 5 分钟
          </button>
          <button type="button" className="btn btn-ghost" onClick={onSkip}>
            <SkipForward size={15} />
            跳过本次
          </button>
        </div>

        <button
          ref={startBtnRef}
          type="button"
          className="btn btn-primary"
          disabled={selectedPlan.steps.length === 0}
          onClick={handleTriggerStart}
          aria-label={`开始 ${selectedPlan.name}（${totalSec} 秒）`}
        >
          <Play size={15} />
          开始
        </button>
      </div>
    </div>
  );

  if (standalone) {
    return <div className="reminder-standalone-shell">{dialogNode}</div>;
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          handleCloseAction();
        }
      }}
    >
      {dialogNode}
    </div>
  );
}
