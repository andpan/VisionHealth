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
  clamp,
  easeFluidOut,
  easeOrganicBloom,
  easeSmoother,
  lerp,
  remap01,
  windowEase,
} from './morphMath';
import './trainersA.css';

interface SaccadeAnchor {
  id: number;
  label: string;
  ox: number;
  oy: number;
}

interface Point {
  x: number;
  y: number;
}

interface OpticalField {
  width: number;
  height: number;
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

// 2.0s per saccade anchor aligns 40s = 20 clean transitions
const STEP_DURATION_SEC = 2.0;
const GLIDE_DURATION_SEC = 0.32;
const HINT_FADE_SEC = 4.0;
const DEFAULT_MORPH_MS = 1800;
const HOLD_RING_RADIUS = 21;
const HOLD_RING_CIRCUMFERENCE = 2 * Math.PI * HOLD_RING_RADIUS;

const SACCADE_ANCHORS: readonly SaccadeAnchor[] = [
  { id: 0, label: '正上', ox: 0, oy: -1 },
  { id: 1, label: '右上', ox: 1, oy: -1 },
  { id: 2, label: '正右', ox: 1, oy: 0 },
  { id: 3, label: '右下', ox: 1, oy: 1 },
  { id: 4, label: '正下', ox: 0, oy: 1 },
  { id: 5, label: '左下', ox: -1, oy: 1 },
  { id: 6, label: '正左', ox: -1, oy: 0 },
  { id: 7, label: '左上', ox: -1, oy: -1 },
];

const JUMP_SEQUENCE: readonly number[] = [
  7, 3, 0, 4, 1, 5, 2, 6, 3, 7, 4, 0, 5, 1, 6, 2,
];

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

function easeStandardMaterial(x: number): number {
  const clamped = clamp(x, 0, 1);
  if (clamped <= 0) return 0;
  if (clamped >= 1) return 1;

  const x1 = 0.4;
  const x2 = 0.2;
  let t = clamped;
  for (let i = 0; i < 6; i++) {
    const mt = 1 - t;
    const bx = 3 * mt * mt * t * x1 + 3 * mt * t * t * x2 + t * t * t;
    const dx =
      3 * mt * mt * x1 + 6 * mt * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    t = clamp(t - (bx - clamped) / dx, 0, 1);
  }
  const mt = 1 - t;
  return 3 * mt * t * t + t * t * t;
}

function computeOpticalField(width: number, height: number): OpticalField {
  const rawW =
    width < 640
      ? Math.max(200, width - 76)
      : Math.min(width - 128, Math.max(520, width * 0.82));
  const fieldH = Math.max(
    180,
    Math.min(height - 176, Math.max(340, height * 0.74)),
  );
  // Ultrawide aspect guardrail keeps ocular saccade angle inside safe ergonomic envelope
  const fieldW = Math.max(200, Math.min(rawW, fieldH * 2.1));

  return {
    width,
    height,
    cx: width / 2,
    cy: height / 2,
    halfW: fieldW / 2,
    halfH: fieldH / 2,
  };
}

function getAnchorPoint(anchorId: number, field: OpticalField): Point {
  const anchor = SACCADE_ANCHORS[anchorId];
  return {
    x: field.cx + anchor.ox * field.halfW,
    y: field.cy + anchor.oy * field.halfH,
  };
}

function evalQuadBezier(p0: Point, pc: Point, p1: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * pc.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * pc.y + t * t * p1.y,
  };
}

function computeArcControl(p0: Point, p1: Point, flipSign: number): Point {
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const dist = Math.hypot(dx, dy) || 1;
  const nx = -dy / dist;
  const ny = dx / dist;
  const arcLift = Math.min(22, dist * 0.036) * flipSign;
  return {
    x: (p0.x + p1.x) * 0.5 + nx * arcLift,
    y: (p0.y + p1.y) * 0.5 + ny * arcLift,
  };
}

export const SaccadeExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
  stageMode = 'active',
  morphDurationMs = DEFAULT_MORPH_MS,
}) => {
  const safeDuration = Math.max(1, durationSec);

  const [stepIndex, setStepIndex] = useState<number>(0);
  const [introArrived, setIntroArrived] = useState<boolean>(stageMode !== 'intro');
  const [field, setField] = useState<OpticalField>(() =>
    computeOpticalField(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 800,
    ),
  );

  // DOM refs for zero-redraw GPU compositor animations
  const stageRef = useRef<HTMLDivElement | null>(null);
  const guideSvgRef = useRef<SVGSVGElement | null>(null);
  const guideLinesGroupRef = useRef<SVGGElement | null>(null);
  const crossRef = useRef<HTMLDivElement | null>(null);
  const gliderRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const metaRef = useRef<HTMLDivElement | null>(null);
  const remainingTextRef = useRef<HTMLElement | null>(null);
  const edgeProgressRef = useRef<HTMLDivElement | null>(null);
  const edgeBarFillRef = useRef<HTMLDivElement | null>(null);

  const anchorElRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pulse1Refs = useRef<Array<SVGCircleElement | null>>([]);
  const pulse2Refs = useRef<Array<SVGCircleElement | null>>([]);
  const holdArcRefs = useRef<Array<SVGCircleElement | null>>([]);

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

  const fieldRef = useRef<OpticalField>(field);
  const activeClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const morphClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const elapsedRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);
  const lastStepFiredRef = useRef<number>(-1);
  const hintHiddenRef = useRef<boolean>(false);
  const lastRemainingRef = useRef<number>(Math.ceil(safeDuration));
  const lastEdgeUpdateMsRef = useRef<number>(0);

  // Lifecycle morph refs
  const introProgressRef = useRef<number>(stageMode === 'intro' ? 0 : 1);
  const hadIntroRef = useRef<boolean>(stageMode === 'intro');
  const introArrivedRef = useRef<boolean>(stageMode !== 'intro');
  const currentGliderPtRef = useRef<Point>({ x: field.cx, y: field.cy });
  const outroFromPtRef = useRef<Point>(getAnchorPoint(JUMP_SEQUENCE[0], field));

  const applyAnchorRadial = useCallback(
    (f: OpticalField, progress: number, staggerSpread = 0) => {
      for (let i = 0; i < SACCADE_ANCHORS.length; i++) {
        const el = anchorElRefs.current[i];
        if (!el) continue;
        const a = SACCADE_ANCHORS[i];
        // Gentle radial wave around the 8 anchors (first target blooms slightly earlier)
        const orderIndex = (i + 1) % SACCADE_ANCHORS.length;
        const delay = staggerSpread * (orderIndex / (SACCADE_ANCHORS.length - 1));
        const localT =
          staggerSpread > 0
            ? remap01(progress, delay, Math.min(1, delay + (1 - staggerSpread)))
            : clamp(progress, 0, 1);

        const posEase = easeOrganicBloom(localT);
        const opEase = easeFluidOut(clamp(localT * 1.35, 0, 1));
        const radial = lerp(0.1, 1.0, posEase);
        const scale = lerp(0.26, 1.0, posEase);

        const x = f.cx + a.ox * f.halfW * radial;
        const y = f.cy + a.oy * f.halfH * radial;
        el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(4)})`;
        el.style.opacity = clamp(opEase, 0, 1).toFixed(3);
      }
    },
    [],
  );

  const applyGuideLines = useCallback(
    (f: OpticalField, extent: number, opacity: number) => {
      if (guideSvgRef.current) {
        guideSvgRef.current.style.opacity = clamp(opacity, 0, 1).toFixed(3);
      }
      if (guideLinesGroupRef.current) {
        const s = clamp(extent, 0.001, 1);
        guideLinesGroupRef.current.setAttribute(
          'transform',
          `translate(${f.cx.toFixed(2)} ${f.cy.toFixed(2)}) scale(${s.toFixed(4)}) translate(${(-f.cx).toFixed(2)} ${(-f.cy).toFixed(2)})`,
        );
      }
    },
    [],
  );

  const applyGlider = useCallback((pt: Point, scale: number, opacity: number) => {
    currentGliderPtRef.current = pt;
    if (!gliderRef.current) return;
    gliderRef.current.style.transform = `translate3d(${pt.x.toFixed(2)}px, ${pt.y.toFixed(2)}px, 0) translate(-50%, -50%) scale(${scale.toFixed(4)})`;
    gliderRef.current.style.opacity = clamp(opacity, 0, 1).toFixed(3);
  }, []);

  const applyChromeOpacity = useCallback(
    (crossOp: number, metaOp: number, edgeOp: number, metaShiftY = 0) => {
      if (crossRef.current) {
        crossRef.current.style.opacity = (clamp(crossOp, 0, 1) * 0.5).toFixed(3);
      }
      if (metaRef.current) {
        metaRef.current.style.opacity = clamp(metaOp, 0, 1).toFixed(3);
        metaRef.current.style.transform = `translate3d(-50%, ${metaShiftY.toFixed(2)}px, 0)`;
      }
      if (edgeProgressRef.current) {
        edgeProgressRef.current.style.opacity = (clamp(edgeOp, 0, 1) * 0.65).toFixed(3);
      }
    },
    [],
  );

  // Sync stageMode transitions synchronously before paint (zero 1-frame flash)
  useLayoutEffect(() => {
    const prevMode = stageModeRef.current;
    stageModeRef.current = stageMode;
    morphDurationSecRef.current = Math.max(0.25, morphDurationMs / 1000);

    const f = fieldRef.current;

    if (stageMode === 'intro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      hadIntroRef.current = true;
      introProgressRef.current = 0;
      introArrivedRef.current = false;
      setIntroArrived(false);
      applyAnchorRadial(f, 0, 0);
      applyGuideLines(f, 0.001, 0);
      applyChromeOpacity(0, 0, 0, 8);
      applyGlider({ x: f.cx, y: f.cy }, 1, 1);
      if (hintRef.current) {
        hintRef.current.classList.add('is-hidden');
      }
    } else if (stageMode === 'outro' && prevMode !== 'outro') {
      activeClockRef.current.freeze();
      morphClockRef.current.reset(0);
      if (prevMode === 'intro' && !introArrivedRef.current) {
        outroFromPtRef.current = { ...currentGliderPtRef.current };
      } else {
        const currentStep = Math.floor(elapsedRef.current / STEP_DURATION_SEC);
        const activeId = JUMP_SEQUENCE[currentStep % JUMP_SEQUENCE.length];
        outroFromPtRef.current = getAnchorPoint(activeId, f);
      }
      applyGlider(outroFromPtRef.current, 1, 1);
      if (hintRef.current) {
        hintRef.current.classList.add('is-hidden');
      }
    } else if (stageMode === 'active') {
      morphClockRef.current.freeze();
      introArrivedRef.current = true;
      setIntroArrived(true);
      applyAnchorRadial(f, 1, 0);
      applyGuideLines(f, 1, 1);
      applyChromeOpacity(1, 1, 1, 0);
      applyGlider({ x: f.cx, y: f.cy }, 0.7, 0);
      if (hintRef.current && !hintHiddenRef.current) {
        hintRef.current.classList.remove('is-hidden');
      }
    }
  }, [
    stageMode,
    morphDurationMs,
    applyAnchorRadial,
    applyGuideLines,
    applyChromeOpacity,
    applyGlider,
  ]);

  // Untransformed layout measurement via ResizeObserver
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateSize = () => {
      const width = Math.max(
        240,
        Math.floor(stage.clientWidth || window.innerWidth),
      );
      const height = Math.max(
        240,
        Math.floor(stage.clientHeight || window.innerHeight),
      );

      const nextField = computeOpticalField(width, height);
      fieldRef.current = nextField;
      setField(nextField);

      if (stageModeRef.current === 'active') {
        applyAnchorRadial(nextField, 1, 0);
        applyGuideLines(nextField, 1, 1);
      } else if (stageModeRef.current === 'intro' && introProgressRef.current < 0.05) {
        applyAnchorRadial(nextField, 0, 0);
        applyGuideLines(nextField, 0.001, 0);
        applyGlider({ x: nextField.cx, y: nextField.cy }, 1, 1);
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [applyAnchorRadial, applyGuideLines, applyGlider]);

  useEffect(() => {
    const dur = Math.max(1, durationSec);
    activeClockRef.current.reset(0);
    morphClockRef.current.reset(0);
    elapsedRef.current = 0;
    completedRef.current = false;
    lastStepFiredRef.current = -1;
    hintHiddenRef.current = false;
    lastRemainingRef.current = Math.ceil(dur);
    lastEdgeUpdateMsRef.current = 0;
    setStepIndex(0);
    if (remainingTextRef.current) {
      remainingTextRef.current.textContent = `${Math.ceil(dur)}s`;
    }
    if (hintRef.current) {
      hintRef.current.classList.toggle('is-hidden', stageModeRef.current !== 'active');
    }
  }, [durationSec]);

  // GPU-composited 60/120/144Hz loop + 250ms background heartbeat
  useEffect(() => {
    let rafId = 0;

    const advanceActiveLogic = (nowMs: number): number => {
      const running =
        stageModeRef.current === 'active' &&
        !isPausedRef.current &&
        !completedRef.current;
      const currentElapsed = Math.min(
        safeDuration,
        activeClockRef.current.sampleSec(running, nowMs),
      );
      elapsedRef.current = currentElapsed;

      if (!running || completedRef.current) {
        return currentElapsed;
      }

      if (!hintHiddenRef.current && currentElapsed >= HINT_FADE_SEC) {
        hintHiddenRef.current = true;
        if (hintRef.current) {
          hintRef.current.classList.add('is-hidden');
        }
      }

      if (currentElapsed >= safeDuration) {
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

      const currentStep = Math.floor(currentElapsed / STEP_DURATION_SEC);
      if (currentStep !== lastStepFiredRef.current) {
        lastStepFiredRef.current = currentStep;
        setStepIndex(currentStep);
        onCueRef.current('tick');
      }

      const nextRemaining = Math.max(0, Math.ceil(safeDuration - currentElapsed));
      if (lastRemainingRef.current !== nextRemaining) {
        lastRemainingRef.current = nextRemaining;
        if (remainingTextRef.current) {
          remainingTextRef.current.textContent = `${nextRemaining}s`;
        }
      }

      return currentElapsed;
    };

    const tick = (now: number) => {
      const mode = stageModeRef.current;
      const f = fieldRef.current;
      const morphDur = morphDurationSecRef.current;

      // 1. INTRO: Center dot radiates 4 guide lines + 8 anchors outward -> dot glides seamlessly to Anchor #1 & hands off
      if (mode === 'intro') {
        activeClockRef.current.freeze(now);
        const morphElapsed = morphClockRef.current.sampleSec(!isPausedRef.current, now);
        const t = clamp(morphElapsed / morphDur, 0, 1);
        introProgressRef.current = t;

        const linesExtent = windowEase(t, 0.04, 0.54, easeFluidOut);
        const linesOp = windowEase(t, 0.02, 0.36, easeFluidOut);
        applyGuideLines(f, linesExtent, linesOp);

        const anchorsProgress = remap01(t, 0.04, 0.58);
        applyAnchorRadial(f, anchorsProgress, 0.14);

        const crossOp = windowEase(t, 0.42, 0.72, easeFluidOut);
        const metaT = windowEase(t, 0.62, 0.98, easeFluidOut);
        applyChromeOpacity(crossOp, metaT, metaT, (1 - metaT) * 8);

        const glideRaw = remap01(t, 0.52, 0.94);
        const firstAnchorPt = getAnchorPoint(JUMP_SEQUENCE[0], f);
        if (glideRaw <= 0) {
          const prePulse = 1 + 0.04 * Math.sin(remap01(t, 0, 0.52) * Math.PI);
          applyGlider({ x: f.cx, y: f.cy }, prePulse, 1);
        } else {
          const e = easeSmoother(glideRaw);
          const p0 = { x: f.cx, y: f.cy };
          const pc = computeArcControl(p0, firstAnchorPt, 1);
          const pt = evalQuadBezier(p0, pc, firstAnchorPt, e);

          if (!introArrivedRef.current && glideRaw >= 0.86) {
            introArrivedRef.current = true;
            setIntroArrived(true);
          }

          const handoffFade = 1 - windowEase(t, 0.92, 1.0, easeSmoother);
          applyGlider(pt, 1, handoffFade);
        }

        rafId = requestAnimationFrame(tick);
        return;
      }

      // 2. OUTRO: Active target core detaches & glides back to (cx, cy) while 8 anchors & guide lines gather home
      if (mode === 'outro') {
        activeClockRef.current.freeze(now);
        const morphElapsed = morphClockRef.current.sampleSec(!isPausedRef.current, now);
        const t = clamp(morphElapsed / morphDur, 0, 1);

        const metaFade = 1 - windowEase(t, 0.0, 0.32, easeSmoother);
        const crossFade = 1 - windowEase(t, 0.2, 0.62, easeSmoother);
        applyChromeOpacity(crossFade, metaFade, metaFade, (1 - metaFade) * 6);

        const retract = 1 - windowEase(t, 0.22, 0.92, easeSmoother);
        applyAnchorRadial(f, retract, 0);
        applyGuideLines(f, Math.max(0.001, retract), retract);

        const fromPt = outroFromPtRef.current;
        const centerPt = { x: f.cx, y: f.cy };
        const glideT = windowEase(t, 0.04, 0.74, easeSmoother);
        const pc = computeArcControl(fromPt, centerPt, -1);
        const pt = evalQuadBezier(fromPt, pc, centerPt, glideT);
        applyGlider(pt, 1, 1);

        rafId = requestAnimationFrame(tick);
        return;
      }

      // 3. ACTIVE TRAINING
      const currentElapsed = advanceActiveLogic(now);
      if (!completedRef.current && !isPausedRef.current) {
        const currentStep = Math.floor(currentElapsed / STEP_DURATION_SEC);
        const activeId = JUMP_SEQUENCE[currentStep % JUMP_SEQUENCE.length];
        const stepTime = currentElapsed % STEP_DURATION_SEC;
        const stepProgress = clamp(stepTime / STEP_DURATION_SEC, 0, 1);

        const pulseStart = currentStep === 0 && hadIntroRef.current ? 0 : 0.09;
        const p1Raw = clamp((stepTime - pulseStart) / 0.96, 0, 1);
        const p1Ease = easeOutCubic(p1Raw);
        const p2Raw = clamp((stepTime - pulseStart - 0.26) / 0.98, 0, 1);
        const p2Ease = easeOutCubic(p2Raw);

        const p1El = pulse1Refs.current[activeId];
        if (p1El) {
          p1El.setAttribute('r', (14 + p1Ease * 21).toFixed(2));
          p1El.setAttribute(
            'opacity',
            (p1Raw > 0 ? (1 - p1Ease) * 0.58 : 0).toFixed(3),
          );
        }

        const p2El = pulse2Refs.current[activeId];
        if (p2El) {
          p2El.setAttribute('r', (14 + p2Ease * 18).toFixed(2));
          p2El.setAttribute(
            'opacity',
            (p2Raw > 0 ? (1 - p2Ease) * 0.38 : 0).toFixed(3),
          );
        }

        const holdEl = holdArcRefs.current[activeId];
        if (holdEl) {
          const offset = HOLD_RING_CIRCUMFERENCE * stepProgress;
          holdEl.setAttribute('stroke-dashoffset', offset.toFixed(2));
        }

        const shouldGlide =
          stepTime >= 0 &&
          stepTime < GLIDE_DURATION_SEC &&
          (currentStep > 0 || !hadIntroRef.current);

        if (shouldGlide) {
          const p0: Point =
            currentStep === 0
              ? { x: f.cx, y: f.cy }
              : getAnchorPoint(
                  JUMP_SEQUENCE[(currentStep - 1) % JUMP_SEQUENCE.length],
                  f,
                );
          const p1 = getAnchorPoint(activeId, f);
          const pc = computeArcControl(p0, p1, currentStep % 2 === 0 ? 1 : -1);
          const rawT = clamp(stepTime / GLIDE_DURATION_SEC, 0, 1);
          const e = easeStandardMaterial(rawT);
          const pt = evalQuadBezier(p0, pc, p1, e);
          const fadeIn = clamp(rawT / 0.2, 0, 1);
          const fadeOut = clamp((1 - rawT) / 0.28, 0, 1);
          applyGlider(pt, 0.72, fadeIn * fadeOut * 0.78);
        } else {
          applyGlider({ x: f.cx, y: f.cy }, 0.72, 0);
        }

        if (edgeBarFillRef.current && now - lastEdgeUpdateMsRef.current >= 66) {
          lastEdgeUpdateMsRef.current = now;
          const overallProgress = clamp(currentElapsed / safeDuration, 0, 1);
          edgeBarFillRef.current.style.transform = `scaleX(${overallProgress.toFixed(4)})`;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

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
    applyAnchorRadial,
    applyGuideLines,
    applyChromeOpacity,
    applyGlider,
  ]);

  const activeAnchorId = JUMP_SEQUENCE[stepIndex % JUMP_SEQUENCE.length];
  const activeAnchor = SACCADE_ANCHORS[activeAnchorId];
  const totalSteps = Math.max(1, Math.ceil(safeDuration / STEP_DURATION_SEC));
  const showActiveRing =
    stageMode === 'active' || (stageMode === 'intro' && introArrived);

  const leftX = field.cx - field.halfW;
  const rightX = field.cx + field.halfW;
  const topY = field.cy - field.halfH;
  const bottomY = field.cy + field.halfH;

  return (
    <div
      ref={stageRef}
      className="ta-fullscreen"
      data-theme={theme}
      aria-label="四向与对角快速扫视全屏训练区域"
    >
      <div
        ref={hintRef}
        className={`ta-fade-hint${stageMode !== 'active' ? ' is-hidden' : ''}`}
        aria-hidden="true"
      >
        保持头部静止，视线顺着柔和光点切换至高亮圆环
      </div>

      {/* Static 1:1 pixel-space SVG guide lines radiating smoothly from (cx, cy) */}
      <svg
        ref={guideSvgRef}
        className="ta-static-guide-svg"
        width={field.width}
        height={field.height}
        viewBox={`0 0 ${field.width} ${field.height}`}
        aria-hidden="true"
      >
        <g
          ref={guideLinesGroupRef}
          stroke="var(--border-strong)"
          strokeOpacity="0.34"
          strokeWidth="1"
          strokeDasharray="4 8"
        >
          <line x1={leftX} y1={field.cy} x2={rightX} y2={field.cy} />
          <line x1={field.cx} y1={topY} x2={field.cx} y2={bottomY} />
          <line x1={leftX} y1={topY} x2={rightX} y2={bottomY} />
          <line x1={rightX} y1={topY} x2={leftX} y2={bottomY} />
        </g>
      </svg>

      {/* Subtle center posture reference cross */}
      <div
        ref={crossRef}
        className="ta-saccade-center-cross"
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" role="presentation">
          <circle
            cx="16"
            cy="16"
            r="10"
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="2 3"
          />
          <line
            x1="16"
            y1="9"
            x2="16"
            y2="23"
            stroke="var(--text-muted)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
          <line
            x1="9"
            y1="16"
            x2="23"
            y2="16"
            stroke="var(--text-muted)"
            strokeWidth="1.2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* GPU-composited guiding / intro-outro canonical 24px Focal Dot */}
      <div ref={gliderRef} className="ta-saccade-glider" aria-hidden="true">
        <div className="ta-focal-halo" />
        <div className="ta-focal-core">
          <div className="ta-focal-pinpoint" />
        </div>
      </div>

      {/* 8 permanently mounted 1:1 anchor rings aligned to centered ergonomic Optical Field */}
      {SACCADE_ANCHORS.map((anchor) => {
        const isActive = showActiveRing && anchor.id === activeAnchorId;
        return (
          <div
            key={anchor.id}
            ref={(el) => {
              anchorElRefs.current[anchor.id] = el;
            }}
            className={`ta-saccade-anchor ${isActive ? 'is-active' : ''}`}
            aria-hidden={!isActive}
          >
            <svg viewBox="0 0 68 68" role="presentation">
              <g className="ta-saccade-idle-layer">
                <circle
                  cx="34"
                  cy="34"
                  r="13"
                  fill="var(--bg-surface)"
                  fillOpacity="0.65"
                  stroke="var(--border-strong)"
                  strokeWidth="1.4"
                />
                <circle cx="34" cy="34" r="2.6" fill="var(--border-strong)" />
              </g>

              <g className="ta-saccade-pulse-layer">
                <circle
                  ref={(el) => {
                    pulse1Refs.current[anchor.id] = el;
                  }}
                  cx="34"
                  cy="34"
                  r="14"
                  fill="none"
                  stroke="var(--target-primary)"
                  strokeWidth="2"
                  opacity="0"
                />
                <circle
                  ref={(el) => {
                    pulse2Refs.current[anchor.id] = el;
                  }}
                  cx="34"
                  cy="34"
                  r="14"
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="1.4"
                  opacity="0"
                />
                <circle
                  ref={(el) => {
                    holdArcRefs.current[anchor.id] = el;
                  }}
                  cx="34"
                  cy="34"
                  r={HOLD_RING_RADIUS}
                  fill="none"
                  stroke="var(--target-primary)"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeDasharray={HOLD_RING_CIRCUMFERENCE}
                  strokeDashoffset={0}
                  opacity="0.7"
                  transform="rotate(-90 34 34)"
                />
              </g>

              <g className="ta-saccade-active-layer">
                <circle cx="34" cy="34" r="19" fill="var(--target-glow)" />
                <circle
                  cx="34"
                  cy="34"
                  r="12"
                  fill="var(--accent)"
                  stroke="var(--target-primary)"
                  strokeWidth="1.5"
                />
                <circle cx="34" cy="34" r="3.4" fill="var(--accent-text)" />
              </g>
            </svg>
          </div>
        );
      })}

      {/* Ultra-minimal bottom-center step count & remaining seconds */}
      <div ref={metaRef} className="ta-bottom-meta tabular-nums">
        <span>
          第 <strong>{stepIndex + 1}</strong> / {totalSteps} 次
        </span>
        <span className="ta-meta-sep" aria-hidden="true">
          ·
        </span>
        <span>{activeAnchor.label}</span>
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
