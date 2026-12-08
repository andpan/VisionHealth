import type React from 'react';
import type { ExerciseId, ExerciseProps } from '../types/vision';
import { BlinkExercise } from './BlinkExercise';
import { PursuitExercise } from './PursuitExercise';
import { SaccadeExercise } from './SaccadeExercise';
import { DualFocusExercise } from './DualFocusExercise';
import { StereogramExercise } from './StereogramExercise';
import { ClosedEyeRest } from './ClosedEyeRest';

export {
  BlinkExercise,
  PursuitExercise,
  SaccadeExercise,
  DualFocusExercise,
  StereogramExercise,
  ClosedEyeRest,
};

export const EXERCISE_COMPONENTS: Record<ExerciseId, React.FC<ExerciseProps>> = {
  blink: BlinkExercise,
  pursuit: PursuitExercise,
  saccade: SaccadeExercise,
  'dual-focus': DualFocusExercise,
  stereogram: StereogramExercise,
  'closed-rest': ClosedEyeRest,
};
