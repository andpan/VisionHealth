/**
 * Monotonic wall-clock stopwatch shared across all 6 exercise modules.
 *
 * Uses `performance.now()` (anchored to real monotonic elapsed time, never
 * drifting under rAF throttling or tab/window occlusion) while cleanly
 * excluding paused/non-active intervals. Pair with a 250ms `setInterval`
 * heartbeat so occluded/background exercises (especially ClosedEyeRest and
 * DualFocus) still fire cues and complete on time.
 */
export class ExerciseWallClock {
  private accumulatedMs = 0;
  private segmentStartMs: number | null = null;

  reset(initialMs = 0): void {
    this.accumulatedMs = Math.max(0, initialMs);
    this.segmentStartMs = null;
  }

  /**
   * Synchronize clock state and return current elapsed milliseconds.
   * When `isRunning` is true, time advances continuously; when false, the
   * current elapsed value is frozen without losing sub-millisecond precision.
   */
  sampleMs(isRunning: boolean, nowMs: number = performance.now()): number {
    if (isRunning) {
      if (this.segmentStartMs === null) {
        this.segmentStartMs = nowMs;
      }
      return this.accumulatedMs + Math.max(0, nowMs - this.segmentStartMs);
    }

    if (this.segmentStartMs !== null) {
      this.accumulatedMs += Math.max(0, nowMs - this.segmentStartMs);
      this.segmentStartMs = null;
    }
    return this.accumulatedMs;
  }

  sampleSec(isRunning: boolean, nowMs: number = performance.now()): number {
    return this.sampleMs(isRunning, nowMs) / 1000;
  }

  freeze(nowMs: number = performance.now()): number {
    return this.sampleMs(false, nowMs);
  }
}

/**
 * Tail guard window (seconds): suppress starting a new spoken phase cue
 * when fewer than this many seconds remain in the current exercise step,
 * preventing mid-sentence voice cutoff on step completion.
 */
export const VOICE_TAIL_GUARD_SEC = 2.5;
