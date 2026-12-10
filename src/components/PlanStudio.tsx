import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  GripVertical,
  Minus,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  EXERCISE_CATALOG,
  clampExerciseDuration,
  clampInterval,
  createPlanStep,
  getExerciseMeta,
  getPlanTotalDurationSec,
} from '../store/storage';
import type {
  ExerciseId,
  IntervalUnit,
  TrainingLaunchOrigin,
  VisionPlan,
} from '../types/vision';
import { formatIntervalText } from './TimerDashboard';

export interface PlanStudioProps {
  plans: VisionPlan[];
  activePlanId: string;
  selectedPlanId: string;
  onSelectEditPlan: (planId: string) => void;
  onSetActivePlan: (planId: string) => void;
  onCreatePlan: () => void;
  onDuplicatePlan: (plan: VisionPlan) => void;
  onDeletePlan: (planId: string) => void;
  onUpdatePlan: (plan: VisionPlan) => void;
  onResetPresets?: () => void;
  onStartPlan: (plan: VisionPlan, launchOrigin?: TrainingLaunchOrigin) => void;
  onStartSingleExercise: (
    exerciseId: ExerciseId,
    launchOrigin?: TrainingLaunchOrigin,
  ) => void;
}

const QUICK_PRESETS_MIN = [20, 45, 60] as const;
const DURATION_STEP_SEC = 5;

const SHORT_SYMPTOM_TAG: Record<ExerciseId, string> = {
  blink: '缓解干涩',
  pursuit: '舒展眼外肌',
  saccade: '打破凝视',
  'dual-focus': '放松睫状肌',
  stereogram: '平行眼进阶',
  'closed-rest': '闭眼暗休',
};

export function PlanStudio({
  plans,
  activePlanId,
  selectedPlanId,
  onSelectEditPlan,
  onSetActivePlan,
  onCreatePlan,
  onDuplicatePlan,
  onDeletePlan,
  onUpdatePlan,
  onResetPresets,
  onStartPlan,
  onStartSingleExercise,
}: PlanStudioProps) {
  const selectedPlan =
    plans.find((plan) => plan.id === selectedPlanId) ?? plans[0];

  const [draftInterval, setDraftInterval] = useState<string>(
    String(selectedPlan.intervalValue),
  );
  const [confirmResetPresets, setConfirmResetPresets] = useState<boolean>(false);

  // Pointer-event drag-to-reorder state (works natively & smoothly on Windows WebView2 + Web)
  const [draggingStepId, setDraggingStepId] = useState<string | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    stepId: string;
    position: 'before' | 'after';
  } | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState<number>(0);

  const stepsListRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const selectedPlanRef = useRef<VisionPlan>(selectedPlan);
  selectedPlanRef.current = selectedPlan;
  const onUpdatePlanRef = useRef(onUpdatePlan);
  onUpdatePlanRef.current = onUpdatePlan;

  const dragSessionRef = useRef<{
    stepId: string;
    startY: number;
    hasMoved: boolean;
    dropTarget: { stepId: string; position: 'before' | 'after' } | null;
  } | null>(null);

  useEffect(() => {
    setDraftInterval(String(selectedPlan.intervalValue));
  }, [selectedPlan.id, selectedPlan.intervalValue, selectedPlan.intervalUnit]);

  const isSelectedActive = selectedPlan.id === activePlanId;
  const totalSec = getPlanTotalDurationSec(selectedPlan);

  const commitInterval = (raw: string, unit: IntervalUnit) => {
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || raw.trim() === '') {
      setDraftInterval(String(selectedPlan.intervalValue));
      return;
    }
    const clamped = clampInterval(parsed, unit);
    setDraftInterval(String(clamped));
    onUpdatePlan({
      ...selectedPlan,
      intervalValue: clamped,
      intervalUnit: unit,
    });
  };

  const handleUnitChange = (nextUnit: IntervalUnit) => {
    if (nextUnit === selectedPlan.intervalUnit) {
      return;
    }
    const converted =
      nextUnit === 'hours'
        ? clampInterval(selectedPlan.intervalValue / 60, 'hours')
        : clampInterval(selectedPlan.intervalValue * 60, 'minutes');
    onUpdatePlan({
      ...selectedPlan,
      intervalValue: converted,
      intervalUnit: nextUnit,
    });
  };

  const handleAppendModule = (exerciseId: ExerciseId) => {
    const nextStep = createPlanStep(exerciseId);
    onUpdatePlan({
      ...selectedPlan,
      steps: [...selectedPlan.steps, nextStep],
    });
  };

  const handleStepDurationChange = (stepId: string, delta: number) => {
    onUpdatePlan({
      ...selectedPlan,
      steps: selectedPlan.steps.map((step) =>
        step.id === stepId
          ? {
              ...step,
              durationSec: clampExerciseDuration(
                step.exerciseId,
                step.durationSec + delta,
              ),
            }
          : step,
      ),
    });
  };

  const handleMoveStepByKeyboard = useCallback((index: number, direction: -1 | 1) => {
    const plan = selectedPlanRef.current;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= plan.steps.length) {
      return;
    }
    const nextSteps = [...plan.steps];
    const [moved] = nextSteps.splice(index, 1);
    nextSteps.splice(targetIndex, 0, moved);
    onUpdatePlanRef.current({ ...plan, steps: nextSteps });
  }, []);

  const handleRemoveStep = (stepId: string) => {
    onUpdatePlan({
      ...selectedPlan,
      steps: selectedPlan.steps.filter((step) => step.id !== stepId),
    });
  };

  const finishPointerDrag = useCallback(() => {
    const session = dragSessionRef.current;
    dragSessionRef.current = null;
    setDraggingStepId(null);
    setDropIndicator(null);
    setDragOffsetY(0);
    document.body.style.userSelect = '';
    document.body.style.cursor = '';

    if (!session || !session.hasMoved || !session.dropTarget) {
      return;
    }

    const plan = selectedPlanRef.current;
    const fromIdx = plan.steps.findIndex((s) => s.id === session.stepId);
    const targetIdx = plan.steps.findIndex((s) => s.id === session.dropTarget!.stepId);
    if (fromIdx === -1 || targetIdx === -1) {
      return;
    }

    let insertIdx = session.dropTarget.position === 'before' ? targetIdx : targetIdx + 1;
    if (fromIdx < insertIdx) {
      insertIdx -= 1;
    }
    if (insertIdx === fromIdx) {
      return;
    }

    const nextSteps = [...plan.steps];
    const [moved] = nextSteps.splice(fromIdx, 1);
    nextSteps.splice(insertIdx, 0, moved);
    onUpdatePlanRef.current({ ...plan, steps: nextSteps });
  }, []);

  useEffect(() => {
    if (!draggingStepId) {
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session) {
        return;
      }

      const dy = e.clientY - session.startY;
      if (!session.hasMoved && Math.abs(dy) < 4) {
        return;
      }
      session.hasMoved = true;
      setDragOffsetY(dy);

      // Gentle auto-scroll near list edges
      const listEl = stepsListRef.current;
      if (listEl) {
        const listRect = listEl.getBoundingClientRect();
        const edgeZone = 34;
        if (e.clientY < listRect.top + edgeZone) {
          listEl.scrollTop -= 8;
        } else if (e.clientY > listRect.bottom - edgeZone) {
          listEl.scrollTop += 8;
        }
      }

      const steps = selectedPlanRef.current.steps;
      let nextTarget: { stepId: string; position: 'before' | 'after' } | null = null;

      for (const step of steps) {
        if (step.id === session.stepId) {
          continue;
        }
        const el = rowRefs.current.get(step.id);
        if (!el) {
          continue;
        }
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height * 0.5;
        if (e.clientY < midY) {
          nextTarget = { stepId: step.id, position: 'before' };
          break;
        }
        nextTarget = { stepId: step.id, position: 'after' };
      }

      session.dropTarget = nextTarget;
      setDropIndicator((prev) => {
        if (
          prev?.stepId === nextTarget?.stepId &&
          prev?.position === nextTarget?.position
        ) {
          return prev;
        }
        return nextTarget;
      });
    };

    const handlePointerUp = () => finishPointerDrag();
    const handlePointerCancel = () => {
      dragSessionRef.current = null;
      setDraggingStepId(null);
      setDropIndicator(null);
      setDragOffsetY(0);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [draggingStepId, finishPointerDrag]);

  const handleStepPointerDown = (
    e: React.PointerEvent<HTMLElement>,
    stepId: string,
  ) => {
    if (e.button !== 0 || selectedPlan.steps.length <= 1) {
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, select')) {
      return;
    }
    e.preventDefault();
    dragSessionRef.current = {
      stepId,
      startY: e.clientY,
      hasMoved: false,
      dropTarget: null,
    };
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'grabbing';
    setDraggingStepId(stepId);
    setDragOffsetY(0);
    setDropIndicator(null);
  };

  return (
    <section
      className="plan-studio vh-view-enter"
      aria-label="训练方案编排工作台"
    >
      {/* Left Column: My Plans */}
      <aside className="card ps-list-panel" aria-label="我的方案列表">
        <div className="ps-panel-head">
          <h2 className="ps-panel-title">我的方案</h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onCreatePlan}
          >
            <Plus size={13} />
            新建
          </button>
        </div>

        <div className="ps-plan-list">
          {plans.map((plan) => {
            const isSelected = plan.id === selectedPlan.id;
            const isEnabled = plan.id === activePlanId;
            const planSec = getPlanTotalDurationSec(plan);
            return (
              <button
                key={plan.id}
                type="button"
                className={`ps-plan-item${isSelected ? ' is-selected' : ''}`}
                aria-current={isSelected ? 'true' : undefined}
                onClick={() => onSelectEditPlan(plan.id)}
              >
                <span className="ps-plan-item-head">
                  <span className="ps-plan-item-name">{plan.name}</span>
                  {isEnabled && (
                    <span className="ps-active-badge">
                      <Check size={10} />
                      已启用
                    </span>
                  )}
                </span>
                <span className="ps-plan-item-meta tabular-nums">
                  <span>
                    每 {formatIntervalText(plan.intervalValue, plan.intervalUnit)}
                  </span>
                  <span>
                    {plan.steps.length} 步 · {planSec}s
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        {onResetPresets && (
          <div className="ps-list-footer">
            {confirmResetPresets ? (
              <div className="ps-reset-confirm">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setConfirmResetPresets(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    onResetPresets();
                    setConfirmResetPresets(false);
                  }}
                >
                  确认恢复
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="ps-reset-link"
                onClick={() => setConfirmResetPresets(true)}
                title="将内置 3 套预设恢复为最新科学推荐配置（保留自定义方案）"
              >
                <RotateCcw size={12} />
                恢复默认预设
              </button>
            )}
          </div>
        )}
      </aside>

      {/* Right Column: Plan Orchestrator */}
      <div className="ps-editor-panel">
        {/* Top Bar: Plan Name, Interval & Actions */}
        <div className="card ps-editor-head">
          <div className="ps-editor-title-row">
            <input
              type="text"
              className="ps-name-input"
              value={selectedPlan.name}
              maxLength={28}
              onChange={(e) =>
                onUpdatePlan({ ...selectedPlan, name: e.target.value })
              }
              onBlur={() => {
                if (selectedPlan.name.trim().length === 0) {
                  onUpdatePlan({ ...selectedPlan, name: '自定义护眼方案' });
                }
              }}
              aria-label="方案名称"
              placeholder="输入方案名称"
            />

            <div className="ps-editor-actions">
              {isSelectedActive ? (
                <span className="ps-enabled-pill">
                  <Check size={13} />
                  当前已启用
                </span>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => onSetActivePlan(selectedPlan.id)}
                >
                  设为启用
                </button>
              )}

              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={selectedPlan.steps.length === 0}
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  onStartPlan(selectedPlan, {
                    buttonRect: {
                      x: r.left,
                      y: r.top,
                      width: r.width,
                      height: r.height,
                    },
                    buttonLabel: '直接开始',
                    source: 'button',
                  });
                }}
              >
                <Play size={13} />
                直接开始
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => onDuplicatePlan(selectedPlan)}
                title="复制此方案"
              >
                <Copy size={13} />
                复制
              </button>

              <button
                type="button"
                className="ps-icon-btn is-danger"
                disabled={plans.length <= 1}
                onClick={() => onDeletePlan(selectedPlan.id)}
                title={plans.length <= 1 ? '至少保留一个方案' : '删除此方案'}
                aria-label="删除此方案"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>

          <div className="ps-interval-row">
            <div className="ps-interval-controls" role="group" aria-label="方案提醒间隔">
              <span className="ps-interval-label">提醒间隔</span>
              <div className="ps-presets">
                {QUICK_PRESETS_MIN.map((mins) => {
                  const isActive =
                    selectedPlan.intervalUnit === 'minutes' &&
                    selectedPlan.intervalValue === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      className={`ps-preset-btn${isActive ? ' is-active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() =>
                        onUpdatePlan({
                          ...selectedPlan,
                          intervalValue: mins,
                          intervalUnit: 'minutes',
                        })
                      }
                    >
                      {mins}分
                    </button>
                  );
                })}
              </div>

              <input
                type="number"
                className="input ps-custom-input tabular-nums"
                min={selectedPlan.intervalUnit === 'hours' ? 0.5 : 1}
                max={selectedPlan.intervalUnit === 'hours' ? 8 : 480}
                step={selectedPlan.intervalUnit === 'hours' ? 0.5 : 1}
                value={draftInterval}
                onChange={(e) => setDraftInterval(e.target.value)}
                onBlur={() =>
                  commitInterval(draftInterval, selectedPlan.intervalUnit)
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitInterval(draftInterval, selectedPlan.intervalUnit);
                  }
                }}
                aria-label="自定义间隔时长"
              />
              <select
                className="select ps-unit-select"
                value={selectedPlan.intervalUnit}
                onChange={(e) =>
                  handleUnitChange(e.target.value as IntervalUnit)
                }
                aria-label="间隔单位"
              >
                <option value="minutes">分钟</option>
                <option value="hours">小时</option>
              </select>
            </div>
          </div>
        </div>

        {/* Middle: Ordered Steps List */}
        <div className="card ps-steps-panel">
          <div className="ps-panel-head">
            <span className="ps-panel-title tabular-nums">
              编排步骤 · {selectedPlan.steps.length} 步 · 共 {totalSec} 秒
            </span>
            <span className="ps-panel-sub">拖拽步骤调整顺序，右侧调节单步时长</span>
          </div>

          <div ref={stepsListRef} className="ps-steps-list">
            {selectedPlan.steps.length === 0 ? (
              <div className="ps-empty-steps">点击下方模块添加训练步骤</div>
            ) : (
              selectedPlan.steps.map((step, index) => {
                const meta = getExerciseMeta(step.exerciseId);
                const canDecrease = step.durationSec > meta.minDurationSec;
                const canIncrease = step.durationSec < meta.maxDurationSec;
                const isDragging = draggingStepId === step.id;
                const isDropBefore =
                  dropIndicator?.stepId === step.id &&
                  dropIndicator.position === 'before';
                const isDropAfter =
                  dropIndicator?.stepId === step.id &&
                  dropIndicator.position === 'after';

                return (
                  <div
                    key={step.id}
                    ref={(el) => {
                      if (el) {
                        rowRefs.current.set(step.id, el);
                      } else {
                        rowRefs.current.delete(step.id);
                      }
                    }}
                    className={`ps-step-row${isDragging ? ' is-dragging' : ''}${
                      isDropBefore ? ' is-drop-before' : ''
                    }${isDropAfter ? ' is-drop-after' : ''}`}
                    style={
                      isDragging && dragOffsetY !== 0
                        ? { transform: `translate3d(0, ${dragOffsetY.toFixed(1)}px, 0)` }
                        : undefined
                    }
                    onPointerDown={(e) => handleStepPointerDown(e, step.id)}
                  >
                    <div className="ps-step-left">
                      <span
                        className="ps-drag-handle"
                        role="button"
                        tabIndex={0}
                        title="按住拖拽调整顺序（聚焦后可用方向键上下微调）"
                        aria-label={`拖动调整第 ${index + 1} 步 ${meta.name} 顺序`}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            handleMoveStepByKeyboard(index, -1);
                          } else if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            handleMoveStepByKeyboard(index, 1);
                          }
                        }}
                      >
                        <GripVertical size={15} />
                      </span>
                      <span className="ps-step-num tabular-nums">
                        {index + 1}
                      </span>
                      <span className="ps-step-name">{meta.name}</span>
                      <span className="ps-step-tag">
                        {SHORT_SYMPTOM_TAG[step.exerciseId]}
                      </span>
                    </div>

                    <div className="ps-step-right">
                      <div
                        className="duration-stepper"
                        role="group"
                        aria-label={`第 ${index + 1} 步 ${meta.name} 时长`}
                      >
                        <button
                          type="button"
                          className="stepper-btn"
                          disabled={!canDecrease}
                          onClick={() =>
                            handleStepDurationChange(step.id, -DURATION_STEP_SEC)
                          }
                          aria-label={`减少 ${meta.name} 5 秒`}
                        >
                          <Minus size={12} />
                        </button>
                        <span className="stepper-value tabular-nums">
                          {step.durationSec}s
                        </span>
                        <button
                          type="button"
                          className="stepper-btn"
                          disabled={!canIncrease}
                          onClick={() =>
                            handleStepDurationChange(step.id, DURATION_STEP_SEC)
                          }
                          aria-label={`增加 ${meta.name} 5 秒`}
                        >
                          <Plus size={12} />
                        </button>
                      </div>

                      <button
                        type="button"
                        className="ps-icon-btn is-danger"
                        onClick={() => handleRemoveStep(step.id)}
                        aria-label={`移除 ${meta.name}`}
                        title="移除步骤"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Bottom: Add Module Dock (All 6 Modules) */}
        <div className="card ps-dock-panel">
          <div className="ps-panel-head">
            <span className="ps-panel-title">添加训练模块</span>
            <span className="ps-panel-sub">
              点击模块追加步骤（支持重复），点击 ▶ 单练体验
            </span>
          </div>

          <div className="ps-module-grid">
            {EXERCISE_CATALOG.map((meta) => (
              <div key={meta.id} className="ps-module-tile">
                <button
                  type="button"
                  className="ps-module-add-btn"
                  onClick={() => handleAppendModule(meta.id)}
                  title={`添加「${meta.name}」到当前方案`}
                >
                  <span className="ps-module-plus" aria-hidden="true">
                    <Plus size={13} />
                  </span>
                  <span className="ps-module-text">
                    <span className="ps-module-name">{meta.name}</span>
                    <span className="ps-module-meta tabular-nums">
                      {SHORT_SYMPTOM_TAG[meta.id]} · {meta.defaultDurationSec}s
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className="ps-module-try-btn"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    onStartSingleExercise(meta.id, {
                      buttonRect: {
                        x: r.left,
                        y: r.top,
                        width: r.width,
                        height: r.height,
                      },
                      source: 'button',
                    });
                  }}
                  title="单练体验"
                  aria-label={`单练体验 ${meta.name}`}
                >
                  <Play size={12} />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
