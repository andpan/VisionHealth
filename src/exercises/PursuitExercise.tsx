import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ExerciseProps } from '../types/vision';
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
    voiceText: '切换至横八字轨迹，眼球平滑跟随圆点',
  },
  circle: {
    id: 'circle',
    label: '柔和圆周',
    voiceText: '切换至柔和圆周轨迹，眼球平滑跟随圆点',
  },
  sweep: {
    id: 'sweep',
    label: '横纵往返',
    voiceText: '切换至横纵往返轨迹，眼球平滑跟随圆点',
  },
};

interface Point {
  x: number;
  y: number;
}

interface TrailSample {
  x: number;
  y: number;
  t: number;
}

interface ArcLengthTable {
  samples: number;
  sNorm: Float64Array;
  xs: Float64Array;
  ys: Float64Array;
}

interface StageMetrics {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  fieldW: number;
  fieldH: number;
  orbScale: number;
}

interface PaletteTokens {
  orbCore: string;
  orbOuter: string;
  orbCenterDot: string;
  guideLine: string;
  crosshair: string;
  trail: string;
}

const INFINITY_LUT_SAMPLES = 240;
const TRAIL_WINDOW_SEC = 0.44;
const ENTRY_GLIDE_SEC = 0.65;
const BLEND_DURATION_SEC = 0.75;
const HINT_FADE_SEC = 4.0;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(t: number): number {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function cosineEase(u: number): number {
  const c = clamp(u, 0, 1);
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function withAlpha(color: string, alpha: number): string {
  const trimmed = color.trim();
  const a = clamp(alpha, 0, 1).toFixed(3);

  const hexMatch = /^#([0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const intVal = parseInt(hexMatch[1], 16);
    const r = (intVal >> 16) & 255;
    const g = (intVal >> 8) & 255;
    const b = intVal & 255;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${a})`;
  }

  return `rgba(46, 125, 107, ${a})`;
}

/**
 * Centered ergonomic Optical Field locked to exact (50vw, 50vh) across 1080p-4K
 * and ultrawide displays, preserving harmonious trajectory proportions and
 * symmetric top/bottom HUD clearance.
 */
function getStageMetrics(width: number, height: number): StageMetrics {
  const cx = width / 2;
  const cy = height / 2;
  const ry = Math.max(48, Math.min(height * 0.34, height / 2 - 96, 360));
  const fieldH = ry * 2;

  const rawFieldW =
    width < 640
      ? Math.max(200, width - 72)
      : Math.min(width - 120, Math.max(480, Math.min(width * 0.78, 1280)));
  const fieldW = Math.max(200, rawFieldW);

  const rx = Math.min(fieldW / 2, ry * 1.75);
  const orbScale = clamp(Math.min(fieldW, fieldH) / 600, 0.92, 1.32);

  return { cx, cy, rx, ry, fieldW, fieldH, orbScale };
}

/**
 * Builds a 240-sample cumulative arc-length lookup table for the figure-8 curve
 * so smooth pursuit moves at constant linear velocity rather than speeding through center.
 */
function buildInfinityArcTable(width: number, height: number): ArcLengthTable {
  const { cx, cy, rx, ry } = getStageMetrics(width, height);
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

  return { samples: n, sNorm, xs, ys };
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

/**
 * Samples sweep trajectory with guaranteed zero velocity at every turnaround
 * and a brief 0.25s calm settle at center before switching between X and Y axes.
 */
function sampleSmoothSweep(
  patternTime: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): Point {
  const t1 = 1.4; // center -> +rx
  const t2 = t1 + 2.6; // +rx -> -rx
  const t3 = t2 + 1.4; // -rx -> center
  const t4 = t3 + 0.25; // gentle center settle
  const t5 = t4 + 1.2; // center -> -ry
  const t6 = t5 + 2.2; // -ry -> +ry
  const t7 = t6 + 1.2; // +ry -> center
  const totalPeriod = t7 + 0.25; // gentle center settle

  const t = ((patternTime % totalPeriod) + totalPeriod) % totalPeriod;

  if (t < t1) {
    return { x: cx + rx * cosineEase(t / t1), y: cy };
  }
  if (t < t2) {
    const u = (t - t1) / (t2 - t1);
    return { x: cx + rx * Math.cos(Math.PI * u), y: cy };
  }
  if (t < t3) {
    const u = (t - t2) / (t3 - t2);
    return { x: cx - rx * (1 - cosineEase(u)), y: cy };
  }
  if (t < t4) {
    return { x: cx, y: cy };
  }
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
  width: number,
  height: number,
  infinityTable: ArcLengthTable,
): Point {
  const { cx, cy, rx, ry } = getStageMetrics(width, height);

  if (pattern === 'infinity') {
    const period = 8.4;
    const p = (((patternTime % period) + period) % period) / period;
    // Constant linear velocity with ultra-subtle ~10% easing cushion at outer lobes
    const sTarget = p + 0.008 * Math.sin(4 * Math.PI * p);
    return sampleInfinityByArcLength(infinityTable, sTarget);
  }

  if (pattern === 'circle') {
    const period = 7.4;
    const theta = (patternTime / period) * Math.PI * 2 - Math.PI / 2;
    const crx = Math.min(rx, ry * 1.42);
    const cry = ry;
    return {
      x: cx + crx * Math.cos(theta),
      y: cy + cry * Math.sin(theta),
    };
  }

  return sampleSmoothSweep(patternTime, cx, cy, rx, ry);
}

function readPaletteFromElement(
  el: HTMLElement | null,
  theme: 'day' | 'night',
): PaletteTokens {
  const fallback: PaletteTokens =
    theme === 'night'
      ? {
          orbCore: '#6BA895',
          orbOuter: '#89BCA9',
          orbCenterDot: '#1E2421',
          guideLine: '#555E58',
          crosshair: '#444B46',
          trail: '#6BA895',
        }
      : {
          orbCore: '#1F5C4E',
          orbOuter: '#2E7D6B',
          orbCenterDot: '#F4F2EB',
          guideLine: '#BFC9BC',
          crosshair: '#D5DDD2',
          trail: '#2E7D6B',
        };

  if (!el || typeof window === 'undefined') {
    return fallback;
  }

  const cs = window.getComputedStyle(el);
  const pick = (token: string, fb: string) => {
    const val = cs.getPropertyValue(token).trim();
    return val || fb;
  };

  return {
    orbCore: pick('--accent', fallback.orbCore),
    orbOuter: pick('--target-primary', fallback.orbOuter),
    orbCenterDot: pick('--accent-text', fallback.orbCenterDot),
    guideLine: pick('--border-strong', fallback.guideLine),
    crosshair: pick('--border-muted', fallback.crosshair),
    trail: pick('--target-primary', fallback.trail),
  };
}

function drawGuideTrajectory(
  ctx: CanvasRenderingContext2D,
  pattern: PursuitPattern,
  metrics: StageMetrics,
  palette: PaletteTokens,
) {
  const { cx, cy, rx, ry } = metrics;

  ctx.save();
  ctx.strokeStyle = palette.crosshair;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - 10, cy);
  ctx.lineTo(cx + 10, cy);
  ctx.moveTo(cx, cy - 10);
  ctx.lineTo(cx, cy + 10);
  ctx.stroke();

  ctx.strokeStyle = palette.guideLine;
  ctx.globalAlpha = 0.36;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 8]);
  ctx.lineCap = 'round';

  if (pattern === 'infinity') {
    ctx.beginPath();
    const steps = 160;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const x = cx + rx * Math.sin(t);
      const y = cy + ry * Math.sin(2 * t);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (pattern === 'circle') {
    const crx = Math.min(rx, ry * 1.42);
    const cry = ry;
    ctx.beginPath();
    ctx.ellipse(cx, cy, crx, cry, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx - rx, cy);
    ctx.lineTo(cx + rx, cy);
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx, cy + ry);
    ctx.stroke();

    ctx.setLineDash([]);
    ctx.fillStyle = palette.guideLine;
    ctx.globalAlpha = 0.45;
    const endpoints: Point[] = [
      { x: cx - rx, y: cy },
      { x: cx + rx, y: cy },
      { x: cx, y: cy - ry },
      { x: cx, y: cy + ry },
    ];
    for (const pt of endpoints) {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.restore();
}

/**
 * Draws a continuous smooth tapered comet ribbon scaled proportionally
 * with the optical field so there are zero discrete bead/dot artifacts.
 */
function drawSmoothRibbonTrail(
  ctx: CanvasRenderingContext2D,
  samples: readonly TrailSample[],
  color: string,
  orbScale: number,
) {
  if (samples.length < 3) return;

  const pts: Point[] = [];
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    if (
      pts.length === 0 ||
      Math.hypot(s.x - pts[pts.length - 1].x, s.y - pts[pts.length - 1].y) >= 1.5
    ) {
      pts.push({ x: s.x, y: s.y });
    }
  }
  const headSample = samples[samples.length - 1];
  if (
    pts.length > 0 &&
    Math.hypot(
      headSample.x - pts[pts.length - 1].x,
      headSample.y - pts[pts.length - 1].y,
    ) > 0.25
  ) {
    pts.push({ x: headSample.x, y: headSample.y });
  }

  const n = pts.length;
  if (n < 3) return;

  const tail = pts[0];
  const head = pts[n - 1];
  if (Math.hypot(head.x - tail.x, head.y - tail.y) < 3) return;

  const leftEdge: Point[] = new Array(n);
  const rightEdge: Point[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(n - 1, i + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    const nx = -ty / len;
    const ny = tx / len;

    const ratio = i / (n - 1);
    const halfWidth = (0.5 + Math.pow(ratio, 1.35) * 11.2) * orbScale;

    leftEdge[i] = { x: pts[i].x + nx * halfWidth, y: pts[i].y + ny * halfWidth };
    rightEdge[i] = { x: pts[i].x - nx * halfWidth, y: pts[i].y - ny * halfWidth };
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tail.x, tail.y);

  for (let i = 1; i < n - 1; i++) {
    const midX = (leftEdge[i].x + leftEdge[i + 1].x) * 0.5;
    const midY = (leftEdge[i].y + leftEdge[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(leftEdge[i].x, leftEdge[i].y, midX, midY);
  }
  ctx.lineTo(leftEdge[n - 1].x, leftEdge[n - 1].y);

  ctx.quadraticCurveTo(head.x, head.y, rightEdge[n - 1].x, rightEdge[n - 1].y);

  for (let i = n - 2; i >= 1; i--) {
    const midX = (rightEdge[i].x + rightEdge[i - 1].x) * 0.5;
    const midY = (rightEdge[i].y + rightEdge[i - 1].y) * 0.5;
    ctx.quadraticCurveTo(rightEdge[i].x, rightEdge[i].y, midX, midY);
  }
  ctx.lineTo(tail.x, tail.y);
  ctx.closePath();

  const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
  grad.addColorStop(0, withAlpha(color, 0));
  grad.addColorStop(0.45, withAlpha(color, 0.08));
  grad.addColorStop(0.82, withAlpha(color, 0.21));
  grad.addColorStop(1, withAlpha(color, 0.3));

  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

export const PursuitExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
}) => {
  const safeDuration = Math.max(1, durationSec);

  const [activePattern, setActivePattern] = useState<PursuitPattern>('infinity');
  const [remainingSec, setRemainingSec] = useState<number>(Math.ceil(safeDuration));
  const [hintHidden, setHintHidden] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const edgeBarFillRef = useRef<HTMLDivElement | null>(null);

  const onCueRef = useRef(onCue);
  const onCompleteRef = useRef(onComplete);
  onCueRef.current = onCue;
  onCompleteRef.current = onComplete;

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const themeRef = useRef(theme);
  themeRef.current = theme;

  const paletteRef = useRef<PaletteTokens>(readPaletteFromElement(null, theme));
  const sizeRef = useRef<{ width: number; height: number }>({
    width: 1280,
    height: 800,
  });
  const infinityLutRef = useRef<ArcLengthTable>(buildInfinityArcTable(1280, 800));

  // Timeline refs
  const elapsedRef = useRef<number>(0);
  const patternTimeRef = useRef<number>(0);
  const patternRef = useRef<PursuitPattern>('infinity');
  const manualLockedRef = useRef<boolean>(false);
  const lastFrameTimeRef = useRef<number | null>(null);
  const completedRef = useRef<boolean>(false);
  const hasFiredStartCueRef = useRef<boolean>(false);
  const hintHiddenRef = useRef<boolean>(false);
  const lastRemainingRef = useRef<number>(Math.ceil(safeDuration));

  // Smooth transition & ribbon trail refs
  const currentPosRef = useRef<Point>({ x: 640, y: 400 });
  const blendFromRef = useRef<Point | null>(null);
  const blendElapsedRef = useRef<number>(0);
  const blendDurationRef = useRef<number>(ENTRY_GLIDE_SEC);
  const blendUseSmoothstepRef = useRef<boolean>(true);
  const trailRef = useRef<TrailSample[]>([]);

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = sizeRef.current;
    if (width <= 0 || height <= 0) return;

    const metrics = getStageMetrics(width, height);
    const { orbScale } = metrics;
    const palette = paletteRef.current;
    ctx.clearRect(0, 0, width, height);

    drawGuideTrajectory(ctx, patternRef.current, metrics, palette);
    drawSmoothRibbonTrail(ctx, trailRef.current, palette.trail, orbScale);

    // Crisp proportionally-scaled target orb with gentle breathing aura
    const pos = currentPosRef.current;
    const breath = 1 + Math.sin(elapsedRef.current * 2.0) * 0.055;

    ctx.save();
    ctx.fillStyle = palette.orbOuter;
    ctx.globalAlpha = 0.15;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 28 * orbScale * breath, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.orbOuter;
    ctx.globalAlpha = 0.3;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 18 * orbScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.orbCore;
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 12.5 * orbScale, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = palette.orbCenterDot;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 3.4 * orbScale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, []);

  const switchPattern = useCallback(
    (nextPattern: PursuitPattern, manual: boolean, announce: boolean) => {
      if (manual) {
        manualLockedRef.current = true;
      }

      if (patternRef.current === nextPattern) {
        return;
      }

      blendFromRef.current = { ...currentPosRef.current };
      blendElapsedRef.current = 0;
      blendDurationRef.current = BLEND_DURATION_SEC;
      blendUseSmoothstepRef.current = false;
      patternRef.current = nextPattern;
      patternTimeRef.current = 0;
      trailRef.current = trailRef.current.slice(-4);
      setActivePattern(nextPattern);

      if (announce) {
        onCueRef.current('move', PATTERN_SPECS[nextPattern].voiceText);
      }

      if (isPausedRef.current) {
        const { width, height } = sizeRef.current;
        const pt = samplePatternPoint(
          nextPattern,
          0,
          width,
          height,
          infinityLutRef.current,
        );
        currentPosRef.current = pt;
        blendFromRef.current = null;
        blendElapsedRef.current = BLEND_DURATION_SEC;
        trailRef.current = [{ x: pt.x, y: pt.y, t: elapsedRef.current }];
        renderCanvas();
      }
    },
    [renderCanvas],
  );

  // Refresh palette when theme changes
  useEffect(() => {
    const frameId = requestAnimationFrame(() => {
      paletteRef.current = readPaletteFromElement(stageRef.current, theme);
      renderCanvas();
    });
    return () => cancelAnimationFrame(frameId);
  }, [theme, renderCanvas]);

  // Reset timeline when durationSec changes
  useEffect(() => {
    const dur = Math.max(1, durationSec);
    elapsedRef.current = 0;
    patternTimeRef.current = 0;
    patternRef.current = 'infinity';
    manualLockedRef.current = false;
    lastFrameTimeRef.current = null;
    completedRef.current = false;
    hasFiredStartCueRef.current = false;
    hintHiddenRef.current = false;
    lastRemainingRef.current = Math.ceil(dur);
    const { width, height } = sizeRef.current;
    const centerPt = { x: width / 2, y: height / 2 };
    currentPosRef.current = centerPt;
    blendFromRef.current = centerPt;
    blendElapsedRef.current = 0;
    blendDurationRef.current = ENTRY_GLIDE_SEC;
    blendUseSmoothstepRef.current = true;
    trailRef.current = [];
    setActivePattern('infinity');
    setHintHidden(false);
    setRemainingSec(Math.ceil(dur));
  }, [durationSec]);

  // Full-viewport high-DPI canvas & arc-length LUT sizing via ResizeObserver
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateSize = () => {
      // Read untransformed CSS layout box (clientWidth/clientHeight) so entering CSS scale transforms never shrink canvas buffer.
      const width = Math.max(
        240,
        Math.floor(stage.clientWidth || window.innerWidth),
      );
      const height = Math.max(
        240,
        Math.floor(stage.clientHeight || window.innerHeight),
      );
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

      sizeRef.current = { width, height };
      infinityLutRef.current = buildInfinityArcTable(width, height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);

      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      paletteRef.current = readPaletteFromElement(stage, themeRef.current);
      if (elapsedRef.current <= 0.001) {
        const centerPt = { x: width / 2, y: height / 2 };
        currentPosRef.current = centerPt;
        blendFromRef.current = centerPt;
        blendElapsedRef.current = 0;
        blendDurationRef.current = ENTRY_GLIDE_SEC;
        blendUseSmoothstepRef.current = true;
        trailRef.current = [{ x: centerPt.x, y: centerPt.y, t: 0 }];
      } else {
        const targetPt = samplePatternPoint(
          patternRef.current,
          patternTimeRef.current,
          width,
          height,
          infinityLutRef.current,
        );
        currentPosRef.current = targetPt;
        trailRef.current = [{ x: targetPt.x, y: targetPt.y, t: elapsedRef.current }];
      }
      renderCanvas();
    };

    updateSize();

    const observer = new ResizeObserver(() => {
      updateSize();
    });
    observer.observe(stage);

    return () => {
      observer.disconnect();
    };
  }, [renderCanvas]);

  // 60+ FPS delta-time animation loop
  useEffect(() => {
    let rafId = 0;
    const segmentSec = Math.max(8, safeDuration / PATTERN_ORDER.length);

    const tick = (now: number) => {
      if (completedRef.current) {
        return;
      }

      if (isPausedRef.current) {
        lastFrameTimeRef.current = null;
        rafId = requestAnimationFrame(tick);
        return;
      }

      if (lastFrameTimeRef.current === null) {
        lastFrameTimeRef.current = now;
      }

      if (!hasFiredStartCueRef.current) {
        hasFiredStartCueRef.current = true;
        onCueRef.current('move', '开始眼球平滑追视，头部不动，双眼跟随圆点');
      }

      const dt = Math.min(Math.max((now - lastFrameTimeRef.current) / 1000, 0), 0.1);
      lastFrameTimeRef.current = now;

      elapsedRef.current += dt;
      patternTimeRef.current += dt;

      if (!hintHiddenRef.current && elapsedRef.current >= HINT_FADE_SEC) {
        hintHiddenRef.current = true;
        setHintHidden(true);
      }

      if (elapsedRef.current >= safeDuration) {
        elapsedRef.current = safeDuration;
        if (edgeBarFillRef.current) {
          edgeBarFillRef.current.style.transform = 'scaleX(1)';
        }
        if (lastRemainingRef.current !== 0) {
          lastRemainingRef.current = 0;
          setRemainingSec(0);
        }
        renderCanvas();
        completedRef.current = true;
        onCompleteRef.current();
        return;
      }

      if (!manualLockedRef.current) {
        const segmentIndex =
          Math.floor(elapsedRef.current / segmentSec) % PATTERN_ORDER.length;
        const desiredPattern = PATTERN_ORDER[segmentIndex];
        if (desiredPattern !== patternRef.current) {
          switchPattern(desiredPattern, false, true);
        }
      }

      const { width, height } = sizeRef.current;
      const rawTarget = samplePatternPoint(
        patternRef.current,
        patternTimeRef.current,
        width,
        height,
        infinityLutRef.current,
      );

      let nextPos = rawTarget;
      const blendDur = blendDurationRef.current;
      if (blendFromRef.current && blendElapsedRef.current < blendDur) {
        blendElapsedRef.current += dt;
        const progress = blendElapsedRef.current / blendDur;
        const alpha = blendUseSmoothstepRef.current
          ? smoothstep(progress)
          : easeInOutCubic(progress);
        nextPos = {
          x: blendFromRef.current.x + (rawTarget.x - blendFromRef.current.x) * alpha,
          y: blendFromRef.current.y + (rawTarget.y - blendFromRef.current.y) * alpha,
        };
        if (blendElapsedRef.current >= blendDur) {
          blendFromRef.current = null;
        }
      }

      currentPosRef.current = nextPos;
      if (dt > 0) {
        const tNow = elapsedRef.current;
        trailRef.current.push({ x: nextPos.x, y: nextPos.y, t: tNow });
        const cutoff = tNow - TRAIL_WINDOW_SEC;
        while (trailRef.current.length > 2 && trailRef.current[0].t < cutoff) {
          trailRef.current.shift();
        }
      }

      const overallProgress = clamp(elapsedRef.current / safeDuration, 0, 1);
      if (edgeBarFillRef.current) {
        edgeBarFillRef.current.style.transform = `scaleX(${overallProgress.toFixed(4)})`;
      }

      const nextRemaining = Math.max(0, Math.ceil(safeDuration - elapsedRef.current));
      if (lastRemainingRef.current !== nextRemaining) {
        lastRemainingRef.current = nextRemaining;
        setRemainingSec(nextRemaining);
      }

      renderCanvas();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      lastFrameTimeRef.current = null;
    };
  }, [safeDuration, renderCanvas, switchPattern]);

  return (
    <div
      ref={stageRef}
      className="ta-fullscreen ta-optical-ambient"
      data-theme={theme}
    >
      <canvas
        ref={canvasRef}
        className="ta-pursuit-canvas"
        aria-label="眼球平滑追视全屏训练区域"
      />

      <div
        className={`ta-fade-hint ${hintHidden ? 'is-hidden' : ''}`}
        aria-hidden={hintHidden}
      >
        头部不动，眼球跟随圆点
      </div>

      <div className="ta-pursuit-dock">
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
        <span className="ta-dock-time tabular-nums">{remainingSec}s</span>
      </div>

      <div className="ta-edge-progress" aria-hidden="true">
        <div ref={edgeBarFillRef} className="ta-edge-progress-fill" />
      </div>
    </div>
  );
};
