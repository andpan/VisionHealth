import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  GripVertical,
  Minus,
  Play,
  Plus,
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
import type { ExerciseId, IntervalUnit, VisionPlan } from '../types/vision';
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
  onStartPlan: (plan: VisionPlan) => void;
  onStartSingleExercise: (exerciseId: ExerciseId) => void;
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
  onStartPlan,
  onStartSingleExercise,
}: PlanStudioProps) {
  const selectedPlan =
    plans.find((plan) => plan.id === selectedPlanId) ?? plans[0];

  const [draftInterval, setDraftInterval] = useState<string>(
    String(selectedPlan.intervalValue),
  );
  const [draggedStepId, setDraggedStepId] = useState<string | null>(null);
  const [dragOverStepId, setDragOverStepId] = useState<string | null>(null);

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

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= selectedPlan.steps.length) {
      return;
    }
    const nextSteps = [...selectedPlan.steps];
    const [moved] = nextSteps.splice(index, 1);
    nextSteps.splice(targetIndex, 0, moved);
    onUpdatePlan({ ...selectedPlan, steps: nextSteps });
  };

  const handleRemoveStep = (stepId: string) => {
    onUpdatePlan({
      ...selectedPlan,
      steps: selectedPlan.steps.filter((step) => step.id !== stepId),
    });
  };

  const handleDropStep = (targetStepId: string) => {
    if (!draggedStepId || draggedStepId === targetStepId) {
      setDraggedStepId(null);
      setDragOverStepId(null);
      return;
    }
    const fromIdx = selectedPlan.steps.findIndex((s) => s.id === draggedStepId);
    const toIdx = selectedPlan.steps.findIndex((s) => s.id === targetStepId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedStepId(null);
      setDragOverStepId(null);
      return;
    }
    const nextSteps = [...selectedPlan.steps];
    const [moved] = nextSteps.splice(fromIdx, 1);
    nextSteps.splice(toIdx, 0, moved);
    onUpdatePlan({ ...selectedPlan, steps: nextSteps });
    setDraggedStepId(null);
    setDragOverStepId(null);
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
                onClick={() => onStartPlan(selectedPlan)}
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
            <span className="ps-panel-sub">支持拖拽或按钮调整顺序与单步时长</span>
          </div>

          <div className="ps-steps-list">
            {selectedPlan.steps.length === 0 ? (
              <div className="ps-empty-steps">点击下方模块添加训练步骤</div>
            ) : (
              selectedPlan.steps.map((step, index) => {
                const meta = getExerciseMeta(step.exerciseId);
                const canDecrease = step.durationSec > meta.minDurationSec;
                const canIncrease = step.durationSec < meta.maxDurationSec;
                const isDragging = draggedStepId === step.id;
                const isDragOver =
                  dragOverStepId === step.id && draggedStepId !== step.id;

                return (
                  <div
                    key={step.id}
                    className={`ps-step-row${isDragging ? ' is-dragging' : ''}${
                      isDragOver ? ' is-drag-over' : ''
                    }`}
                    draggable
                    onDragStart={(e) => {
                      setDraggedStepId(step.id);
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', step.id);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverStepId !== step.id) {
                        setDragOverStepId(step.id);
                      }
                    }}
                    onDragLeave={() => {
                      if (dragOverStepId === step.id) {
                        setDragOverStepId(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      handleDropStep(step.id);
                    }}
                    onDragEnd={() => {
                      setDraggedStepId(null);
                      setDragOverStepId(null);
                    }}
                  >
                    <div className="ps-step-left">
                      <span
                        className="ps-drag-handle"
                        title="拖拽调整顺序"
                        aria-hidden="true"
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
                        className="ps-icon-btn"
                        disabled={index === 0}
                        onClick={() => handleMoveStep(index, -1)}
                        aria-label="上移一步"
                        title="上移"
                      >
                        <ArrowUp size={14} />
                      </button>

                      <button
                        type="button"
                        className="ps-icon-btn"
                        disabled={index === selectedPlan.steps.length - 1}
                        onClick={() => handleMoveStep(index, 1)}
                        aria-label="下移一步"
                        title="下移"
                      >
                        <ArrowDown size={14} />
                      </button>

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
                  onClick={() => onStartSingleExercise(meta.id)}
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
