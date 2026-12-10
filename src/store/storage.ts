import type {
  AppSettings,
  AudioMode,
  DailyStats,
  DesktopSettings,
  ExerciseId,
  ExerciseMeta,
  FeedbackRating,
  IdleThresholdMinutes,
  IntervalUnit,
  ModuleEffectiveness,
  PlanStep,
  SessionRecord,
  ThemeMode,
  VisionPlan,
} from '../types/vision';

const SETTINGS_STORAGE_KEY = 'vision-health:settings:v1';
const SESSIONS_STORAGE_KEY = 'vision-health:sessions:v1';
const STEREOGRAM_PREFS_STORAGE_KEY = 'vision-health:stereogram-prefs:v1';
const MAX_STORED_SESSIONS = 500;
export const CURRENT_PRESET_VERSION = 2;

export interface StereogramPrefs {
  dotSpacingPx: number;
  subMode: 'two-dot' | 'sirds';
  sirdsShape: 'sphere' | 'wave';
}

export const DEFAULT_STEREOGRAM_PREFS: StereogramPrefs = {
  dotSpacingPx: 148,
  subMode: 'two-dot',
  sirdsShape: 'sphere',
};

export function loadStereogramPrefs(): StereogramPrefs {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_STEREOGRAM_PREFS };
  }
  try {
    const raw = window.localStorage.getItem(STEREOGRAM_PREFS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_STEREOGRAM_PREFS };
    }
    const parsed = JSON.parse(raw) as Partial<StereogramPrefs>;
    const spacing =
      typeof parsed.dotSpacingPx === 'number' && Number.isFinite(parsed.dotSpacingPx)
        ? Math.max(100, Math.min(480, Math.round(parsed.dotSpacingPx)))
        : DEFAULT_STEREOGRAM_PREFS.dotSpacingPx;
    const subMode =
      parsed.subMode === 'two-dot' || parsed.subMode === 'sirds'
        ? parsed.subMode
        : DEFAULT_STEREOGRAM_PREFS.subMode;
    const sirdsShape =
      parsed.sirdsShape === 'sphere' || parsed.sirdsShape === 'wave'
        ? parsed.sirdsShape
        : DEFAULT_STEREOGRAM_PREFS.sirdsShape;
    return {
      dotSpacingPx: spacing,
      subMode,
      sirdsShape,
    };
  } catch {
    return { ...DEFAULT_STEREOGRAM_PREFS };
  }
}

export function saveStereogramPrefs(prefs: StereogramPrefs): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STEREOGRAM_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export const EXERCISE_CATALOG: ExerciseMeta[] = [
  {
    id: 'blink',
    name: '深度完整眨眼',
    subtitle: '缓解干涩 · 促进泪膜均匀涂布',
    targetSymptom: '眼干、酸涩、长时间盯屏导致的不完全眨眼',
    description:
      '跟随柔和呼吸圆环节奏，完成“轻闭 3 秒 → 轻挤 2.5 秒 → 缓睁 4.5 秒”的完整眨眼循环，激活睑板腺排脂并润泽眼表。',
    medicalNote:
      '临床实证：专注盯屏时眨眼频率可下降约 60% 且多为不完全闭合。规律完整眨眼能有效改善泪膜稳定性，是工位缓解干眼最直接的训练之一。',
    defaultDurationSec: 40,
    minDurationSec: 15,
    maxDurationSec: 120,
    usesAudioCues: true,
  },
  {
    id: 'pursuit',
    name: '眼球平滑追视',
    subtitle: '舒展眼外肌 · 打破久视凝视僵硬',
    targetSymptom: '视线发紧、眼球转动僵硬、固定盯屏疲劳',
    description:
      '保持头部自然不动，双眼柔和跟随青绿色光点沿“∞ 字形 / 圆形 / 横纵”平滑轨迹匀速移动，放松六条眼外肌。',
    medicalNote:
      '科学边界：平滑追视主要缓解眼外肌（控制眼球转动的肌肉）长期固定凝视引起的僵硬与酸胀；如需进一步放松睫状肌，建议搭配工位双焦切换或闭眼暗休。',
    defaultDurationSec: 60,
    minDurationSec: 20,
    maxDurationSec: 120,
    usesAudioCues: false,
  },
  {
    id: 'saccade',
    name: '四向 / 对角快速扫视',
    subtitle: '激活眼球灵活度 · 拓展僵化视野',
    targetSymptom: '视线切换迟滞、长期局限于屏幕中央视野',
    description:
      '保持头部平稳，跟随柔和定位点在屏幕四角与边缘间轻快切换注视，每点停留片刻，幅度舒适不猛甩。',
    medicalNote:
      '科学边界：适度扫视训练可缓解视野僵化并促进眼周微循环；动作应保持轻快平稳，若出现眼胀或轻微眩晕请立即暂停。',
    defaultDurationSec: 40,
    minDurationSec: 15,
    maxDurationSec: 90,
    usesAudioCues: true,
  },
  {
    id: 'dual-focus',
    name: '工位双焦切换',
    subtitle: '放松睫状肌 · 不离工位的远近调焦',
    targetSymptom: '看近久了看远模糊、睫状肌持续调节紧张',
    description:
      '听从温和提示音，在“注视屏幕中央圆点 5 秒”与“越过显示器远眺 10 秒”之间节律交替，引导晶状体调节充分放松。',
    medicalNote:
      '核心机制：单纯盯着屏幕无法让睫状肌彻底放松；结合远眺与近焦交替（20-20-20 护眼原则的工位变体）才能触发调节松弛。本训练可缓解视疲劳，不能治愈结构性散光或真性近视。',
    defaultDurationSec: 60,
    minDurationSec: 20,
    maxDurationSec: 180,
    usesAudioCues: true,
  },
  {
    id: 'stereogram',
    name: '裸眼 3D / 双点融合',
    subtitle: '进阶平行眼放松 · 舒缓双眼内聚紧张',
    targetSymptom: '长时间近距离阅读引起的双眼内聚（集合）紧张',
    description:
      '放松视线仿佛穿透屏幕望向远处，让两个柔光圆点缓慢重叠并浮现出中间第三个清晰圆点，体验平行眼聚散放松。',
    medicalNote:
      '安全边界：属于进阶聚散辅助训练，并非人人适用。若尝试时出现头晕、重影不散或眼压胀感，请立即停止并切换至闭眼暗休。无法矫正散光。',
    defaultDurationSec: 60,
    minDurationSec: 20,
    maxDurationSec: 120,
    usesAudioCues: false,
    isAdvanced: true,
  },
  {
    id: 'closed-rest',
    name: '闭眼暗休收尾',
    subtitle: '隔绝光刺激 · 零视觉负荷静休修复',
    targetSymptom: '畏光、用眼过度胀痛、需要彻底暗休收尾',
    description:
      '屏幕自动平滑渐暗至极低亮度暖深灰，安心合上双眼放松眉心与肩颈，跟随“吸气 4 拍 → 呼气 6 拍”的舒缓语音与轻柔节拍静休，全程无需睁眼看屏。',
    medicalNote:
      '核心机制：闭眼避光可立即中断调节反射与强光刺激，让睫状肌与泪膜同时进入恢复状态，推荐作为每次护眼的收尾动作。',
    defaultDurationSec: 50,
    minDurationSec: 15,
    maxDurationSec: 180,
    usesAudioCues: true,
    requiresEyesClosed: true,
  },
];

export const EXERCISE_MAP: Record<ExerciseId, ExerciseMeta> = EXERCISE_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ExerciseId, ExerciseMeta>,
);

export function getExerciseMeta(id: ExerciseId): ExerciseMeta {
  return EXERCISE_MAP[id];
}

export const DEFAULT_PLANS: VisionPlan[] = [
  {
    id: 'plan-micro',
    name: '日常高频微休',
    intervalValue: 20,
    intervalUnit: 'minutes',
    isPreset: true,
    steps: [
      { id: 'step-micro-1', exerciseId: 'blink', durationSec: 40 },
      { id: 'step-micro-2', exerciseId: 'dual-focus', durationSec: 45 },
    ],
  },
  {
    id: 'plan-office',
    name: '深度办公放松',
    intervalValue: 45,
    intervalUnit: 'minutes',
    isPreset: true,
    steps: [
      { id: 'step-office-1', exerciseId: 'blink', durationSec: 40 },
      { id: 'step-office-2', exerciseId: 'pursuit', durationSec: 60 },
      { id: 'step-office-3', exerciseId: 'dual-focus', durationSec: 60 },
      { id: 'step-office-4', exerciseId: 'closed-rest', durationSec: 50 },
    ],
  },
  {
    id: 'plan-full',
    name: '全套眼肌舒展',
    intervalValue: 60,
    intervalUnit: 'minutes',
    isPreset: true,
    steps: [
      { id: 'step-full-1', exerciseId: 'blink', durationSec: 40 },
      { id: 'step-full-2', exerciseId: 'pursuit', durationSec: 60 },
      { id: 'step-full-3', exerciseId: 'saccade', durationSec: 40 },
      { id: 'step-full-4', exerciseId: 'dual-focus', durationSec: 60 },
      { id: 'step-full-5', exerciseId: 'stereogram', durationSec: 60 },
      { id: 'step-full-6', exerciseId: 'closed-rest', durationSec: 60 },
    ],
  },
];

const LEGACY_V1_PRESET_SIGNATURES: Record<string, string> = {
  'plan-micro': '20:minutes|blink:25,dual-focus:30',
  'plan-office': '45:minutes|blink:30,pursuit:40,dual-focus:40,closed-rest:30',
  'plan-full': '60:minutes|blink:30,pursuit:40,saccade:30,stereogram:45,closed-rest:30',
};

const LEGACY_V1_EXERCISE_DURATIONS: Record<ExerciseId, number> = {
  blink: 30,
  pursuit: 40,
  saccade: 30,
  'dual-focus': 40,
  stereogram: 45,
  'closed-rest': 30,
};

function getPlanSignature(plan: VisionPlan): string {
  const stepsSig = plan.steps.map((s) => `${s.exerciseId}:${s.durationSec}`).join(',');
  return `${plan.intervalValue}:${plan.intervalUnit}|${stepsSig}`;
}

function clonePlans(plans: VisionPlan[]): VisionPlan[] {
  return plans.map((plan) => ({
    ...plan,
    steps: plan.steps.map((step) => ({ ...step })),
  }));
}

export function resetPresetPlans(currentPlans: VisionPlan[]): VisionPlan[] {
  const presetIds = new Set(DEFAULT_PLANS.map((p) => p.id));
  const customPlans = currentPlans
    .filter((plan) => !plan.isPreset && !presetIds.has(plan.id))
    .map((plan) => ({
      ...plan,
      steps: plan.steps.map((step) => ({ ...step })),
    }));
  return [...clonePlans(DEFAULT_PLANS), ...customPlans];
}

export const IDLE_THRESHOLD_OPTIONS: readonly IdleThresholdMinutes[] = [
  3, 5, 10, 15,
] as const;

export const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  closeToTray: true,
  idleResetEnabled: true,
  idleThresholdMinutes: 5,
  dndAutoDeferEnabled: true,
  manualDnd: false,
  gentlePopupOnReminder: true,
};

export const DEFAULT_TRANSITION_DURATION_SEC = 5;
export const MIN_TRANSITION_DURATION_SEC = 1;
export const MAX_TRANSITION_DURATION_SEC = 10;

export const DEFAULT_SETTINGS: AppSettings = {
  activePlanId: DEFAULT_PLANS[0].id,
  plans: clonePlans(DEFAULT_PLANS),
  theme: 'day',
  audioMode: 'chime',
  exerciseDurations: {
    blink: 40,
    pursuit: 60,
    saccade: 40,
    'dual-focus': 60,
    stereogram: 60,
    'closed-rest': 50,
  },
  transitionDurationSec: DEFAULT_TRANSITION_DURATION_SEC,
  desktop: { ...DEFAULT_DESKTOP_SETTINGS },
  presetVersion: CURRENT_PRESET_VERSION,
};

function isExerciseId(value: unknown): value is ExerciseId {
  return typeof value === 'string' && value in EXERCISE_MAP;
}

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'day' || value === 'night';
}

function isAudioMode(value: unknown): value is AudioMode {
  return value === 'chime' || value === 'voice' || value === 'mute';
}

function isIntervalUnit(value: unknown): value is IntervalUnit {
  return value === 'minutes' || value === 'hours';
}

function isFeedbackRating(value: unknown): value is FeedbackRating {
  return value === 'helpful' || value === 'neutral' || value === 'none';
}

function isIdleThresholdMinutes(value: unknown): value is IdleThresholdMinutes {
  return value === 3 || value === 5 || value === 10 || value === 15;
}

function sanitizeDesktopSettings(raw: unknown): DesktopSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_DESKTOP_SETTINGS };
  }
  const candidate = raw as Partial<Record<keyof DesktopSettings, unknown>>;
  return {
    closeToTray:
      typeof candidate.closeToTray === 'boolean'
        ? candidate.closeToTray
        : DEFAULT_DESKTOP_SETTINGS.closeToTray,
    idleResetEnabled:
      typeof candidate.idleResetEnabled === 'boolean'
        ? candidate.idleResetEnabled
        : DEFAULT_DESKTOP_SETTINGS.idleResetEnabled,
    idleThresholdMinutes: isIdleThresholdMinutes(candidate.idleThresholdMinutes)
      ? candidate.idleThresholdMinutes
      : DEFAULT_DESKTOP_SETTINGS.idleThresholdMinutes,
    dndAutoDeferEnabled:
      typeof candidate.dndAutoDeferEnabled === 'boolean'
        ? candidate.dndAutoDeferEnabled
        : DEFAULT_DESKTOP_SETTINGS.dndAutoDeferEnabled,
    manualDnd:
      typeof candidate.manualDnd === 'boolean'
        ? candidate.manualDnd
        : DEFAULT_DESKTOP_SETTINGS.manualDnd,
    gentlePopupOnReminder:
      typeof candidate.gentlePopupOnReminder === 'boolean'
        ? candidate.gentlePopupOnReminder
        : DEFAULT_DESKTOP_SETTINGS.gentlePopupOnReminder,
  };
}

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function createStepId(): string {
  return generateId('step');
}

export function createPlanId(): string {
  return generateId('plan');
}

export function clampExerciseDuration(exerciseId: ExerciseId, sec: number): number {
  const meta = EXERCISE_MAP[exerciseId];
  if (typeof sec !== 'number' || !Number.isFinite(sec)) {
    return meta.defaultDurationSec;
  }
  return Math.min(meta.maxDurationSec, Math.max(meta.minDurationSec, Math.round(sec)));
}

export function clampTransitionDurationSec(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_TRANSITION_DURATION_SEC;
  }
  return Math.min(
    MAX_TRANSITION_DURATION_SEC,
    Math.max(MIN_TRANSITION_DURATION_SEC, Math.round(value)),
  );
}

export function clampInterval(value: number, unit: IntervalUnit): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return unit === 'hours' ? 1 : 20;
  }
  if (unit === 'hours') {
    const halfHourStepped = Math.round(value * 2) / 2;
    return Math.min(8, Math.max(0.5, halfHourStepped));
  }
  return Math.min(480, Math.max(1, Math.round(value)));
}

export function computeIntervalSec(value: number, unit: IntervalUnit): number {
  const safeValue = clampInterval(value, unit);
  return Math.round(safeValue * (unit === 'hours' ? 3600 : 60));
}

export function createPlanStep(exerciseId: ExerciseId, durationSec?: number): PlanStep {
  const meta = EXERCISE_MAP[exerciseId];
  return {
    id: createStepId(),
    exerciseId,
    durationSec:
      durationSec !== undefined
        ? clampExerciseDuration(exerciseId, durationSec)
        : meta.defaultDurationSec,
  };
}

export function createNewPlan(
  name: string,
  intervalValue = 30,
  intervalUnit: IntervalUnit = 'minutes',
  steps?: PlanStep[],
): VisionPlan {
  const trimmedName = name.trim() || '自定义护眼方案';
  const safeUnit: IntervalUnit = isIntervalUnit(intervalUnit) ? intervalUnit : 'minutes';
  const safeInterval = clampInterval(intervalValue, safeUnit);
  const safeSteps: PlanStep[] =
    steps !== undefined
      ? steps
          .filter((step) => step && isExerciseId(step.exerciseId))
          .map((step) => ({
            id: typeof step.id === 'string' && step.id.length > 0 ? step.id : createStepId(),
            exerciseId: step.exerciseId,
            durationSec: clampExerciseDuration(step.exerciseId, step.durationSec),
          }))
      : [createPlanStep('blink', 40), createPlanStep('dual-focus', 45)];

  return {
    id: createPlanId(),
    name: trimmedName,
    intervalValue: safeInterval,
    intervalUnit: safeUnit,
    steps: safeSteps,
    isPreset: false,
  };
}

export function getActivePlan(settings: AppSettings): VisionPlan {
  if (Array.isArray(settings.plans) && settings.plans.length > 0) {
    const match = settings.plans.find((plan) => plan.id === settings.activePlanId);
    if (match) {
      return match;
    }
    return settings.plans[0];
  }
  return DEFAULT_PLANS[0];
}

export function getPlanTotalDurationSec(plan: VisionPlan): number {
  return plan.steps.reduce((sum, step) => sum + Math.max(0, step.durationSec), 0);
}

function sanitizeDurationUnknown(id: ExerciseId, value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return EXERCISE_MAP[id].defaultDurationSec;
  }
  return clampExerciseDuration(id, value);
}

function sanitizePlan(raw: unknown, fallbackIndex: number): VisionPlan | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as Partial<VisionPlan>;
  const id =
    typeof candidate.id === 'string' && candidate.id.trim().length > 0
      ? candidate.id.trim()
      : createPlanId();
  const name =
    typeof candidate.name === 'string' && candidate.name.trim().length > 0
      ? candidate.name.trim()
      : `护眼方案 ${fallbackIndex + 1}`;
  const intervalUnit: IntervalUnit = isIntervalUnit(candidate.intervalUnit)
    ? candidate.intervalUnit
    : 'minutes';
  const intervalValue = clampInterval(
    typeof candidate.intervalValue === 'number' ? candidate.intervalValue : 20,
    intervalUnit,
  );

  const rawSteps = Array.isArray(candidate.steps) ? candidate.steps : [];
  const seenStepIds = new Set<string>();
  const steps: PlanStep[] = [];
  for (const rawStep of rawSteps) {
    if (!rawStep || typeof rawStep !== 'object') {
      continue;
    }
    const stepCandidate = rawStep as Partial<PlanStep>;
    if (!isExerciseId(stepCandidate.exerciseId)) {
      continue;
    }
    let stepId =
      typeof stepCandidate.id === 'string' && stepCandidate.id.trim().length > 0
        ? stepCandidate.id.trim()
        : createStepId();
    if (seenStepIds.has(stepId)) {
      stepId = createStepId();
    }
    seenStepIds.add(stepId);
    steps.push({
      id: stepId,
      exerciseId: stepCandidate.exerciseId,
      durationSec: sanitizeDurationUnknown(
        stepCandidate.exerciseId,
        stepCandidate.durationSec,
      ),
    });
  }

  return {
    id,
    name,
    intervalValue,
    intervalUnit,
    steps,
    isPreset: candidate.isPreset === true,
  };
}

function createDefaultSettingsCopy(): AppSettings {
  return {
    activePlanId: DEFAULT_PLANS[0].id,
    plans: clonePlans(DEFAULT_PLANS),
    theme: DEFAULT_SETTINGS.theme,
    audioMode: DEFAULT_SETTINGS.audioMode,
    exerciseDurations: { ...DEFAULT_SETTINGS.exerciseDurations },
    transitionDurationSec: DEFAULT_TRANSITION_DURATION_SEC,
    desktop: { ...DEFAULT_DESKTOP_SETTINGS },
    presetVersion: CURRENT_PRESET_VERSION,
  };
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

interface LegacySettingsPayload extends Partial<AppSettings> {
  intervalValue?: unknown;
  intervalUnit?: unknown;
}

export function loadSettings(): AppSettings {
  if (typeof window === 'undefined') {
    return createDefaultSettingsCopy();
  }

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return createDefaultSettingsCopy();
    }

    const parsed = JSON.parse(raw) as LegacySettingsPayload | null;
    if (!parsed || typeof parsed !== 'object') {
      return createDefaultSettingsCopy();
    }

    const storedPresetVersion =
      typeof parsed.presetVersion === 'number' && Number.isFinite(parsed.presetVersion)
        ? parsed.presetVersion
        : 1;
    const shouldUpgradePresets = storedPresetVersion < CURRENT_PRESET_VERSION;

    const exerciseDurations: Record<ExerciseId, number> = {
      ...DEFAULT_SETTINGS.exerciseDurations,
    };
    const rawDurations = parsed.exerciseDurations as
      | Partial<Record<ExerciseId, unknown>>
      | undefined;

    for (const meta of EXERCISE_CATALOG) {
      const sanitizedDur = sanitizeDurationUnknown(
        meta.id,
        rawDurations ? rawDurations[meta.id] : undefined,
      );
      exerciseDurations[meta.id] =
        shouldUpgradePresets && sanitizedDur === LEGACY_V1_EXERCISE_DURATIONS[meta.id]
          ? meta.defaultDurationSec
          : sanitizedDur;
    }

    let plans: VisionPlan[];
    let activePlanId: string;

    if (Array.isArray(parsed.plans) && parsed.plans.length > 0) {
      const defaultPlanMap = new Map(DEFAULT_PLANS.map((p) => [p.id, p]));
      const sanitizedPlans: VisionPlan[] = [];
      const seenPlanIds = new Set<string>();
      for (let i = 0; i < parsed.plans.length; i += 1) {
        const sanitized = sanitizePlan(parsed.plans[i], i);
        if (!sanitized) {
          continue;
        }
        if (seenPlanIds.has(sanitized.id)) {
          sanitized.id = createPlanId();
        }
        seenPlanIds.add(sanitized.id);

        if (shouldUpgradePresets && sanitized.isPreset) {
          const legacySig = LEGACY_V1_PRESET_SIGNATURES[sanitized.id];
          const upgraded = defaultPlanMap.get(sanitized.id);
          if (legacySig && upgraded && getPlanSignature(sanitized) === legacySig) {
            sanitizedPlans.push({
              ...upgraded,
              name: sanitized.name,
              steps: upgraded.steps.map((step) => ({ ...step })),
            });
            continue;
          }
        }

        sanitizedPlans.push(sanitized);
      }

      plans = sanitizedPlans.length > 0 ? sanitizedPlans : clonePlans(DEFAULT_PLANS);
      const requestedId =
        typeof parsed.activePlanId === 'string' ? parsed.activePlanId : '';
      activePlanId = plans.some((plan) => plan.id === requestedId)
        ? requestedId
        : plans[0].id;
    } else {
      // Seamless migration from legacy v1 settings (intervalValue / intervalUnit without plans)
      plans = clonePlans(DEFAULT_PLANS);
      activePlanId = plans[0].id;

      const hasLegacyInterval =
        typeof parsed.intervalValue === 'number' && Number.isFinite(parsed.intervalValue);
      if (hasLegacyInterval) {
        const legacyUnit: IntervalUnit = isIntervalUnit(parsed.intervalUnit)
          ? parsed.intervalUnit
          : 'minutes';
        const legacyValue = clampInterval(parsed.intervalValue as number, legacyUnit);
        const matchingPreset = plans.find(
          (plan) =>
            plan.intervalUnit === legacyUnit && plan.intervalValue === legacyValue,
        );
        if (matchingPreset) {
          activePlanId = matchingPreset.id;
        } else {
          plans[0] = {
            ...plans[0],
            intervalValue: legacyValue,
            intervalUnit: legacyUnit,
          };
          activePlanId = plans[0].id;
        }
      }
    }

    return {
      activePlanId,
      plans,
      theme: isThemeMode(parsed.theme) ? parsed.theme : DEFAULT_SETTINGS.theme,
      audioMode: isAudioMode(parsed.audioMode)
        ? parsed.audioMode
        : DEFAULT_SETTINGS.audioMode,
      exerciseDurations,
      transitionDurationSec:
        typeof parsed.transitionDurationSec === 'number'
          ? clampTransitionDurationSec(parsed.transitionDurationSec)
          : DEFAULT_TRANSITION_DURATION_SEC,
      desktop: sanitizeDesktopSettings(parsed.desktop),
      presetVersion: CURRENT_PRESET_VERSION,
    };
  } catch {
    return createDefaultSettingsCopy();
  }
}

export function saveSettings(settings: AppSettings): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const normalized: AppSettings = {
      ...settings,
      transitionDurationSec: clampTransitionDurationSec(settings.transitionDurationSec),
      presetVersion: CURRENT_PRESET_VERSION,
    };
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadSessions(): SessionRecord[] {
  if (typeof window === 'undefined') {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(SESSIONS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    const valid: SessionRecord[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const rec = item as Partial<SessionRecord>;
      if (
        typeof rec.id !== 'string' ||
        typeof rec.timestamp !== 'number' ||
        !Number.isFinite(rec.timestamp) ||
        !Array.isArray(rec.exerciseIds)
      ) {
        continue;
      }
      const exerciseIds = rec.exerciseIds.filter(isExerciseId);
      if (exerciseIds.length === 0) {
        continue;
      }
      const totalDurationSec =
        typeof rec.totalDurationSec === 'number' && Number.isFinite(rec.totalDurationSec)
          ? Math.max(0, Math.round(rec.totalDurationSec))
          : 0;
      const dateKey =
        typeof rec.dateKey === 'string' && rec.dateKey.length > 0
          ? rec.dateKey
          : getLocalDateKey(new Date(rec.timestamp));
      const rating: FeedbackRating | null = isFeedbackRating(rec.rating)
        ? rec.rating
        : null;

      const record: SessionRecord = {
        id: rec.id,
        timestamp: rec.timestamp,
        dateKey,
        exerciseIds,
        totalDurationSec,
        rating,
      };
      if (typeof rec.planId === 'string' && rec.planId.length > 0) {
        record.planId = rec.planId;
      }
      if (typeof rec.planName === 'string' && rec.planName.length > 0) {
        record.planName = rec.planName;
      }

      valid.push(record);
    }

    valid.sort((a, b) => b.timestamp - a.timestamp);
    return valid;
  } catch {
    return [];
  }
}

function saveSessions(sessions: SessionRecord[]): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const trimmed = sessions.slice(0, MAX_STORED_SESSIONS);
    window.localStorage.setItem(SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage write errors
  }
}

function generateSessionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export interface RecordSessionInput {
  exerciseIds: ExerciseId[];
  totalDurationSec: number;
  rating?: FeedbackRating | null;
  timestamp?: number;
  planId?: string;
  planName?: string;
}

export function recordSession(input: RecordSessionInput): SessionRecord {
  const timestamp = input.timestamp ?? Date.now();
  const record: SessionRecord = {
    id: generateSessionId(),
    timestamp,
    dateKey: getLocalDateKey(new Date(timestamp)),
    exerciseIds: input.exerciseIds.filter(isExerciseId),
    totalDurationSec: Math.max(0, Math.round(input.totalDurationSec)),
    rating: input.rating ?? null,
    ...(input.planId ? { planId: input.planId } : {}),
    ...(input.planName ? { planName: input.planName } : {}),
  };

  const existing = loadSessions();
  const updated = [record, ...existing];
  saveSessions(updated);
  return record;
}

export function updateSessionRating(
  sessionId: string,
  rating: FeedbackRating,
): SessionRecord[] {
  const sessions = loadSessions();
  let changed = false;
  const updated = sessions.map((session) => {
    if (session.id === sessionId) {
      changed = true;
      return { ...session, rating };
    }
    return session;
  });
  if (changed) {
    saveSessions(updated);
  }
  return updated;
}

export function clearSessions(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(SESSIONS_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function computeStats(sessionsInput?: SessionRecord[]): DailyStats {
  const sessions = sessionsInput ? [...sessionsInput] : loadSessions();
  sessions.sort((a, b) => b.timestamp - a.timestamp);

  const todayKey = getLocalDateKey();
  let todaySessions = 0;
  let todayDurationSec = 0;

  const moduleMap = new Map<ExerciseId, ModuleEffectiveness>();
  for (const meta of EXERCISE_CATALOG) {
    moduleMap.set(meta.id, {
      exerciseId: meta.id,
      totalRuns: 0,
      ratedRuns: 0,
      helpfulCount: 0,
      neutralCount: 0,
      noneCount: 0,
      helpfulRate: null,
    });
  }

  for (const session of sessions) {
    if (session.dateKey === todayKey) {
      todaySessions += 1;
      todayDurationSec += session.totalDurationSec;
    }

    const uniqueIds = new Set(session.exerciseIds);
    for (const id of uniqueIds) {
      const stat = moduleMap.get(id);
      if (!stat) {
        continue;
      }
      stat.totalRuns += 1;
      if (session.rating !== null) {
        stat.ratedRuns += 1;
        if (session.rating === 'helpful') {
          stat.helpfulCount += 1;
        } else if (session.rating === 'neutral') {
          stat.neutralCount += 1;
        } else if (session.rating === 'none') {
          stat.noneCount += 1;
        }
      }
    }
  }

  const catalogOrder = new Map<ExerciseId, number>(
    EXERCISE_CATALOG.map((meta, idx) => [meta.id, idx]),
  );

  const moduleStats: ModuleEffectiveness[] = EXERCISE_CATALOG.map((meta) => {
    const stat = moduleMap.get(meta.id)!;
    return {
      ...stat,
      helpfulRate: stat.ratedRuns > 0 ? stat.helpfulCount / stat.ratedRuns : null,
    };
  }).sort((a, b) => {
    const aHasRate = a.helpfulRate !== null;
    const bHasRate = b.helpfulRate !== null;
    if (aHasRate !== bHasRate) {
      return aHasRate ? -1 : 1;
    }
    if (aHasRate && bHasRate && a.helpfulRate !== b.helpfulRate) {
      return (b.helpfulRate as number) - (a.helpfulRate as number);
    }
    if (a.ratedRuns !== b.ratedRuns) {
      return b.ratedRuns - a.ratedRuns;
    }
    if (a.totalRuns !== b.totalRuns) {
      return b.totalRuns - a.totalRuns;
    }
    return (catalogOrder.get(a.exerciseId) ?? 0) - (catalogOrder.get(b.exerciseId) ?? 0);
  });

  return {
    todaySessions,
    todayDurationSec,
    totalSessions: sessions.length,
    moduleStats,
    recentSessions: sessions.slice(0, 20),
  };
}
