import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type {
  AudioCueType,
  ExerciseProps,
  ExerciseStageMode,
} from '../types/vision';
import { ExerciseWallClock, VOICE_TAIL_GUARD_SEC } from './exerciseClock';
import {
  clamp,
  easeFluidOut,
  easeOrganicBloom,
  easeSmoother,
  lerp,
  windowEase,
} from './morphMath';
import './trainersA.css';

type BlinkPhaseId = 'close' | 'squeeze' | 'open';

interface BlinkPhaseSpec {
  id: BlinkPhaseId;
  startSec: number;
  endSec: number;
  label: string;
  cue: AudioCueType;
  firstCycleVoice: string;
  repeatCycleVoice: string;
}

// 10.0s calm ophthalmic blink cycle (3.0s close + 2.5s squeeze + 4.5s open; aligns 40s = 4 full cycles)
const CYCLE_DURATION_SEC = 10.0;
const DEFAULT_MORPH_MS = 1800;

const BLINK_PHASES: readonly BlinkPhaseSpec[] = [
  {
    id: 'close',
    startSec: 0.0,
    endSec: 3.0,
    label: '轻闭双眼',
    cue: 'close',
    firstCycleVoice: '轻闭双眼',
    repeatCycleVoice: '闭眼',
  },
  {
    id: 'squeeze',
    startSec: 3.0,
    endSec: 5.5,
    label: '轻轻挤眼',
    cue: 'squeeze',
    firstCycleVoice: '轻轻挤眼',
    repeatCycleVoice: '挤眼',
  },
  {
    id: 'open',
    startSec: 5.5,
    endSec: 10.0,
    label: '缓缓睁眼',
    cue: 'open',
    firstCycleVoice: '缓缓睁眼',
    repeatCycleVoice: '睁眼',
  },
];

const RING_RADIUS = 114;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
const OUTER_HALO_REST_R = 98;
const INNER_HALO_REST_R = 75;
const OUTER_HALO_DOT_R = 16;
const INNER_HALO_DOT_R = 9;

// Anatomical eyelid Bezier control points (center y=130):
// Upper travels 85% downward (82 -> 153.4), lower rises 15% upward (166 -> 153.4).
const UPPER_OPEN_CTRL_Y = 82;
const LOWER_OPEN_CTRL_Y = 166;
const CLOSED_MEET_CTRL_Y = 153.4;

function getPhaseForCycleTime(cycleTime: number): BlinkPhaseSpec {
  if (cycleTime < 3.0) return BLINK_PHASES[0];
  if (cycleTime < 5.5) return BLINK_PHASES[1];
  return BLINK_PHASES[2];
}

export const BlinkExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
  stageMode = 'active',
  morphDurationMs = DEFAULT_MORPH_MS,
}) => {
  const safeDuration = Math.max(1, durationSec);
  const clipId = useId();

  const [phaseId, setPhaseId] = useState<BlinkPhaseId>('close');

  const onCueRef = useRef(onCue);
  const onCompleteRef = useRef(onComplete);
  onCueRef.current = onCue;
  onCompleteRef.current = onComplete;

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const stageModeRef = useRef<ExerciseStageMode>(stageMode);
  const morphDurationSecRef = useRef<number>(
    Math.max(0.25, morphDurationMs / 1000),
  );

  const activeClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const morphClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const elapsedRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);
  const lastPhaseKeyRef = useRef<string>('');
  const lastRemainingRef = useRef<number>(Math.ceil(safeDuration));
  const lastCycleRef = useRef<number>(1);
  const lastEdgeUpdateMsRef = useRef<number>(0);

  // Morph state refs
  const introProgressRef = useRef<number>(stageMode === 'intro' ? 0 : 1);
  const introSettleRemainingRef = useRef<number>(0);
  const lastOpennessRef = useRef<number>(1);
  const lastSqueezeRef = useRef<number>(0);
  const lastHaloScaleRef = useRef<number>(1);
  const outroStartOpennessRef = useRef<number>(1);
  const outroStartSqueezeRef = useRef<number>(0);
  const outroStartHaloScaleRef = useRef<number>(1);

  // Direct DOM refs for zero-jank 60/120/144Hz animation
  const focalDotRef = useRef<HTMLDivElement | null>(null);
  const focalPinpointRef = useRef<HTMLDivElement | null>(null);
  const cueWrapRef = useRef<HTMLDivElement | null>(null);
  const metaWrapRef = useRef<HTMLDivElement | null>(null);
  const cycleTextRef = useRef<HTMLElement | null>(null);
  const remainingTextRef = useRef<HTMLElement | null>(null);
  const edgeProgressRef = useRef<HTMLDivElement | null>(null);

  const progressGroupRef = useRef<SVGGElement | null>(null);
  const outerHaloRef = useRef<SVGCircleElement | null>(null);
  const innerHaloRef = useRef<SVGCircleElement | null>(null);
  const squeezeRingRef = useRef<SVGCircleElement | null>(null);
  const progressArcRef = useRef<SVGCircleElement | null>(null);
  const eyeGroupRef = useRef<SVGGElement | null>(null);
  const clipPathRef = useRef<SVGPathElement | null>(null);
  const upperLidRef = useRef<SVGPathElement | null>(null);
  const lowerLidRef = useRef<SVGPathElement | null>(null);
  const irisGroupRef = useRef<SVGGElement | null>(null);
  const squeezeGroupRef = useRef<SVGGElement | null>(null);
  const phaseLineFillRef = useRef<HTMLDivElement | null>(null);
  const edgeBarFillRef = useRef<HTMLDivElement | null>(null);

  const applyEyelidPaths = useCallback(
    (openness: number, squeeze: number, irisScale = 1) => {
      lastOpennessRef.current = openness;
      lastSqueezeRef.current = squeeze;

      const squeezeInset = squeeze * 4.2;
      const xLeft = 72 + squeezeInset;
      const xRight = 188 - squeezeInset;
      const midY = 130;

      const closedCtrlY = CLOSED_MEET_CTRL_Y - squeeze * 5.0;
      const upperCtrlY =
        closedCtrlY + (UPPER_OPEN_CTRL_Y - closedCtrlY) * openness;
      const lowerCtrlY =
        closedCtrlY + (LOWER_OPEN_CTRL_Y - closedCtrlY) * openness;

      const upperD = `M ${xLeft.toFixed(2)} ${midY} Q 130 ${upperCtrlY.toFixed(2)} ${xRight.toFixed(2)} ${midY}`;
      const lowerD = `M ${xLeft.toFixed(2)} ${midY} Q 130 ${lowerCtrlY.toFixed(2)} ${xRight.toFixed(2)} ${midY}`;
      const clipD = `M ${xLeft.toFixed(2)} ${midY} Q 130 ${upperCtrlY.toFixed(2)} ${xRight.toFixed(2)} ${midY} Q 130 ${lowerCtrlY.toFixed(2)} ${xLeft.toFixed(2)} ${midY} Z`;

      if (upperLidRef.current) {
        upperLidRef.current.setAttribute('d', upperD);
        upperLidRef.current.setAttribute(
          'stroke-width',
          (3.0 + squeeze * 1.35).toFixed(2),
        );
      }
      if (lowerLidRef.current) {
        lowerLidRef.current.setAttribute('d', lowerD);
        lowerLidRef.current.setAttribute(
          'stroke-width',
          (2.2 + squeeze * 0.85).toFixed(2),
        );
        lowerLidRef.current.setAttribute(
          'stroke-opacity',
          (0.32 + openness * 0.56 + squeeze * 0.34).toFixed(2),
        );
      }
      if (clipPathRef.current) {
        clipPathRef.current.setAttribute('d', clipD);
      }
      if (irisGroupRef.current) {
        irisGroupRef.current.setAttribute(
          'opacity',
          clamp(openness * 1.18, 0, 1).toFixed(3),
        );
        irisGroupRef.current.setAttribute(
          'transform',
          `translate(130 128) scale(${irisScale.toFixed(4)}) translate(-130 -128)`,
        );
      }
      if (squeezeGroupRef.current) {
        squeezeGroupRef.current.setAttribute(
          'opacity',
          (squeeze * 0.62).toFixed(3),
        );
      }
    },
    [],
  );

  const applyChrome = useCallback((opacity: number, shiftY: number) => {
    const cOp = clamp(opacity, 0, 1).toFixed(3);
    const y = shiftY.toFixed(2);
    if (cueWrapRef.current) {
      cueWrapRef.current.style.opacity = cOp;
      cueWrapRef.current.style.transform = `translate3d(-50%, ${y}px, 0)`;
    }
    if (metaWrapRef.current) {
      metaWrapRef.current.style.opacity = cOp;
      metaWrapRef.current.style.transform = `translate3d(-50%, ${y}px, 0)`;
    }
    if (edgeProgressRef.current) {
      edgeProgressRef.current.style.opacity = (
        clamp(opacity, 0, 1) * 0.65
      ).toFixed(3);
    }
  }, []);

  const applyFocalDot = useCallback(
    (scale: number, opacity: number, pinpointOpacity = 1) => {
      if (focalDotRef.current) {
        focalDotRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${scale.toFixed(4)})`;
        focalDotRef.current.style.opacity = clamp(opacity, 0, 1).toFixed(3);
      }
      if (focalPinpointRef.current) {
        focalPinpointRef.current.style.opacity = clamp(pinpointOpacity, 0, 1).toFixed(3);
      }
    },
    [],
  );

  /**
   * Intro choreography:
   * 0%–48%  Center 24px dot swells organically into the calm breathing circle
   * 30%–48% Delicate closed-eye curve emerges gently inside the expanded circle
   * 46%–90% Eyelids open smoothly (0 -> 1) revealing iris/pupil from center
   * 70%–100% Cue text & progress chrome float softly into place
   */
  const applyIntroFrame = useCallback(
    (t: number) => {
      // 1. Canonical center dot softens & hands off its mass to the blooming circle
      const dotDissolve = windowEase(t, 0.0, 0.34, easeSmoother);
      const dotScale = lerp(1, 1.46, dotDissolve);
      const dotOp = 1 - dotDissolve;
      const pinpointOp = 1 - windowEase(t, 0.0, 0.2, easeSmoother);
      applyFocalDot(dotScale, dotOp, pinpointOp);

      // 2. Circle blooms smoothly from dot radius -> full calm disk
      const innerBloom = windowEase(t, 0.02, 0.46, easeOrganicBloom);
      const outerBloom = windowEase(t, 0.04, 0.5, easeOrganicBloom);
      const innerR = lerp(INNER_HALO_DOT_R, INNER_HALO_REST_R, innerBloom);
      const outerR = lerp(OUTER_HALO_DOT_R, OUTER_HALO_REST_R, outerBloom);
      const innerOp = windowEase(t, 0.0, 0.22, easeFluidOut);
      const outerOp = windowEase(t, 0.02, 0.26, easeFluidOut) * 0.66;
      lastHaloScaleRef.current = 1;

      if (innerHaloRef.current) {
        innerHaloRef.current.setAttribute('r', innerR.toFixed(2));
        innerHaloRef.current.setAttribute('opacity', innerOp.toFixed(3));
        innerHaloRef.current.setAttribute('stroke-width', '1.25');
        innerHaloRef.current.setAttribute('stroke-opacity', (0.38 * innerOp).toFixed(3));
      }
      if (outerHaloRef.current) {
        outerHaloRef.current.setAttribute('r', outerR.toFixed(2));
        outerHaloRef.current.setAttribute('opacity', outerOp.toFixed(3));
      }
      if (squeezeRingRef.current) {
        squeezeRingRef.current.setAttribute('opacity', '0');
      }

      // 3. Outer session progress ring softly blooms around the circle
      const ringT = windowEase(t, 0.22, 0.58, easeFluidOut);
      if (progressGroupRef.current) {
        const ringScale = lerp(0.88, 1, ringT);
        progressGroupRef.current.setAttribute('opacity', ringT.toFixed(3));
        progressGroupRef.current.setAttribute(
          'transform',
          `translate(130 130) scale(${ringScale.toFixed(4)}) translate(-130 -130)`,
        );
      }
      if (progressArcRef.current) {
        progressArcRef.current.setAttribute(
          'stroke-dashoffset',
          RING_CIRCUMFERENCE.toFixed(2),
        );
      }

      // 4. Inside the expanded circle: closed eye curve appears first, THEN slowly opens!
      const lidAppear = windowEase(t, 0.3, 0.5, easeFluidOut);
      const lidSpreadX = lerp(0.7, 1, lidAppear);
      const openness = windowEase(t, 0.46, 0.9, easeSmoother);
      const irisScale = lerp(0.82, 1, windowEase(t, 0.48, 0.92, easeFluidOut));

      if (eyeGroupRef.current) {
        eyeGroupRef.current.setAttribute('opacity', lidAppear.toFixed(3));
        eyeGroupRef.current.setAttribute(
          'transform',
          `translate(130 130) scale(${lidSpreadX.toFixed(4)}, 1) translate(-130 -130)`,
        );
      }
      applyEyelidPaths(openness, 0, irisScale);

      // 5. Chrome floats in quietly
      const chromeT = windowEase(t, 0.68, 1.0, easeFluidOut);
      applyChrome(chromeT, (1 - chromeT) * 8);
      if (phaseLineFillRef.current) {
        phaseLineFillRef.current.style.transform = 'scaleX(0)';
      }
      if (edgeBarFillRef.current) {
        edgeBarFillRef.current.style.transform = 'scaleX(0)';
      }
    },
    [applyChrome, applyEyelidPaths, applyFocalDot],
  );

  /**
   * Outro choreography:
   * 0%–44%  Chrome fades; eye closes peacefully (openness -> 0) and closed lid melts away
   * 38%–94% Big circle contracts organically inward back into exact 24px Center Focal Dot
   */
  const applyOutroFrame = useCallback(
    (t: number, overallProgress: number) => {
      // 1. Chrome gently fades out first
      const chromeFade = 1 - windowEase(t, 0.0, 0.3, easeSmoother);
      applyChrome(chromeFade, (1 - chromeFade) * 6);

      // 2. Eyelids gently close from whatever state they were in, then melt away
      const closeT = windowEase(t, 0.0, 0.38, easeSmoother);
      const openness = lerp(outroStartOpennessRef.current, 0, closeT);
      const squeeze = lerp(outroStartSqueezeRef.current, 0, closeT);
      applyEyelidPaths(openness, squeeze, lerp(1, 0.88, closeT));

      const eyeFade = 1 - windowEase(t, 0.3, 0.5, easeSmoother);
      const eyeNarrowX = lerp(1, 0.72, 1 - eyeFade);
      if (eyeGroupRef.current) {
        eyeGroupRef.current.setAttribute('opacity', eyeFade.toFixed(3));
        eyeGroupRef.current.setAttribute(
          'transform',
          `translate(130 130) scale(${eyeNarrowX.toFixed(4)}, 1) translate(-130 -130)`,
        );
      }
      if (squeezeRingRef.current) {
        squeezeRingRef.current.setAttribute('opacity', (squeeze * 0.42).toFixed(3));
      }

      // 3. Outer progress ring retreats gently
      const ringFade = 1 - windowEase(t, 0.32, 0.62, easeSmoother);
      if (progressGroupRef.current) {
        const ringScale = lerp(0.9, 1, ringFade);
        progressGroupRef.current.setAttribute('opacity', ringFade.toFixed(3));
        progressGroupRef.current.setAttribute(
          'transform',
          `translate(130 130) scale(${ringScale.toFixed(4)}) translate(-130 -130)`,
        );
      }
      if (progressArcRef.current) {
        const dashOffset = RING_CIRCUMFERENCE * (1 - overallProgress);
        progressArcRef.current.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
      }

      // 4. Big circle smoothly gathers inward back to dot size
      const contractT = windowEase(t, 0.38, 0.92, easeSmoother);
      const startScale = outroStartHaloScaleRef.current;
      const innerR = lerp(INNER_HALO_REST_R * startScale, INNER_HALO_DOT_R, contractT);
      const outerR = lerp(OUTER_HALO_REST_R * startScale, OUTER_HALO_DOT_R, contractT);
      const circleFade = 1 - windowEase(t, 0.66, 0.94, easeSmoother);

      if (innerHaloRef.current) {
        innerHaloRef.current.setAttribute('r', innerR.toFixed(2));
        innerHaloRef.current.setAttribute('opacity', circleFade.toFixed(3));
        innerHaloRef.current.setAttribute('stroke-opacity', (0.38 * circleFade).toFixed(3));
      }
      if (outerHaloRef.current) {
        outerHaloRef.current.setAttribute('r', outerR.toFixed(2));
        outerHaloRef.current.setAttribute('opacity', (0.66 * circleFade).toFixed(3));
      }

      // 5. Canonical 24px Center Focal Dot condenses cleanly to scale(1), opacity(1)
      const dotCondense = windowEase(t, 0.58, 0.96, easeFluidOut);
      const dotScale = lerp(1.36, 1, dotCondense);
      const pinpointOp = windowEase(t, 0.72, 0.98, easeFluidOut);
      applyFocalDot(dotScale, dotCondense, pinpointOp);
    },
    [applyChrome, applyEyelidPaths, applyFocalDot],
  );

  const applyActiveGeometry = useCallback(
    (
      openness: number,
      squeeze: number,
      haloScale: number,
      overallProgress: number,
      phaseProgress: number,
    ) => {
      lastHaloScaleRef.current = haloScale;
      applyEyelidPaths(openness, squeeze, 1);

      if (eyeGroupRef.current) {
        eyeGroupRef.current.setAttribute('opacity', '1');
        eyeGroupRef.current.setAttribute('transform', '');
      }
      if (progressGroupRef.current) {
        progressGroupRef.current.setAttribute('opacity', '1');
        progressGroupRef.current.setAttribute('transform', '');
      }
      if (outerHaloRef.current) {
        outerHaloRef.current.setAttribute('r', (OUTER_HALO_REST_R * haloScale).toFixed(2));
        outerHaloRef.current.setAttribute(
          'opacity',
          (0.42 + haloScale * 0.24 + squeeze * 0.08).toFixed(3),
        );
      }
      if (innerHaloRef.current) {
        innerHaloRef.current.setAttribute('r', (INNER_HALO_REST_R * haloScale).toFixed(2));
        innerHaloRef.current.setAttribute('opacity', '1');
        innerHaloRef.current.setAttribute(
          'stroke-width',
          (1.25 + squeeze * 1.0).toFixed(2),
        );
        innerHaloRef.current.setAttribute(
          'stroke-opacity',
          (0.38 + squeeze * 0.36).toFixed(2),
        );
      }
      if (squeezeRingRef.current) {
        squeezeRingRef.current.setAttribute('r', (84 - squeeze * 14).toFixed(2));
        squeezeRingRef.current.setAttribute('opacity', (squeeze * 0.48).toFixed(3));
        squeezeRingRef.current.setAttribute(
          'stroke-width',
          (1.2 + squeeze * 1.3).toFixed(2),
        );
      }
      if (progressArcRef.current) {
        const dashOffset = RING_CIRCUMFERENCE * (1 - overallProgress);
        progressArcRef.current.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
      }
      if (phaseLineFillRef.current) {
        phaseLineFillRef.current.style.transform = `scaleX(${phaseProgress.toFixed(4)})`;
      }
      if (edgeBarFillRef.current) {
        edgeBarFillRef.current.style.transform = `scaleX(${overallProgress.toFixed(4)})`;
      }
    },
    [applyEyelidPaths],
  );

  // Synchronize stageMode transitions before paint (zero 1-frame flash)
  useLayoutEffect(() => {
    const prevMode = stageModeRef.current;
    stageModeRef.current = stageMode;
    morphDurationSecRef.current = Math.max(0.25, morphDurationMs / 1000);

    if (stageMode === 'intro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      introProgressRef.current = 0;
      introSettleRemainingRef.current = 0;
      applyIntroFrame(0);
    } else if (stageMode === 'outro' && prevMode !== 'outro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      introSettleRemainingRef.current = 0;
      outroStartOpennessRef.current = lastOpennessRef.current;
      outroStartSqueezeRef.current = lastSqueezeRef.current;
      outroStartHaloScaleRef.current = lastHaloScaleRef.current;
    } else if (stageMode === 'active') {
      morphClockRef.current.freeze();
      if (prevMode === 'intro' && introProgressRef.current < 0.995) {
        // Smoothly finish remaining intro tail instead of hard snapping
        introSettleRemainingRef.current = 1;
      } else {
        introSettleRemainingRef.current = 0;
        applyFocalDot(1, 0, 0);
        applyChrome(1, 0);
        applyActiveGeometry(1, 0, 1, clamp(elapsedRef.current / safeDuration, 0, 1), 0);
      }
    }
  }, [
    stageMode,
    morphDurationMs,
    safeDuration,
    applyIntroFrame,
    applyFocalDot,
    applyChrome,
    applyActiveGeometry,
  ]);

  useEffect(() => {
    const dur = Math.max(1, durationSec);
    activeClockRef.current.reset(0);
    morphClockRef.current.reset(0);
    elapsedRef.current = 0;
    completedRef.current = false;
    lastPhaseKeyRef.current = '';
    lastCycleRef.current = 1;
    lastRemainingRef.current = Math.ceil(dur);
    lastEdgeUpdateMsRef.current = 0;
    setPhaseId('close');
    if (cycleTextRef.current) {
      cycleTextRef.current.textContent = '1';
    }
    if (remainingTextRef.current) {
      remainingTextRef.current.textContent = `${Math.ceil(dur)}s`;
    }
  }, [durationSec]);

  useEffect(() => {
    let rafId = 0;

    const applyActiveFrame = (elapsed: number, nowMs: number) => {
      const clampedElapsed = clamp(elapsed, 0, safeDuration);
      const cycleTime = clampedElapsed % CYCLE_DURATION_SEC;
      const phase = getPhaseForCycleTime(cycleTime);
      const phaseDuration = phase.endSec - phase.startSec;
      const phaseProgress = clamp((cycleTime - phase.startSec) / phaseDuration, 0, 1);

      let openness = 1;
      let squeeze = 0;
      let haloScale = 1;

      if (phase.id === 'close') {
        // Smooth unhurried eyelid closure aligned with calm 0ms-latency voice (0.10s -> 2.15s)
        const closeT = easeSmoother(clamp((cycleTime - 0.1) / 2.05, 0, 1));
        openness = 1 - closeT;
        squeeze = 0;
        haloScale = 1.0 - closeT * 0.09;
      } else if (phase.id === 'squeeze') {
        openness = 0;
        squeeze = Math.sin(phaseProgress * Math.PI);
        haloScale = 0.91 - squeeze * 0.07;
      } else {
        // Gentle unhurried opening (5.60s -> 7.90s) followed by calm open rest
        const openT = easeSmoother(clamp((cycleTime - 5.6) / 2.3, 0, 1));
        openness = openT;
        squeeze = 0;
        const calmBreath = Math.sin(phaseProgress * Math.PI) * 0.045;
        haloScale = 0.91 + openT * 0.09 + calmBreath;
      }

      const overallProgress = clamp(clampedElapsed / safeDuration, 0, 1);
      applyActiveGeometry(
        openness,
        squeeze,
        haloScale,
        overallProgress,
        phaseProgress,
      );
      if (edgeBarFillRef.current && nowMs - lastEdgeUpdateMsRef.current >= 66) {
        lastEdgeUpdateMsRef.current = nowMs;
        edgeBarFillRef.current.style.transform = `scaleX(${overallProgress.toFixed(4)})`;
      }
    };

    const advanceActiveLogic = (nowMs: number): number => {
      const running =
        stageModeRef.current === 'active' &&
        !isPausedRef.current &&
        !completedRef.current;
      const currentElapsed = activeClockRef.current.sampleSec(running, nowMs);
      elapsedRef.current = Math.min(safeDuration, currentElapsed);

      if (!running || completedRef.current) {
        return elapsedRef.current;
      }

      if (elapsedRef.current >= safeDuration) {
        if (edgeBarFillRef.current) {
          edgeBarFillRef.current.style.transform = 'scaleX(1)';
        }
        if (lastRemainingRef.current !== 0) {
          lastRemainingRef.current = 0;
          if (remainingTextRef.current) {
            remainingTextRef.current.textContent = '0s';
          }
        }
        completedRef.current = true;
        activeClockRef.current.freeze(nowMs);
        onCompleteRef.current();
        return safeDuration;
      }

      const remainingTimeSec = safeDuration - elapsedRef.current;
      const cycleIdx = Math.floor(elapsedRef.current / CYCLE_DURATION_SEC) + 1;
      const cycleTime = elapsedRef.current % CYCLE_DURATION_SEC;
      const phase = getPhaseForCycleTime(cycleTime);
      const phaseKey = `${cycleIdx}:${phase.id}`;

      if (lastPhaseKeyRef.current !== phaseKey) {
        lastPhaseKeyRef.current = phaseKey;
        setPhaseId(phase.id);
        if (remainingTimeSec >= VOICE_TAIL_GUARD_SEC) {
          const spoken =
            cycleIdx === 1 ? phase.firstCycleVoice : phase.repeatCycleVoice;
          onCueRef.current(phase.cue, spoken);
        }
      }

      if (lastCycleRef.current !== cycleIdx) {
        lastCycleRef.current = cycleIdx;
        if (cycleTextRef.current) {
          cycleTextRef.current.textContent = String(cycleIdx);
        }
      }

      const nextRemaining = Math.max(0, Math.ceil(remainingTimeSec));
      if (lastRemainingRef.current !== nextRemaining) {
        lastRemainingRef.current = nextRemaining;
        if (remainingTextRef.current) {
          remainingTextRef.current.textContent = `${nextRemaining}s`;
        }
      }

      return elapsedRef.current;
    };

    if (stageModeRef.current === 'intro') {
      applyIntroFrame(0);
    } else if (stageModeRef.current === 'active') {
      applyFocalDot(1, 0, 0);
      applyChrome(1, 0);
      applyActiveFrame(elapsedRef.current, performance.now());
    }

    const tick = (now: number) => {
      const mode = stageModeRef.current;
      const morphDur = morphDurationSecRef.current;

      if (mode === 'intro') {
        activeClockRef.current.freeze(now);
        const morphElapsed = morphClockRef.current.sampleSec(!isPausedRef.current, now);
        const t = clamp(morphElapsed / morphDur, 0, 1);
        introProgressRef.current = t;
        applyIntroFrame(t);
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (mode === 'outro') {
        activeClockRef.current.freeze(now);
        const morphElapsed = morphClockRef.current.sampleSec(!isPausedRef.current, now);
        const t = clamp(morphElapsed / morphDur, 0, 1);
        const overallProgress = clamp(elapsedRef.current / safeDuration, 0, 1);
        applyOutroFrame(t, overallProgress);
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (introSettleRemainingRef.current > 0) {
        introProgressRef.current = Math.min(1, introProgressRef.current + 0.08);
        applyIntroFrame(introProgressRef.current);
        if (introProgressRef.current >= 0.999) {
          introSettleRemainingRef.current = 0;
          applyFocalDot(1, 0, 0);
          applyChrome(1, 0);
        }
      }

      const currentElapsed = advanceActiveLogic(now);
      if (introSettleRemainingRef.current === 0) {
        applyActiveFrame(currentElapsed, now);
      }

      rafId = requestAnimationFrame(tick);
    };

    // 250ms background heartbeat keeps cues & completion wall-clock accurate even when occluded
    const heartbeatId = window.setInterval(() => {
      if (stageModeRef.current === 'active') {
        advanceActiveLogic(performance.now());
      }
    }, 250);

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearInterval(heartbeatId);
    };
  }, [
    safeDuration,
    applyIntroFrame,
    applyOutroFrame,
    applyActiveGeometry,
    applyFocalDot,
    applyChrome,
  ]);

  const totalCycles = Math.max(1, Math.ceil(safeDuration / CYCLE_DURATION_SEC));

  return (
    <div
      className="ta-fullscreen ta-blink-root"
      data-theme={theme}
      aria-label="深度完整眨眼训练"
    >
      {/* Canonical 24px Center Focal Dot for seamless dot-to-circle-to-eye handoff */}
      <div ref={focalDotRef} className="ta-focal-dot" aria-hidden="true">
        <div className="ta-focal-halo" />
        <div className="ta-focal-core">
          <div ref={focalPinpointRef} className="ta-focal-pinpoint" />
        </div>
      </div>

      <div className="ta-blink-visual" aria-hidden="true">
        <svg className="ta-blink-svg" viewBox="0 0 260 260" role="presentation">
          <defs>
            <clipPath id={clipId}>
              <path
                ref={clipPathRef}
                d="M 72 130 Q 130 82 188 130 Q 130 166 72 130 Z"
              />
            </clipPath>
          </defs>

          {/* Outer calm session progress ring */}
          <g ref={progressGroupRef}>
            <circle
              cx="130"
              cy="130"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--border-muted)"
              strokeWidth="3"
              opacity="0.55"
            />
            <circle
              ref={progressArcRef}
              cx="130"
              cy="130"
              r={RING_RADIUS}
              fill="none"
              stroke="var(--target-primary)"
              strokeWidth="3.5"
              strokeLinecap="round"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={RING_CIRCUMFERENCE}
              transform="rotate(-90 130 130)"
            />
          </g>

          {/* Serene breathing halos (expand directly from dot radius) */}
          <circle
            ref={outerHaloRef}
            cx="130"
            cy="130"
            r={OUTER_HALO_REST_R}
            fill="var(--target-glow)"
            opacity="0.66"
          />
          <circle
            ref={innerHaloRef}
            cx="130"
            cy="130"
            r={INNER_HALO_REST_R}
            fill="var(--highlight)"
            stroke="var(--target-primary)"
            strokeOpacity="0.38"
            strokeWidth="1.25"
          />

          {/* Smooth concentric inward squeeze ring */}
          <circle
            ref={squeezeRingRef}
            cx="130"
            cy="130"
            r="84"
            fill="none"
            stroke="var(--accent)"
            strokeWidth="1.2"
            opacity="0"
          />

          {/* Eye contour + iris group (emerges closed inside the circle, then opens softly) */}
          <g ref={eyeGroupRef}>
            <g clipPath={`url(#${clipId})`}>
              <rect
                x="62"
                y="82"
                width="136"
                height="92"
                fill="var(--bg-card)"
                opacity="0.94"
              />
              <g ref={irisGroupRef} opacity="1">
                <circle
                  cx="130"
                  cy="128"
                  r="20"
                  fill="var(--target-primary)"
                  opacity="0.26"
                />
                <circle
                  cx="130"
                  cy="128"
                  r="13"
                  fill="var(--target-primary)"
                  opacity="0.78"
                />
                <circle cx="130" cy="128" r="6.5" fill="var(--accent)" />
                <circle
                  cx="124.5"
                  cy="122.5"
                  r="2.8"
                  fill="var(--bg-card)"
                  opacity="0.88"
                />
              </g>
            </g>

            {/* Anatomically natural eyelid curves (85% upper / 15% lower travel) */}
            <path
              ref={lowerLidRef}
              d="M 72 130 Q 130 166 188 130"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeOpacity="0.85"
            />
            <path
              ref={upperLidRef}
              d="M 72 130 Q 130 82 188 130"
              fill="none"
              stroke="var(--accent)"
              strokeWidth="3.0"
              strokeLinecap="round"
            />

            {/* Subtle unified-palette squeeze corner accents */}
            <g
              ref={squeezeGroupRef}
              opacity="0"
              stroke="var(--accent)"
              strokeWidth="1.8"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M 60 124 Q 66 130 60 136" />
              <path d="M 200 124 Q 194 130 200 136" />
              <path d="M 114 152 Q 130 158 146 152" />
            </g>
          </g>
        </svg>
      </div>

      <div ref={cueWrapRef} className="ta-blink-cue" role="status" aria-live="polite">
        <div className="ta-blink-title-stack">
          {BLINK_PHASES.map((phase) => (
            <h3
              key={phase.id}
              className={`ta-blink-title ${phase.id === phaseId ? 'is-visible' : ''}`}
              aria-hidden={phase.id !== phaseId}
            >
              {phase.label}
            </h3>
          ))}
        </div>
        <div className="ta-blink-phase-line" aria-hidden="true">
          <div ref={phaseLineFillRef} className="ta-blink-phase-line-fill" />
        </div>
      </div>

      <div ref={metaWrapRef} className="ta-bottom-meta tabular-nums">
        <span>
          第 <strong ref={cycleTextRef}>1</strong> / {totalCycles} 轮
        </span>
        <span className="ta-meta-sep" aria-hidden="true">
          ·
        </span>
        <span>
          剩余 <strong ref={remainingTextRef}>{Math.ceil(safeDuration)}s</strong>
        </span>
      </div>

      <div ref={edgeProgressRef} className="ta-edge-progress" aria-hidden="true">
        <div ref={edgeBarFillRef} className="ta-edge-progress-fill" />
      </div>
    </div>
  );
};
