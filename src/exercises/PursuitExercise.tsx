import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ExerciseProps, ExerciseStageMode } from '../types/vision';
import { ExerciseWallClock, VOICE_TAIL_GUARD_SEC } from './exerciseClock';
import {
  clamp,
  easeFluidOut,
  easeSineInOut,
  easeSmoother,
  lerp,
  remap01,
  windowEase,
} from './morphMath';
import './trainersA.css';

type PursuitPattern = 'infinity' | 'circle' | 'sweep';

interface PatternSpec {
  id: PursuitPattern;
  label: string;
  voiceText: string;
}

const PATTERN_ORDER: readonly PursuitPattern[] = ['infinity', 'circle', 'sweep'];

const PATTERN_SPECS: Record<PursuitPattern, PatternSpec> = {
  infinity: {
    id: 'infinity',
    label: '横8字',
    voiceText: '横八字',
  },
  circle: {
    id: 'circle',
    label: '柔和圆周',
    voiceText: '画圆周',
  },
  sweep: {
    id: 'sweep',
    label: '横纵往返',
    voiceText: '横纵往返',
  },
};

interface Point {
  x: number;
  y: number;
}

interface ArcLengthTable {
  samples: number;
  sNorm: Float64Array;
  xs: Float64Array;
  ys: Float64Array;
  halfLen: number;
}

interface StageMetrics {
  width: number;
  height: number;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  orbScale: number;
}

const INFINITY_LUT_SAMPLES = 240;
const INFINITY_PERIOD_SEC = 13.6;
const CIRCLE_PERIOD_SEC = 11.8;
const SWITCH_BLEND_SEC = 0.78;
const HINT_FADE_SEC = 4.0;
const DEFAULT_MORPH_MS = 1800;

function cosineEase(u: number): number {
  const c = clamp(u, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function evalQuadBezier(p0: Point, pc: Point, p1: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * pc.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * pc.y + t * t * p1.y,
  };
}

function getCircleRx(rx: number, ry: number): number {
  return Math.min(rx * 0.82, ry * 1.56);
}

function getStageMetrics(width: number, height: number): StageMetrics {
  const cx = width / 2;
  const cy = height / 2;
  // Use responsive viewport proportions (safe HUD/dock margins) with ultrawide aspect guardrail
  // so 2K/4K 16:9 monitors reach the ergonomic ±15°–±25° horizontal ocular excursion envelope.
  const ry = Math.max(56, Math.min(height * 0.37, height / 2 - 88));
  const fieldH = ry * 2;

  const rawFieldW =
    width < 640
      ? Math.max(200, width - 64)
      : Math.min(width - 112, Math.max(480, width * 0.82));
  const fieldW = Math.max(200, rawFieldW);

  const rx = Math.min(fieldW / 2, ry * 2.15);
  const orbScale = clamp(Math.min(fieldW, fieldH) / 680, 1.0, 1.24);

  return { width, height, cx, cy, rx, ry, orbScale };
}

function buildInfinityArcTable(metrics: StageMetrics): ArcLengthTable {
  const { cx, cy, rx, ry } = metrics;
  const n = INFINITY_LUT_SAMPLES;
  const xs = new Float64Array(n + 1);
  const ys = new Float64Array(n + 1);
  const cumLen = new Float64Array(n + 1);

  for (let i = 0; i <= n; i++) {
    const theta = (i / n) * Math.PI * 2;
    xs[i] = cx + rx * Math.sin(theta);
    ys[i] = cy + ry * Math.sin(2 * theta);
    if (i > 0) {
      const dx = xs[i] - xs[i - 1];
      const dy = ys[i] - ys[i - 1];
      cumLen[i] = cumLen[i - 1] + Math.hypot(dx, dy);
    }
  }

  const totalLen = cumLen[n] || 1;
  const sNorm = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    sNorm[i] = cumLen[i] / totalLen;
  }

  return { samples: n, sNorm, xs, ys, halfLen: totalLen * 0.5 };
}

function buildInfinitySvgPaths(metrics: StageMetrics): {
  fullPath: string;
  rightLobe: string;
  leftLobe: string;
  lobeLen: number;
} {
  const { cx, cy, rx, ry } = metrics;
  const halfSteps = 80;
  const rightParts: string[] = [];
  const leftParts: string[] = [];
  let lobeLen = 0;
  let prevX = cx;
  let prevY = cy;

  for (let i = 0; i <= halfSteps; i++) {
    const thetaR = (i / halfSteps) * Math.PI;
    const xr = cx + rx * Math.sin(thetaR);
    const yr = cy + ry * Math.sin(2 * thetaR);
    rightParts.push(`${i === 0 ? 'M' : 'L'} ${xr.toFixed(1)} ${yr.toFixed(1)}`);
    if (i > 0) {
      lobeLen += Math.hypot(xr - prevX, yr - prevY);
    }
    prevX = xr;
    prevY = yr;

    const thetaL = Math.PI + (i / halfSteps) * Math.PI;
    const xl = cx + rx * Math.sin(thetaL);
    const yl = cy + ry * Math.sin(2 * thetaL);
    leftParts.push(`${i === 0 ? 'M' : 'L'} ${xl.toFixed(1)} ${yl.toFixed(1)}`);
  }

  const rightLobe = rightParts.join(' ');
  const leftLobe = leftParts.join(' ');
  const fullPath = `${rightLobe} ${leftLobe.replace(/^M/, 'L')} Z`;

  return { fullPath, rightLobe, leftLobe, lobeLen: Math.max(10, lobeLen) };
}

function sampleInfinityByArcLength(table: ArcLengthTable, sTarget: number): Point {
  const s = ((sTarget % 1) + 1) % 1;
  const { samples, sNorm, xs, ys } = table;

  let lo = 0;
  let hi = samples;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (sNorm[mid] <= s) lo = mid;
    else hi = mid;
  }

  const segSpan = sNorm[hi] - sNorm[lo];
  const frac = segSpan > 1e-9 ? (s - sNorm[lo]) / segSpan : 0;
  return {
    x: xs[lo] + (xs[hi] - xs[lo]) * frac,
    y: ys[lo] + (ys[hi] - ys[lo]) * frac,
  };
}

function sampleSmoothSweep(
  patternTime: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): Point {
  const t1 = 1.85;
  const t2 = t1 + 3.5;
  const t3 = t2 + 1.85;
  const t4 = t3 + 0.35;
  const t5 = t4 + 1.6;
  const t6 = t5 + 3.1;
  const t7 = t6 + 1.6;
  const totalPeriod = t7 + 0.35;

  const t = ((patternTime % totalPeriod) + totalPeriod) % totalPeriod;

  if (t < t1) return { x: cx + rx * cosineEase(t / t1), y: cy };
  if (t < t2) {
    const u = (t - t1) / (t2 - t1);
    return { x: cx + rx * Math.cos(Math.PI * u), y: cy };
  }
  if (t < t3) {
    const u = (t - t2) / (t3 - t2);
    return { x: cx - rx * (1 - cosineEase(u)), y: cy };
  }
  if (t < t4) return { x: cx, y: cy };
  if (t < t5) {
    const u = (t - t4) / (t5 - t4);
    return { x: cx, y: cy - ry * cosineEase(u) };
  }
  if (t < t6) {
    const u = (t - t5) / (t6 - t5);
    return { x: cx, y: cy - ry * Math.cos(Math.PI * u) };
  }
  if (t < t7) {
    const u = (t - t6) / (t7 - t6);
    return { x: cx, y: cy + ry * (1 - cosineEase(u)) };
  }
  return { x: cx, y: cy };
}

function samplePatternPoint(
  pattern: PursuitPattern,
  patternTime: number,
  metrics: StageMetrics,
  infinityTable: ArcLengthTable,
): Point {
  const { cx, cy, rx, ry } = metrics;

  if (pattern === 'infinity') {
    const p =
      (((patternTime % INFINITY_PERIOD_SEC) + INFINITY_PERIOD_SEC) %
        INFINITY_PERIOD_SEC) /
      INFINITY_PERIOD_SEC;
    const sTarget = p + 0.008 * Math.sin(4 * Math.PI * p);
    return sampleInfinityByArcLength(infinityTable, sTarget);
  }

  if (pattern === 'circle') {
    const theta = (patternTime / CIRCLE_PERIOD_SEC) * Math.PI * 2 - Math.PI / 2;
    const crx = getCircleRx(rx, ry);
    const cry = ry;
    return {
      x: cx + crx * Math.cos(theta),
      y: cy + cry * Math.sin(theta),
    };
  }

  return sampleSmoothSweep(patternTime, cx, cy, rx, ry);
}

export const PursuitExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
  stageMode = 'active',
  morphDurationMs = DEFAULT_MORPH_MS,
}) => {
  const safeDuration = Math.max(1, durationSec);

  const [activePattern, setActivePattern] = useState<PursuitPattern>('infinity');
  const [metrics, setMetrics] = useState<StageMetrics>(() =>
    getStageMetrics(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 800,
    ),
  );

  // DOM refs for zero-React-rerender GPU-composited motion
  const stageRef = useRef<HTMLDivElement | null>(null);
  const guideSvgRef = useRef<SVGSVGElement | null>(null);
  const guideRightRef = useRef<SVGPathElement | null>(null);
  const guideLeftRef = useRef<SVGPathElement | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const orbRingRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const remainingTextRef = useRef<HTMLSpanElement | null>(null);
  const edgeProgressRef = useRef<HTMLDivElement | null>(null);
  const edgeBarFillRef = useRef<HTMLDivElement | null>(null);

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

  const metricsRef = useRef<StageMetrics>(metrics);
  const infinityLutRef = useRef<ArcLengthTable>(buildInfinityArcTable(metrics));
  const lobeLenRef = useRef<number>(buildInfinitySvgPaths(metrics).lobeLen);

  // Monotonic wall-clock timelines (eliminates frame-delta jitter & occlusion drift)
  const activeClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const patternClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const morphClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const elapsedRef = useRef<number>(0);
  const introLaunchPatternTimeRef = useRef<number>(0);
  const lastIntroFrameMsRef = useRef<number | null>(null);
  const patternRef = useRef<PursuitPattern>('infinity');
  const manualLockedRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);
  const hasFiredStartCueRef = useRef<boolean>(false);
  const hintHiddenRef = useRef<boolean>(false);
  const lastRemainingRef = useRef<number>(Math.ceil(safeDuration));
  const lastEdgeUpdateMsRef = useRef<number>(0);
  const guideFullyRevealedRef = useRef<boolean>(false);

  // GPU orb transform, velocity & smooth tangential return refs
  const currentPosRef = useRef<Point>({ x: metrics.cx, y: metrics.cy });
  const currentScaleRef = useRef<number>(1);
  const velocityRef = useRef<Point>({ x: 0, y: 0 });
  const lastSampleMsRef = useRef<number | null>(null);
  const outroStartPosRef = useRef<Point>({ x: metrics.cx, y: metrics.cy });
  const outroControlPtRef = useRef<Point>({ x: metrics.cx, y: metrics.cy });
  const outroStartScaleRef = useRef<number>(metrics.orbScale);
  const blendFromRef = useRef<Point | null>(null);
  const blendStartActiveSecRef = useRef<number>(0);

  const applyOrbTransform = useCallback(
    (pos: Point, scale: number, ringOpacity: number, ringScale = 1) => {
      if (orbRef.current) {
        // Pre-subtract half orb size (22px) so GPU executes a single translate3d + scale matrix
        const tx = pos.x - 22;
        const ty = pos.y - 22;
        orbRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
      }
      if (orbRingRef.current) {
        orbRingRef.current.style.opacity = clamp(ringOpacity, 0, 1).toFixed(3);
        orbRingRef.current.style.transform = `scale(${ringScale.toFixed(4)})`;
      }
    },
    [],
  );

  const applyGuideReveal = useCallback((reveal: number) => {
    const clamped = clamp(reveal, 0, 1);
    const fullyRevealed = clamped >= 0.999;
    if (fullyRevealed && guideFullyRevealedRef.current) {
      return;
    }
    guideFullyRevealedRef.current = fullyRevealed;

    const len = lobeLenRef.current;
    const dashArray = fullyRevealed ? '6 8' : `${len.toFixed(1)} ${len.toFixed(1)}`;
    const dashOffset = fullyRevealed ? '0' : (len * (1 - clamped)).toFixed(2);

    if (guideRightRef.current) {
      guideRightRef.current.setAttribute('stroke-dasharray', dashArray);
      guideRightRef.current.setAttribute('stroke-dashoffset', dashOffset);
    }
    if (guideLeftRef.current) {
      guideLeftRef.current.setAttribute('stroke-dasharray', dashArray);
      guideLeftRef.current.setAttribute('stroke-dashoffset', dashOffset);
    }
  }, []);

  const applyChromeOpacity = useCallback(
    (guideOp: number, dockOp: number, edgeOp: number, dockShiftY = 0) => {
      if (guideSvgRef.current) {
        guideSvgRef.current.style.opacity = clamp(guideOp, 0, 1).toFixed(3);
      }
      if (dockRef.current) {
        dockRef.current.style.opacity = clamp(dockOp, 0, 1).toFixed(3);
        dockRef.current.style.transform = `translate3d(-50%, ${dockShiftY.toFixed(2)}px, 0)`;
        dockRef.current.style.pointerEvents = dockOp > 0.3 ? 'auto' : 'none';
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

    if (stageMode === 'intro') {
      activeClockRef.current.freeze();
      patternClockRef.current.reset(0);
      morphClockRef.current.reset(0);
      introLaunchPatternTimeRef.current = 0;
      lastIntroFrameMsRef.current = null;
      guideFullyRevealedRef.current = false;
      const m = metricsRef.current;
      currentPosRef.current = { x: m.cx, y: m.cy };
      currentScaleRef.current = 1;
      velocityRef.current = { x: 0, y: 0 };
      applyOrbTransform(currentPosRef.current, 1, 0, 0.72);
      applyGuideReveal(0);
      applyChromeOpacity(0, 0, 0, 8);
      if (hintRef.current) {
        hintRef.current.classList.add('is-hidden');
      }
    } else if (stageMode === 'outro' && prevMode !== 'outro') {
      activeClockRef.current.freeze();
      patternClockRef.current.freeze();
      morphClockRef.current.reset(0);
      guideFullyRevealedRef.current = false;
      const m = metricsRef.current;
      const p0 = { ...currentPosRef.current };
      outroStartPosRef.current = p0;
      outroStartScaleRef.current = currentScaleRef.current;
      blendFromRef.current = null;

      if (hintRef.current) {
        hintRef.current.classList.add('is-hidden');
      }

      // Compute graceful tangential lead control point so orb curves smoothly home
      const distToCenter = Math.hypot(m.cx - p0.x, m.cy - p0.y);
      const vel = velocityRef.current;
      const rawLeadX = vel.x * 0.32;
      const rawLeadY = vel.y * 0.32;
      const rawLeadLen = Math.hypot(rawLeadX, rawLeadY);
      const maxLead = Math.min(distToCenter * 0.48, 180);
      if (rawLeadLen > 1 && distToCenter > 4) {
        const clampedLen = Math.min(rawLeadLen, maxLead);
        const factor = clampedLen / rawLeadLen;
        outroControlPtRef.current = {
          x: p0.x + rawLeadX * factor,
          y: p0.y + rawLeadY * factor,
        };
      } else {
        outroControlPtRef.current = {
          x: (p0.x + m.cx) * 0.5,
          y: (p0.y + m.cy) * 0.5,
        };
      }
    } else if (stageMode === 'active') {
      morphClockRef.current.freeze();
      // Carry forward exact patternTime reached at end of intro launch
      patternClockRef.current.reset(introLaunchPatternTimeRef.current * 1000);
      applyGuideReveal(1);
      applyOrbTransform(
        currentPosRef.current,
        metricsRef.current.orbScale,
        0.44,
        1,
      );
      applyChromeOpacity(1, 0.86, 1, 0);
      if (hintRef.current && !hintHiddenRef.current) {
        hintRef.current.classList.remove('is-hidden');
      }
    }
  }, [
    stageMode,
    morphDurationMs,
    applyOrbTransform,
    applyGuideReveal,
    applyChromeOpacity,
  ]);

  const switchPattern = useCallback(
    (nextPattern: PursuitPattern, manual: boolean, announce: boolean) => {
      if (stageModeRef.current === 'outro') {
        return;
      }
      if (manual) {
        manualLockedRef.current = true;
      }

      if (patternRef.current === nextPattern) {
        return;
      }

      blendFromRef.current = { ...currentPosRef.current };
      blendStartActiveSecRef.current = elapsedRef.current;
      patternRef.current = nextPattern;
      patternClockRef.current.reset(0);
      introLaunchPatternTimeRef.current = 0;
      setActivePattern(nextPattern);

      if (
        announce &&
        stageModeRef.current === 'active' &&
        (manual || safeDuration - elapsedRef.current >= VOICE_TAIL_GUARD_SEC)
      ) {
        onCueRef.current('move', PATTERN_SPECS[nextPattern].voiceText);
      }

      if (isPausedRef.current) {
        const pt = samplePatternPoint(
          nextPattern,
          0,
          metricsRef.current,
          infinityLutRef.current,
        );
        currentPosRef.current = pt;
        blendFromRef.current = null;
        applyOrbTransform(pt, metricsRef.current.orbScale, 0.44, 1);
      }
    },
    [applyOrbTransform, safeDuration],
  );

  // Reset timeline when durationSec changes
  useEffect(() => {
    const dur = Math.max(1, durationSec);
    const m = metricsRef.current;
    activeClockRef.current.reset(0);
    patternClockRef.current.reset(0);
    morphClockRef.current.reset(0);
    elapsedRef.current = 0;
    introLaunchPatternTimeRef.current = 0;
    lastIntroFrameMsRef.current = null;
    lastSampleMsRef.current = null;
    patternRef.current = 'infinity';
    manualLockedRef.current = false;
    completedRef.current = false;
    hasFiredStartCueRef.current = false;
    hintHiddenRef.current = false;
    lastRemainingRef.current = Math.ceil(dur);
    lastEdgeUpdateMsRef.current = 0;
    currentPosRef.current = { x: m.cx, y: m.cy };
    currentScaleRef.current = stageModeRef.current === 'intro' ? 1 : m.orbScale;
    velocityRef.current = { x: 0, y: 0 };
    blendFromRef.current = null;
    setActivePattern('infinity');
    if (remainingTextRef.current) {
      remainingTextRef.current.textContent = `${Math.ceil(dur)}s`;
    }
    if (hintRef.current) {
      hintRef.current.classList.toggle('is-hidden', stageModeRef.current !== 'active');
    }
  }, [durationSec]);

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

      const nextMetrics = getStageMetrics(width, height);
      metricsRef.current = nextMetrics;
      infinityLutRef.current = buildInfinityArcTable(nextMetrics);
      lobeLenRef.current = buildInfinitySvgPaths(nextMetrics).lobeLen;
      guideFullyRevealedRef.current = false;
      setMetrics(nextMetrics);

      if (stageModeRef.current === 'intro' && morphClockRef.current.sampleSec(false) < 0.05) {
        const centerPt = { x: nextMetrics.cx, y: nextMetrics.cy };
        currentPosRef.current = centerPt;
        currentScaleRef.current = 1;
        applyOrbTransform(centerPt, 1, 0, 0.72);
        applyGuideReveal(0);
      } else if (stageModeRef.current !== 'outro') {
        const pt = samplePatternPoint(
          patternRef.current,
          patternClockRef.current.sampleSec(false),
          nextMetrics,
          infinityLutRef.current,
        );
        currentPosRef.current = pt;
        currentScaleRef.current = nextMetrics.orbScale;
        applyOrbTransform(pt, nextMetrics.orbScale, 0.44, 1);
        applyGuideReveal(1);
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [applyOrbTransform, applyGuideReveal]);

  // GPU-composited zero-rerender 60/120/144Hz loop + 250ms background heartbeat
  useEffect(() => {
    let rafId = 0;
    const segmentSec = Math.max(10, safeDuration / PATTERN_ORDER.length);

    const advanceActiveLogic = (nowMs: number): { elapsed: number; patternTime: number } => {
      const running =
        stageModeRef.current === 'active' &&
        !isPausedRef.current &&
        !completedRef.current;

      if (running && !hasFiredStartCueRef.current) {
        hasFiredStartCueRef.current = true;
        onCueRef.current('move', '轻缓跟随圆点');
      }

      const elapsed = Math.min(
        safeDuration,
        activeClockRef.current.sampleSec(running, nowMs),
      );
      const patternTime = patternClockRef.current.sampleSec(running, nowMs);
      elapsedRef.current = elapsed;

      if (!running || completedRef.current) {
        return { elapsed, patternTime };
      }

      if (!hintHiddenRef.current && elapsed >= HINT_FADE_SEC) {
        hintHiddenRef.current = true;
        if (hintRef.current) {
          hintRef.current.classList.add('is-hidden');
        }
      }

      if (elapsed >= safeDuration) {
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
        patternClockRef.current.freeze(nowMs);
        onCompleteRef.current();
        return { elapsed: safeDuration, patternTime };
      }

      if (!manualLockedRef.current) {
        const segmentIndex =
          Math.floor(elapsed / segmentSec) % PATTERN_ORDER.length;
        const desiredPattern = PATTERN_ORDER[segmentIndex];
        if (desiredPattern !== patternRef.current) {
          switchPattern(desiredPattern, false, true);
        }
      }

      const nextRemaining = Math.max(0, Math.ceil(safeDuration - elapsed));
      if (lastRemainingRef.current !== nextRemaining) {
        lastRemainingRef.current = nextRemaining;
        if (remainingTextRef.current) {
          remainingTextRef.current.textContent = `${nextRemaining}s`;
        }
      }

      return { elapsed, patternTime: patternClockRef.current.sampleSec(running, nowMs) };
    };

    const tick = (now: number) => {
      const mode = stageModeRef.current;
      const m = metricsRef.current;
      const morphDur = morphDurationSecRef.current;

      // 1. INTRO: Center dot blooms focus ring -> figure-8 guide draws out symmetrically from center -> C1 smooth launch
      if (mode === 'intro') {
        activeClockRef.current.freeze(now);
        const morphElapsed = morphClockRef.current.sampleSec(!isPausedRef.current, now);
        const t = clamp(morphElapsed / morphDur, 0, 1);

        const guideReveal = windowEase(t, 0.04, 0.58, easeFluidOut);
        const guideOp = windowEase(t, 0.02, 0.34, easeFluidOut);
        const dockT = windowEase(t, 0.28, 0.74, easeFluidOut);
        const edgeOp = windowEase(t, 0.34, 0.78, easeFluidOut);
        applyGuideReveal(guideReveal);
        applyChromeOpacity(guideOp, dockT * 0.86, edgeOp, (1 - dockT) * 8);

        const ringT = windowEase(t, 0.08, 0.48, easeFluidOut);
        const ringScale = lerp(0.72, 1, ringT);
        const scaleT = windowEase(t, 0.12, 0.6, easeSmoother);
        const scale = lerp(1, m.orbScale, scaleT);

        const dtIntro =
          lastIntroFrameMsRef.current !== null && !isPausedRef.current
            ? clamp((now - lastIntroFrameMsRef.current) / 1000, 0, 0.05)
            : 0;
        lastIntroFrameMsRef.current = now;

        const launchRaw = remap01(t, 0.44, 1.0);
        if (launchRaw > 0 && dtIntro > 0) {
          const speedFactor = easeSineInOut(launchRaw);
          introLaunchPatternTimeRef.current += dtIntro * speedFactor;
        }

        const prevPos = currentPosRef.current;
        const pos = samplePatternPoint(
          patternRef.current,
          introLaunchPatternTimeRef.current,
          m,
          infinityLutRef.current,
        );
        if (dtIntro > 1e-4) {
          velocityRef.current = {
            x: (pos.x - prevPos.x) / dtIntro,
            y: (pos.y - prevPos.y) / dtIntro,
          };
        }
        currentPosRef.current = pos;
        currentScaleRef.current = scale;
        applyOrbTransform(pos, scale, ringT * 0.44, ringScale);

        rafId = requestAnimationFrame(tick);
        return;
      }

      // 2. OUTRO: Tangential curved deceleration back to exact (cx, cy) 24px dot while guide retracts
      if (mode === 'outro') {
        activeClockRef.current.freeze(now);
        const morphElapsed = morphClockRef.current.sampleSec(!isPausedRef.current, now);
        const t = clamp(morphElapsed / morphDur, 0, 1);

        const glide = windowEase(t, 0.0, 0.9, easeSmoother);
        const centerPt = { x: m.cx, y: m.cy };
        const pos = evalQuadBezier(
          outroStartPosRef.current,
          outroControlPtRef.current,
          centerPt,
          glide,
        );
        const scale = lerp(outroStartScaleRef.current, 1, glide);
        currentPosRef.current = pos;
        currentScaleRef.current = scale;

        const ringFade = 1 - windowEase(t, 0.14, 0.78, easeSmoother);
        applyOrbTransform(pos, scale, ringFade * 0.44, lerp(0.74, 1, ringFade));

        const guideReveal = 1 - windowEase(t, 0.18, 0.84, easeSmoother);
        const guideOp = 1 - windowEase(t, 0.24, 0.86, easeSmoother);
        const dockFade = 1 - windowEase(t, 0.0, 0.4, easeSmoother);
        applyGuideReveal(guideReveal);
        applyChromeOpacity(guideOp, dockFade * 0.86, dockFade, (1 - dockFade) * 6);

        rafId = requestAnimationFrame(tick);
        return;
      }

      // 3. ACTIVE TRAINING (wall-clock sampled: zero drift, zero React rerender)
      const { elapsed, patternTime } = advanceActiveLogic(now);

      if (!completedRef.current && !isPausedRef.current) {
        const rawTarget = samplePatternPoint(
          patternRef.current,
          patternTime,
          m,
          infinityLutRef.current,
        );

        let nextPos = rawTarget;
        if (blendFromRef.current) {
          const blendElapsed = Math.max(0, elapsed - blendStartActiveSecRef.current);
          if (blendElapsed < SWITCH_BLEND_SEC) {
            const alpha = easeSmoother(blendElapsed / SWITCH_BLEND_SEC);
            nextPos = {
              x: lerp(blendFromRef.current.x, rawTarget.x, alpha),
              y: lerp(blendFromRef.current.y, rawTarget.y, alpha),
            };
          } else {
            blendFromRef.current = null;
          }
        }

        const dtSample =
          lastSampleMsRef.current !== null
            ? clamp((now - lastSampleMsRef.current) / 1000, 0.001, 0.1)
            : 0.016;
        lastSampleMsRef.current = now;

        const instVx = (nextPos.x - currentPosRef.current.x) / dtSample;
        const instVy = (nextPos.y - currentPosRef.current.y) / dtSample;
        velocityRef.current = {
          x: lerp(velocityRef.current.x, instVx, 0.35),
          y: lerp(velocityRef.current.y, instVy, 0.35),
        };

        currentPosRef.current = nextPos;
        currentScaleRef.current = m.orbScale;
        applyOrbTransform(nextPos, m.orbScale, 0.44, 1);

        // Throttle 2px edge progress bar to ~15fps so GPU compositor dedicates bandwidth to the moving orb
        if (edgeBarFillRef.current && now - lastEdgeUpdateMsRef.current >= 66) {
          lastEdgeUpdateMsRef.current = now;
          const overallProgress = clamp(elapsed / safeDuration, 0, 1);
          edgeBarFillRef.current.style.transform = `scaleX(${overallProgress.toFixed(4)})`;
        }
      } else {
        lastSampleMsRef.current = null;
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
    switchPattern,
    applyOrbTransform,
    applyGuideReveal,
    applyChromeOpacity,
  ]);

  const infinityPaths = useMemo(() => buildInfinitySvgPaths(metrics), [metrics]);
  const circleRx = getCircleRx(metrics.rx, metrics.ry);

  return (
    <div
      ref={stageRef}
      className="ta-fullscreen"
      data-theme={theme}
      aria-label="眼球平滑追视全屏训练区域"
    >
      {/* Static 1:1 pixel-space SVG guide trajectory (zero full-screen SVG <mask> overhead) */}
      <svg
        ref={guideSvgRef}
        className="ta-static-guide-svg"
        width={metrics.width}
        height={metrics.height}
        viewBox={`0 0 ${metrics.width} ${metrics.height}`}
        aria-hidden="true"
      >
        {/* Subtle center reference crosshair */}
        <g stroke="var(--border-muted)" strokeWidth="1" opacity="0.45">
          <line
            x1={metrics.cx - 10}
            y1={metrics.cy}
            x2={metrics.cx + 10}
            y2={metrics.cy}
          />
          <line
            x1={metrics.cx}
            y1={metrics.cy - 10}
            x2={metrics.cx}
            y2={metrics.cy + 10}
          />
        </g>

        {activePattern === 'infinity' && (
          <g
            fill="none"
            stroke="var(--border-strong)"
            strokeOpacity="0.38"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <path
              ref={guideRightRef}
              d={infinityPaths.rightLobe}
              strokeDasharray="6 8"
            />
            <path
              ref={guideLeftRef}
              d={infinityPaths.leftLobe}
              strokeDasharray="6 8"
            />
          </g>
        )}

        {activePattern === 'circle' && (
          <ellipse
            cx={metrics.cx}
            cy={metrics.cy}
            rx={circleRx}
            ry={metrics.ry}
            fill="none"
            stroke="var(--border-strong)"
            strokeOpacity="0.38"
            strokeWidth="1.5"
            strokeDasharray="6 8"
            strokeLinecap="round"
          />
        )}

        {activePattern === 'sweep' && (
          <g>
            <g
              stroke="var(--border-strong)"
              strokeOpacity="0.38"
              strokeWidth="1.5"
              strokeDasharray="6 8"
              strokeLinecap="round"
            >
              <line
                x1={metrics.cx - metrics.rx}
                y1={metrics.cy}
                x2={metrics.cx + metrics.rx}
                y2={metrics.cy}
              />
              <line
                x1={metrics.cx}
                y1={metrics.cy - metrics.ry}
                x2={metrics.cx}
                y2={metrics.cy + metrics.ry}
              />
            </g>
            <g fill="var(--border-strong)" opacity="0.45">
              <circle cx={metrics.cx - metrics.rx} cy={metrics.cy} r="4" />
              <circle cx={metrics.cx + metrics.rx} cy={metrics.cy} r="4" />
              <circle cx={metrics.cx} cy={metrics.cy - metrics.ry} r="4" />
              <circle cx={metrics.cx} cy={metrics.cy + metrics.ry} r="4" />
            </g>
          </g>
        )}
      </svg>

      {/* GPU-composited crisp moving orb (exact 24px Canonical Focal Dot) */}
      <div ref={orbRef} className="ta-pursuit-orb" aria-hidden="true">
        <div className="ta-focal-halo" />
        <div ref={orbRingRef} className="ta-focal-ring" />
        <div className="ta-focal-core">
          <div className="ta-focal-pinpoint" />
        </div>
      </div>

      <div
        ref={hintRef}
        className={`ta-fade-hint${stageMode !== 'active' ? ' is-hidden' : ''}`}
        aria-hidden="true"
      >
        头部不动，眼球跟随圆点
      </div>

      <div ref={dockRef} className="ta-pursuit-dock">
        <div
          className="ta-pattern-pills"
          role="group"
          aria-label="切换追视轨迹"
        >
          {PATTERN_ORDER.map((patternId) => (
            <button
              key={patternId}
              type="button"
              className={`ta-pattern-pill ${activePattern === patternId ? 'is-active' : ''}`}
              aria-pressed={activePattern === patternId}
              onClick={() => switchPattern(patternId, true, true)}
            >
              {PATTERN_SPECS[patternId].label}
            </button>
          ))}
        </div>

        <span className="ta-dock-divider" aria-hidden="true" />
        <span ref={remainingTextRef} className="ta-dock-time tabular-nums">
          {Math.ceil(safeDuration)}s
        </span>
      </div>

      <div ref={edgeProgressRef} className="ta-edge-progress" aria-hidden="true">
        <div ref={edgeBarFillRef} className="ta-edge-progress-fill" />
      </div>
    </div>
  );
};
