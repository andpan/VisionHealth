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

export interface ExerciseProps {
  durationSec: number;
  isPaused: boolean;
  theme: ThemeMode;
  onCue: (cue: AudioCueType, voiceText?: string) => void;
  onComplete: () => void;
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

export interface AppSettings {
  activePlanId: string;
  plans: VisionPlan[];
  theme: ThemeMode;
  audioMode: AudioMode;
  exerciseDurations: Record<ExerciseId, number>;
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
