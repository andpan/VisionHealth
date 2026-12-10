import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ExerciseProps, ExerciseStageMode } from '../types/vision';
import { ExerciseWallClock } from './exerciseClock';
import {
  clamp01,
  easeFluidOut,
  easeOrganicBloom,
  easeSmoother,
  lerp,
  windowEase,
} from './morphMath';
import './trainersB.css';

// 4-6 parasympathetic resonance breathing cadence: 4.0s inhale + 6.0s exhale = 10.0s/cycle
// Strictly 1 beat per second so visual countdown, breathing rings, voice & soft waterdrop ticks stay 100% locked.
const INHALE_SEC = 4;
const EXHALE_SEC = 6;
const CYCLE_BEATS = INHALE_SEC + EXHALE_SEC; // 10 beats (10.0s)
const INHALE_MS = INHALE_SEC * 1_000;
const EXHALE_MS = EXHALE_SEC * 1_000;
const BREATH_CYCLE_MS = INHALE_MS + EXHALE_MS; // 10.0s
const DEFAULT_MORPH_MS = 1_800;

// Gentle ascending pitch for inhale (4 beats), descending pitch for exhale (6 beats)
const INHALE_BEAT_FREQS: readonly number[] = [268, 284, 302, 320];
const EXHALE_BEAT_FREQS: readonly number[] = [322, 308, 294, 282, 270, 258];

// Layered atmospheric phase lag offsets (ms) for organic ripple feel
const OUTER_RING_LAG_MS = 340;
const OUTER_AURA_LAG_MS = 680;

// Exact baseline ring scales & opacities at sampleBreathCurve(0) === 0 (zero active-entry jump)
const INNER_BASE_SCALE = 0.78;
const INNER_BASE_OP = 0.42;
const OUTER_BASE_SCALE = 0.8;
const OUTER_BASE_OP = 0.24;
const AURA_BASE_SCALE = 0.84;
const AURA_BASE_OP = 0.28;

type BreathPhase = 'inhale' | 'exhale';

interface ClosedRestUiState {
  remainingSec: number;
  breathPhase: BreathPhase;
  phaseRemainingSec: number;
}

interface RingSnapshot {
  innerScale: number;
  innerOp: number;
  outerScale: number;
  outerOp: number;
  auraScale: number;
  auraOp: number;
}

function sampleBreathCurve(timeMs: number): number {
  const safeMs = Math.max(0, timeMs);
  const inCycle = safeMs % BREATH_CYCLE_MS;

  if (inCycle < INHALE_MS) {
    const t = inCycle / INHALE_MS;
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  const exhaleElapsed = inCycle - INHALE_MS;
  const t = exhaleElapsed / EXHALE_MS;
  return 0.5 + 0.5 * Math.cos(Math.PI * t);
}

function computeDiscreteUi(elapsedMs: number, totalMs: number): ClosedRestUiState {
  const safeElapsed = Math.min(totalMs, Math.max(0, elapsedMs));
  const totalSec = Math.ceil(totalMs / 1_000);
  const beatIndex = Math.floor(safeElapsed / 1_000);
  const beatInCycle = beatIndex % CYCLE_BEATS;
  const remainingSec = Math.max(0, totalSec - beatIndex);

  if (beatInCycle < INHALE_SEC) {
    return {
      remainingSec,
      breathPhase: 'inhale',
      phaseRemainingSec: INHALE_SEC - beatInCycle,
    };
  }

  return {
    remainingSec,
    breathPhase: 'exhale',
    phaseRemainingSec: CYCLE_BEATS - beatInCycle,
  };
}

export const ClosedEyeRest: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onBreathBeat,
  onComplete,
  stageMode = 'active',
  morphDurationMs = DEFAULT_MORPH_MS,
}) => {
  const totalMs = Math.max(1_000, durationSec * 1_000);
  const effectiveMorphMs = Math.max(250, morphDurationMs);

  const [breathPhase, setBreathPhase] = useState<BreathPhase>('inhale');

  const focalDotRef = useRef<HTMLDivElement | null>(null);
  const breathCoreRef = useRef<HTMLDivElement | null>(null);
  const phaseSecTextRef = useRef<HTMLSpanElement | null>(null);
  const remainingSecTextRef = useRef<HTMLSpanElement | null>(null);
  const outerAuraRef = useRef<HTMLDivElement | null>(null);
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const innerRingRef = useRef<HTMLDivElement | null>(null);
  const footerRef = useRef<HTMLDivElement | null>(null);
  const edgeWrapRef = useRef<HTMLDivElement | null>(null);
  const edgeFillRef = useRef<HTMLDivElement | null>(null);

  const activeClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const morphClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const elapsedMsRef = useRef<number>(0);
  const lastBeatIndexRef = useRef<number>(-1);
  const completedRef = useRef<boolean>(false);
  const lastEdgeUpdateMsRef = useRef<number>(0);
  const lastUiRef = useRef<ClosedRestUiState>(computeDiscreteUi(0, totalMs));

  const stageModeRef = useRef<ExerciseStageMode>(stageMode);
  const morphDurMsRef = useRef<number>(effectiveMorphMs);
  const lastRingsRef = useRef<RingSnapshot>({
    innerScale: INNER_BASE_SCALE,
    innerOp: INNER_BASE_OP,
    outerScale: OUTER_BASE_SCALE,
    outerOp: OUTER_BASE_OP,
    auraScale: AURA_BASE_SCALE,
    auraOp: AURA_BASE_OP,
  });
  const outroRingsRef = useRef<RingSnapshot>({ ...lastRingsRef.current });

  const isPausedRef = useRef<boolean>(isPaused);
  const onCueRef = useRef(onCue);
  const onBreathBeatRef = useRef(onBreathBeat);
  const onCompleteRef = useRef(onComplete);
  isPausedRef.current = isPaused;
  onCueRef.current = onCue;
  onBreathBeatRef.current = onBreathBeat;
  onCompleteRef.current = onComplete;

  const setFocalDot = useCallback((scale: number, opacity: number) => {
    if (!focalDotRef.current) return;
    focalDotRef.current.style.opacity = clamp01(opacity).toFixed(3);
    focalDotRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${scale.toFixed(4)})`;
  }, []);

  const setRings = useCallback((snap: RingSnapshot) => {
    lastRingsRef.current = snap;
    if (innerRingRef.current) {
      innerRingRef.current.style.transform = `scale(${snap.innerScale.toFixed(4)})`;
      innerRingRef.current.style.opacity = clamp01(snap.innerOp).toFixed(3);
    }
    if (outerRingRef.current) {
      outerRingRef.current.style.transform = `scale(${snap.outerScale.toFixed(4)})`;
      outerRingRef.current.style.opacity = clamp01(snap.outerOp).toFixed(3);
    }
    if (outerAuraRef.current) {
      outerAuraRef.current.style.transform = `scale(${snap.auraScale.toFixed(4)})`;
      outerAuraRef.current.style.opacity = clamp01(snap.auraOp).toFixed(3);
    }
  }, []);

  const setChrome = useCallback((opacity: number, shiftY: number) => {
    const op = clamp01(opacity).toFixed(3);
    const y = shiftY.toFixed(2);
    if (breathCoreRef.current) {
      breathCoreRef.current.style.opacity = op;
    }
    if (footerRef.current) {
      footerRef.current.style.opacity = op;
      footerRef.current.style.transform = `translate3d(-50%, ${y}px, 0)`;
    }
    if (edgeWrapRef.current) {
      edgeWrapRef.current.style.opacity = op;
    }
  }, []);

  /**
   * Intro choreography (Staggered Pond-Ripple Bloom in Dimmed Moss):
   * 0%–42%   Moss 24px dot swells gently & melts like calm ink into water
   * 4%–92%   Inner -> Outer -> Aura rings ripple smoothly outward, landing on exact inhale baseline
   * 64%–100% Quiet center whisper ("吸气") & bottom cue float gently in
   */
  const applyIntroFrame = useCallback(
    (t: number) => {
      const dotDissolve = windowEase(t, 0.02, 0.4, easeSmoother);
      setFocalDot(lerp(1, 1.38, dotDissolve), 1 - dotDissolve);

      const innerBloom = windowEase(t, 0.04, 0.68, easeOrganicBloom);
      const outerBloom = windowEase(t, 0.16, 0.8, easeOrganicBloom);
      const auraBloom = windowEase(t, 0.28, 0.92, easeFluidOut);

      setRings({
        innerScale: lerp(0.14, INNER_BASE_SCALE, innerBloom),
        innerOp: windowEase(t, 0.04, 0.42, easeFluidOut) * INNER_BASE_OP,
        outerScale: lerp(0.12, OUTER_BASE_SCALE, outerBloom),
        outerOp: windowEase(t, 0.16, 0.56, easeFluidOut) * OUTER_BASE_OP,
        auraScale: lerp(0.18, AURA_BASE_SCALE, auraBloom),
        auraOp: windowEase(t, 0.28, 0.72, easeFluidOut) * AURA_BASE_OP,
      });

      const uiT = windowEase(t, 0.64, 1.0, easeFluidOut);
      setChrome(uiT, (1 - uiT) * 6);
    },
    [setChrome, setFocalDot, setRings],
  );

  /**
   * Outro choreography (Serene Outer-to-Inner Breath Gathering):
   * Captures current breath state and gathers Aura -> Outer -> Inner smoothly into moss 24px dot.
   */
  const applyOutroFrame = useCallback(
    (t: number) => {
      const uiFade = 1 - windowEase(t, 0.0, 0.34, easeSmoother);
      setChrome(uiFade, (1 - uiFade) * 6);

      const s = outroRingsRef.current;
      const auraRemain = 1 - windowEase(t, 0.06, 0.66, easeSmoother);
      const outerRemain = 1 - windowEase(t, 0.16, 0.76, easeSmoother);
      const innerRemain = 1 - windowEase(t, 0.26, 0.86, easeSmoother);

      setRings({
        auraScale: lerp(0.16, s.auraScale, auraRemain),
        auraOp: s.auraOp * auraRemain,
        outerScale: lerp(0.12, s.outerScale, outerRemain),
        outerOp: s.outerOp * outerRemain,
        innerScale: lerp(0.14, s.innerScale, innerRemain),
        innerOp: s.innerOp * innerRemain,
      });

      const dotCondense = windowEase(t, 0.58, 0.96, easeFluidOut);
      setFocalDot(lerp(1.32, 1, dotCondense), dotCondense);
    },
    [setChrome, setFocalDot, setRings],
  );

  // Sync stageMode transitions synchronously before paint (zero 1-frame flash)
  useLayoutEffect(() => {
    const prevMode = stageModeRef.current;
    stageModeRef.current = stageMode;
    morphDurMsRef.current = effectiveMorphMs;

    if (stageMode === 'intro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      applyIntroFrame(0);
    } else if (stageMode === 'outro' && prevMode !== 'outro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      outroRingsRef.current = { ...lastRingsRef.current };
    } else if (stageMode === 'active') {
      morphClockRef.current.freeze();
      setFocalDot(1, 0);
      setChrome(1, 0);
    }
  }, [stageMode, effectiveMorphMs, applyIntroFrame, setFocalDot, setChrome]);

  useEffect(() => {
    activeClockRef.current.reset(0);
    morphClockRef.current.reset(0);
    elapsedMsRef.current = 0;
    lastBeatIndexRef.current = -1;
    completedRef.current = false;
    lastEdgeUpdateMsRef.current = 0;

    const initialUi = computeDiscreteUi(0, totalMs);
    lastUiRef.current = initialUi;
    setBreathPhase(initialUi.breathPhase);

    if (phaseSecTextRef.current) {
      phaseSecTextRef.current.textContent = `${initialUi.phaseRemainingSec}s`;
    }
    if (remainingSecTextRef.current) {
      remainingSecTextRef.current.textContent = `剩余 ${initialUi.remainingSec}s`;
    }
    if (edgeFillRef.current) {
      edgeFillRef.current.style.transform = 'scaleX(0)';
    }

    if (stageModeRef.current === 'intro') {
      applyIntroFrame(0);
    } else if (stageModeRef.current === 'active') {
      setFocalDot(1, 0);
      setRings({
        innerScale: INNER_BASE_SCALE,
        innerOp: INNER_BASE_OP,
        outerScale: OUTER_BASE_SCALE,
        outerOp: OUTER_BASE_OP,
        auraScale: AURA_BASE_SCALE,
        auraOp: AURA_BASE_OP,
      });
      setChrome(1, 0);
    }

    let rafId = 0;

    const advanceActiveLogic = (nowMs: number): number => {
      const running =
        stageModeRef.current === 'active' &&
        !isPausedRef.current &&
        !completedRef.current;

      const currentElapsed = Math.min(
        totalMs,
        activeClockRef.current.sampleMs(running, nowMs),
      );
      elapsedMsRef.current = currentElapsed;

      if (!running || completedRef.current) {
        return currentElapsed;
      }

      if (currentElapsed >= totalMs) {
        if (edgeFillRef.current) {
          edgeFillRef.current.style.transform = 'scaleX(1)';
        }
        if (remainingSecTextRef.current) {
          remainingSecTextRef.current.textContent = '剩余 0s';
        }
        completedRef.current = true;
        activeClockRef.current.freeze(nowMs);
        onCueRef.current('complete', '请缓缓睁眼');
        onCompleteRef.current();
        return currentElapsed;
      }

      // Single clock source for visual countdown AND rhythmic breath audio (0ms drift)
      const beatIndex = Math.floor(currentElapsed / 1_000);
      const nextUi = computeDiscreteUi(currentElapsed, totalMs);
      const prevUi = lastUiRef.current;
      if (prevUi.breathPhase !== nextUi.breathPhase) {
        setBreathPhase(nextUi.breathPhase);
      }
      if (
        prevUi.phaseRemainingSec !== nextUi.phaseRemainingSec &&
        phaseSecTextRef.current
      ) {
        phaseSecTextRef.current.textContent = `${nextUi.phaseRemainingSec}s`;
      }
      if (
        prevUi.remainingSec !== nextUi.remainingSec &&
        remainingSecTextRef.current
      ) {
        remainingSecTextRef.current.textContent = `剩余 ${nextUi.remainingSec}s`;
      }
      lastUiRef.current = nextUi;

      if (beatIndex > lastBeatIndexRef.current) {
        lastBeatIndexRef.current = beatIndex;
        const remainingMs = totalMs - currentElapsed;
        const beatInCycle = beatIndex % CYCLE_BEATS;
        const isInhaleBeat = beatInCycle < INHALE_SEC;
        const isPhaseStart = beatInCycle === 0 || beatInCycle === INHALE_SEC;
        const freq = isInhaleBeat
          ? INHALE_BEAT_FREQS[beatInCycle]
          : EXHALE_BEAT_FREQS[beatInCycle - INHALE_SEC];

        if (isPhaseStart) {
          // Guard final 1.8s so end wake-up voice is never clipped
          if (remainingMs >= 1_800) {
            onBreathBeatRef.current?.(
              isInhaleBeat ? 'inhale' : 'exhale',
              freq,
              true,
              isInhaleBeat ? '吸气' : '呼气',
            );
          }
        } else if (remainingMs >= 600) {
          onBreathBeatRef.current?.(
            isInhaleBeat ? 'inhale' : 'exhale',
            freq,
            false,
          );
        }
      }

      return currentElapsed;
    };

    const tick = (now: number) => {
      const mode = stageModeRef.current;

      if (mode === 'intro') {
        activeClockRef.current.freeze(now);
        const morphElapsedMs = morphClockRef.current.sampleMs(!isPausedRef.current, now);
        const t = morphDurMsRef.current > 0 ? morphElapsedMs / morphDurMsRef.current : 1;
        applyIntroFrame(clamp01(t));
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      if (mode === 'outro') {
        activeClockRef.current.freeze(now);
        const morphElapsedMs = morphClockRef.current.sampleMs(!isPausedRef.current, now);
        const t = morphDurMsRef.current > 0 ? morphElapsedMs / morphDurMsRef.current : 1;
        applyOutroFrame(clamp01(t));
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const currentElapsed = advanceActiveLogic(now);
      if (!completedRef.current) {
        const innerDepth = sampleBreathCurve(currentElapsed);
        const midDepth = sampleBreathCurve(currentElapsed - OUTER_RING_LAG_MS);
        const auraDepth = sampleBreathCurve(currentElapsed - OUTER_AURA_LAG_MS);

        setRings({
          innerScale: INNER_BASE_SCALE + innerDepth * 0.3,
          innerOp: INNER_BASE_OP + innerDepth * 0.34,
          outerScale: OUTER_BASE_SCALE + midDepth * 0.32,
          outerOp: OUTER_BASE_OP + midDepth * 0.32,
          auraScale: AURA_BASE_SCALE + auraDepth * 0.34,
          auraOp: AURA_BASE_OP + auraDepth * 0.34,
        });

        if (edgeFillRef.current && now - lastEdgeUpdateMsRef.current >= 66) {
          lastEdgeUpdateMsRef.current = now;
          const progress = Math.min(1, Math.max(0, currentElapsed / totalMs));
          edgeFillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const heartbeatId = window.setInterval(() => {
      if (stageModeRef.current === 'active') {
        advanceActiveLogic(performance.now());
      }
    }, 250);

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearInterval(heartbeatId);
    };
  }, [
    totalMs,
    applyIntroFrame,
    applyOutroFrame,
    setFocalDot,
    setRings,
    setChrome,
  ]);

  const isInhale = breathPhase === 'inhale';

  return (
    <div className="tb-stage cr-stage" data-theme={theme} aria-live="polite">
      {/* Canonical muted-moss 24px Center Focal Dot at exact (50vw, 50vh) */}
      <div
        ref={focalDotRef}
        className="tb-focal-dot-layer tb-focal-dot-layer--dimmed"
        aria-hidden="true"
      >
        <span className="tb-focal-dot-halo" />
        <span className="tb-focal-dot-core">
          <span className="tb-focal-dot-pinpoint" />
        </span>
      </div>

      {/* Dual-layer organic muted-moss breathing halo locked to exact (50vw, 50vh) */}
      <div className="cr-breath-arena">
        <div className="cr-breath-morph">
          <div ref={outerAuraRef} className="cr-breath-aura" aria-hidden="true" />
          <div ref={outerRingRef} className="cr-breath-ring-outer" aria-hidden="true" />
          <div ref={innerRingRef} className="cr-breath-ring dimmed-ring" aria-hidden="true" />
          <div ref={breathCoreRef} className="cr-breath-core">
            <div className="cr-breath-label-stack">
              <span
                className={`cr-breath-label ${
                  isInhale ? 'cr-breath-label--active' : 'cr-breath-label--inactive'
                }`}
                aria-hidden={!isInhale}
              >
                吸气
              </span>
              <span
                className={`cr-breath-label ${
                  !isInhale ? 'cr-breath-label--active' : 'cr-breath-label--inactive'
                }`}
                aria-hidden={isInhale}
              >
                呼气
              </span>
            </div>
            <span ref={phaseSecTextRef} className="cr-breath-sec">
              {Math.ceil(INHALE_MS / 1_000)}s
            </span>
          </div>
        </div>
      </div>

      {/* Whisper-quiet 1-line cue + remaining time pinned cleanly at bottom */}
      <div ref={footerRef} className="cr-footer">
        <p className="cr-cue">轻闭双眼，跟随呼吸节拍放松 · 结束时轻声唤醒</p>
        <div className="cr-meta">
          {isPaused && <span>已暂停</span>}
          <span ref={remainingSecTextRef}>剩余 {durationSec}s</span>
        </div>
      </div>

      {/* Ultra-thin 2px bottom edge progress hairline */}
      <div ref={edgeWrapRef} className="cr-edge-progress" aria-hidden="true">
        <div ref={edgeFillRef} className="cr-edge-progress-fill" />
      </div>
    </div>
  );
};
