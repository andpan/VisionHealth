export type ExerciseId =
  | 'blink'
  | 'pursuit'
  | 'saccade'
  | 'dual-focus'
  | 'stereogram'
  | 'closed-rest';

export type ThemeMode = 'day' | 'night';

export type AudioMode = 'chime' | 'voice' | 'mute';

export type AudioCueType =
  | 'close'
  | 'squeeze'
  | 'open'
  | 'far'
  | 'near'
  | 'move'
  | 'tick'
  | 'complete';

export type FeedbackRating = 'helpful' | 'neutral' | 'none';

export type IntervalUnit = 'minutes' | 'hours';

export interface ExerciseMeta {
  id: ExerciseId;
  name: string;
  subtitle: string;
  targetSymptom: string;
  description: string;
  medicalNote: string;
  defaultDurationSec: number;
  minDurationSec: number;
  maxDurationSec: number;
  usesAudioCues: boolean;
  requiresEyesClosed?: boolean;
  isAdvanced?: boolean;
}

export type ExerciseStageMode = 'intro' | 'active' | 'outro';

export interface ExerciseProps {
  durationSec: number;
  isPaused: boolean;
  theme: ThemeMode;
  onCue: (cue: AudioCueType, voiceText?: string) => void;
  onBreathBeat?: (
    phase: 'inhale' | 'exhale',
    frequencyHz: number,
    isPhaseStart: boolean,
    voiceText?: string,
  ) => void;
  onComplete: () => void;
  stageMode?: ExerciseStageMode;
  morphDurationMs?: number;
}

export interface PlanStep {
  id: string;
  exerciseId: ExerciseId;
  durationSec: number;
}

export interface VisionPlan {
  id: string;
  name: string;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  steps: PlanStep[];
  isPreset?: boolean;
}

export type IdleThresholdMinutes = 3 | 5 | 10 | 15;

export interface DesktopSettings {
  closeToTray: boolean;
  idleResetEnabled: boolean;
  idleThresholdMinutes: IdleThresholdMinutes;
  dndAutoDeferEnabled: boolean;
  manualDnd: boolean;
  gentlePopupOnReminder: boolean;
}

export interface ReminderWindowPayload {
  plans: VisionPlan[];
  activePlanId: string;
  theme: ThemeMode;
  revision?: number;
  isPreview?: boolean;
}

export interface ScreenRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TrainingLaunchOrigin {
  buttonRect: ScreenRect;
  cardRect?: ScreenRect;
  buttonLabel?: string;
  source: 'reminder' | 'button';
}

export type ReminderWindowAction =
  | { type: 'start'; planId: string; launchOrigin?: TrainingLaunchOrigin }
  | { type: 'snooze' }
  | { type: 'skip' }
  | { type: 'dismiss' };

export interface AppSettings {
  activePlanId: string;
  plans: VisionPlan[];
  theme: ThemeMode;
  audioMode: AudioMode;
  exerciseDurations: Record<ExerciseId, number>;
  transitionDurationSec: number;
  desktop: DesktopSettings;
  presetVersion?: number;
}

export interface SessionRecord {
  id: string;
  timestamp: number;
  dateKey: string;
  exerciseIds: ExerciseId[];
  totalDurationSec: number;
  rating: FeedbackRating | null;
  planId?: string;
  planName?: string;
}

export interface ModuleEffectiveness {
  exerciseId: ExerciseId;
  totalRuns: number;
  ratedRuns: number;
  helpfulCount: number;
  neutralCount: number;
  noneCount: number;
  helpfulRate: number | null;
}

export interface DailyStats {
  todaySessions: number;
  todayDurationSec: number;
  totalSessions: number;
  moduleStats: ModuleEffectiveness[];
  recentSessions: SessionRecord[];
}
