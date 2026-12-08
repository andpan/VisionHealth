import { useEffect, useState } from 'react';
import { Bell, Clock, Play, SkipForward, X } from 'lucide-react';
import { getExerciseMeta, getPlanTotalDurationSec } from '../store/storage';
import type { VisionPlan } from '../types/vision';
import { formatIntervalText } from './TimerDashboard';

export interface ReminderModalProps {
  isOpen: boolean;
  plans: VisionPlan[];
  activePlan: VisionPlan;
  onStartPlan: (plan: VisionPlan) => void;
  onSnooze: () => void;
  onSkip: () => void;
}

export function ReminderModal({
  isOpen,
  plans,
  activePlan,
  onStartPlan,
  onSnooze,
  onSkip,
}: ReminderModalProps) {
  const [chosenPlanId, setChosenPlanId] = useState<string>(activePlan.id);

  useEffect(() => {
    if (isOpen) {
      setChosenPlanId(activePlan.id);
    }
  }, [isOpen, activePlan.id]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onSnooze();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onSnooze]);

  if (!isOpen) {
    return null;
  }

  const selectedPlan =
    plans.find((plan) => plan.id === chosenPlanId) ?? activePlan;
  const totalSec = getPlanTotalDurationSec(selectedPlan);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reminder-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onSnooze();
        }
      }}
    >
      <div className="modal-dialog reminder-dialog">
        <div className="modal-header">
          <div className="reminder-lead">
            <div className="reminder-lead-icon" aria-hidden="true">
              <Bell size={19} />
            </div>
            <div>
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
            onClick={onSnooze}
            aria-label="关闭并推迟 5 分钟"
            title="推迟 5 分钟 (ESC)"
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
            type="button"
            className="btn btn-primary"
            disabled={selectedPlan.steps.length === 0}
            onClick={() => onStartPlan(selectedPlan)}
          >
            <Play size={15} />
            开始「{selectedPlan.name}」({totalSec}秒)
          </button>
        </div>
      </div>
    </div>
  );
}
