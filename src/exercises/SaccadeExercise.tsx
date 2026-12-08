import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { ExerciseProps } from '../types/vision';
import './trainersA.css';

interface SaccadeAnchor {
  id: number;
  label: string;
  ox: number; // -1 = left, 0 = center, +1 = right
  oy: number; // -1 = top, 0 = center, +1 = bottom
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

interface SaccadeColors {
  comet: string;
  guide: string;
}

const STEP_DURATION_SEC = 1.8;
const COMET_DURATION_SEC = 0.28;
const HINT_FADE_SEC = 4.0;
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

/**
 * Balanced 16-step non-adjacent saccade sequence.
 * Every consecutive jump has circular distance 3 or 4 across the optical field.
 */
const JUMP_SEQUENCE: readonly number[] = [
  7, 3, 0, 4, 1, 5, 2, 6, 3, 7, 4, 0, 5, 1, 6, 2,
];

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return 1 - Math.pow(1 - c, 3);
}

/**
 * Evaluates cubic-bezier(0.4, 0, 0.2, 1) cleanly via Newton-Raphson solver
 * so the canvas guiding gaze comet matches CSS ease-in-out motion identically.
 */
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
 * Centered ergonomic Optical Field inside 100vw x 100vh:
 * - Guarantees >= 98px top & bottom clearance (zero collision with floating HUD)
 * - Caps width & aspect ratio (<= 1.85) so 2K/4K/ultrawide screens never strain the neck
 */
function computeOpticalField(width: number, height: number): OpticalField {
  const rawW =
    width < 640
      ? Math.max(200, width - 88)
      : Math.min(width - 144, Math.max(520, Math.min(width * 0.76, 1240)));
  const fieldH = Math.max(
    180,
    Math.min(height - 196, Math.max(340, Math.min(height * 0.66, 720))),
  );
  const fieldW = Math.max(200, Math.min(rawW, fieldH * 1.85));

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

function readSaccadeColors(
  el: HTMLElement | null,
  theme: 'day' | 'night',
): SaccadeColors {
  const fallback: SaccadeColors =
    theme === 'night'
      ? { comet: '#6BA895', guide: '#555E58' }
      : { comet: '#2E7D6B', guide: '#BFC9BC' };

  if (!el || typeof window === 'undefined') return fallback;
  const cs = window.getComputedStyle(el);
  return {
    comet: cs.getPropertyValue('--target-primary').trim() || fallback.comet,
    guide: cs.getPropertyValue('--border-strong').trim() || fallback.guide,
  };
}

function evalQuadBezier(p0: Point, pc: Point, p1: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * pc.x + t * t * p1.x,
    y: mt * mt * p0.y + 2 * mt * t * pc.y + t * t * p1.y,
  };
}

export const SaccadeExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
}) => {
  const safeDuration = Math.max(1, durationSec);

  const [stepIndex, setStepIndex] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number>(Math.ceil(safeDuration));
  const [hintHidden, setHintHidden] = useState<boolean>(false);
  const [field, setField] = useState<OpticalField>(() =>
    computeOpticalField(
      typeof window !== 'undefined' ? window.innerWidth : 1280,
      typeof window !== 'undefined' ? window.innerHeight : 800,
    ),
  );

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

  const colorsRef = useRef<SaccadeColors>(readSaccadeColors(null, theme));
  const fieldRef = useRef<OpticalField>(field);

  const elapsedRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number | null>(null);
  const completedRef = useRef<boolean>(false);
  const lastStepFiredRef = useRef<number>(-1);
  const hintHiddenRef = useRef<boolean>(false);
  const lastRemainingRef = useRef<number>(Math.ceil(safeDuration));

  // Permanently mounted SVG ref arrays indexed by anchor.id (0..7)
  const pulse1Refs = useRef<Array<SVGCircleElement | null>>([]);
  const pulse2Refs = useRef<Array<SVGCircleElement | null>>([]);
  const holdArcRefs = useRef<Array<SVGCircleElement | null>>([]);

  /**
   * Draws crisp 1px pixel-space dashed guide lines (strictly 1:1 undistorted on
   * every viewport aspect ratio) plus the whisper-soft guiding gaze comet.
   */
  const drawCanvasFrame = useCallback((step: number, stepTime: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const f = fieldRef.current;
    const colors = colorsRef.current;
    ctx.clearRect(0, 0, f.width, f.height);

    // 1. Crisp 1px pixel-space dashed opposite & diagonal guide lines
    const leftX = f.cx - f.halfW;
    const rightX = f.cx + f.halfW;
    const topY = f.cy - f.halfH;
    const bottomY = f.cy + f.halfH;

    ctx.save();
    ctx.strokeStyle = withAlpha(colors.guide, 0.36);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 8]);
    ctx.beginPath();
    // Horizontal & vertical axes
    ctx.moveTo(leftX, f.cy);
    ctx.lineTo(rightX, f.cy);
    ctx.moveTo(f.cx, topY);
    ctx.lineTo(f.cx, bottomY);
    // Diagonals
    ctx.moveTo(leftX, topY);
    ctx.lineTo(rightX, bottomY);
    ctx.moveTo(rightX, topY);
    ctx.lineTo(leftX, bottomY);
    ctx.stroke();
    ctx.restore();

    // 2. Whisper-soft guiding gaze comet during active transition window (0..280ms)
    // On step 0, launches from exact screen center (50vw, 50vh) so gaze glides seamlessly from the Center Anchor Bridge.
    if (step < 0 || stepTime < 0 || stepTime >= COMET_DURATION_SEC) {
      return;
    }

    const nextId = JUMP_SEQUENCE[step % JUMP_SEQUENCE.length];
    const p0: Point =
      step === 0
        ? { x: f.cx, y: f.cy }
        : getAnchorPoint(JUMP_SEQUENCE[(step - 1) % JUMP_SEQUENCE.length], f);
    const p1 = getAnchorPoint(nextId, f);

    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const liftDir = step % 2 === 0 ? 1 : -1;
    const arcLift = Math.min(20, dist * 0.028) * liftDir;
    const pc: Point = {
      x: (p0.x + p1.x) * 0.5 + nx * arcLift,
      y: (p0.y + p1.y) * 0.5 + ny * arcLift,
    };

    const rawT = clamp(stepTime / COMET_DURATION_SEC, 0, 1);
    const headT = easeStandardMaterial(rawT);
    const tailT = easeStandardMaterial(Math.max(0, rawT - 0.32));

    const fadeIn = clamp(rawT / 0.18, 0, 1);
    const fadeOut = clamp((1 - rawT) / 0.28, 0, 1);
    const envelope = fadeIn * fadeOut;
    if (envelope <= 0.005) return;

    const headPt = evalQuadBezier(p0, pc, p1, headT);
    const tailPt = evalQuadBezier(p0, pc, p1, tailT);

    ctx.save();
    const segments = 14;
    ctx.beginPath();
    for (let i = 0; i <= segments; i++) {
      const s = tailT + ((headT - tailT) * i) / segments;
      const pt = evalQuadBezier(p0, pc, p1, s);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }

    const grad = ctx.createLinearGradient(tailPt.x, tailPt.y, headPt.x, headPt.y);
    grad.addColorStop(0, withAlpha(colors.comet, 0));
    grad.addColorStop(0.65, withAlpha(colors.comet, 0.18 * envelope));
    grad.addColorStop(1, withAlpha(colors.comet, 0.42 * envelope));

    ctx.strokeStyle = grad;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.fillStyle = withAlpha(colors.comet, 0.2 * envelope);
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = withAlpha(colors.comet, 0.62 * envelope);
    ctx.beginPath();
    ctx.arc(headPt.x, headPt.y, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, []);

  // Refresh palette & redraw guides on theme toggle
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      colorsRef.current = readSaccadeColors(stageRef.current, theme);
      const step = Math.floor(elapsedRef.current / STEP_DURATION_SEC);
      const stepTime = elapsedRef.current % STEP_DURATION_SEC;
      drawCanvasFrame(step, stepTime);
    });
    return () => cancelAnimationFrame(id);
  }, [theme, drawCanvasFrame]);

  // Keep high-DPI canvas & centered ergonomic optical field synced on resize
  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const updateSize = () => {
      // Read untransformed CSS layout box (clientWidth/clientHeight) so entering CSS scale transforms never skew coordinates.
      const width = Math.max(
        240,
        Math.floor(stage.clientWidth || window.innerWidth),
      );
      const height = Math.max(
        240,
        Math.floor(stage.clientHeight || window.innerHeight),
      );
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

      const nextField = computeOpticalField(width, height);
      fieldRef.current = nextField;
      setField(nextField);
      colorsRef.current = readSaccadeColors(stage, themeRef.current);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const step = Math.floor(elapsedRef.current / STEP_DURATION_SEC);
      const stepTime = elapsedRef.current % STEP_DURATION_SEC;
      drawCanvasFrame(step, stepTime);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [drawCanvasFrame]);

  useEffect(() => {
    const dur = Math.max(1, durationSec);
    elapsedRef.current = 0;
    lastFrameTimeRef.current = null;
    completedRef.current = false;
    lastStepFiredRef.current = -1;
    hintHiddenRef.current = false;
    lastRemainingRef.current = Math.ceil(dur);
    setStepIndex(0);
    setHintHidden(false);
    setRemainingSec(Math.ceil(dur));
  }, [durationSec]);

  useEffect(() => {
    let rafId = 0;

    const updateVisualPulse = (elapsed: number) => {
      const currentStep = Math.floor(elapsed / STEP_DURATION_SEC);
      const activeId = JUMP_SEQUENCE[currentStep % JUMP_SEQUENCE.length];
      const stepTime = elapsed % STEP_DURATION_SEC;
      const stepProgress = clamp(stepTime / STEP_DURATION_SEC, 0, 1);

      const pulseStart = 0.1;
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

      drawCanvasFrame(currentStep, stepTime);

      const overallProgress = clamp(elapsed / safeDuration, 0, 1);
      if (edgeBarFillRef.current) {
        edgeBarFillRef.current.style.transform = `scaleX(${overallProgress.toFixed(4)})`;
      }
    };

    updateVisualPulse(elapsedRef.current);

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

      const dt = Math.min(Math.max((now - lastFrameTimeRef.current) / 1000, 0), 0.1);
      lastFrameTimeRef.current = now;
      elapsedRef.current += dt;

      if (!hintHiddenRef.current && elapsedRef.current >= HINT_FADE_SEC) {
        hintHiddenRef.current = true;
        setHintHidden(true);
      }

      if (elapsedRef.current >= safeDuration) {
        elapsedRef.current = safeDuration;
        updateVisualPulse(safeDuration);
        if (lastRemainingRef.current !== 0) {
          lastRemainingRef.current = 0;
          setRemainingSec(0);
        }
        completedRef.current = true;
        onCompleteRef.current();
        return;
      }

      const currentElapsed = elapsedRef.current;
      const currentStep = Math.floor(currentElapsed / STEP_DURATION_SEC);

      if (currentStep !== lastStepFiredRef.current) {
        lastStepFiredRef.current = currentStep;
        setStepIndex(currentStep);
        onCueRef.current('tick');
      }

      const nextRemaining = Math.max(0, Math.ceil(safeDuration - currentElapsed));
      if (lastRemainingRef.current !== nextRemaining) {
        lastRemainingRef.current = nextRemaining;
        setRemainingSec(nextRemaining);
      }

      updateVisualPulse(currentElapsed);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      lastFrameTimeRef.current = null;
    };
  }, [safeDuration, drawCanvasFrame]);

  const activeAnchorId = JUMP_SEQUENCE[stepIndex % JUMP_SEQUENCE.length];
  const activeAnchor = SACCADE_ANCHORS[activeAnchorId];
  const totalSteps = Math.max(1, Math.ceil(safeDuration / STEP_DURATION_SEC));

  return (
    <div
      ref={stageRef}
      className="ta-fullscreen ta-optical-ambient"
      data-theme={theme}
      aria-label="四向与对角快速扫视全屏训练区域"
    >
      <div
        className={`ta-fade-hint ${hintHidden ? 'is-hidden' : ''}`}
        aria-hidden={hintHidden}
      >
        保持头部静止，视线顺着柔和光晕切换至高亮圆环
      </div>

      {/* High-DPI pixel-space canvas: crisp 1px dashed guide lines + guiding gaze comet */}
      <canvas
        ref={canvasRef}
        className="ta-saccade-canvas"
        aria-hidden="true"
      />

      {/* Subtle center posture reference cross */}
      <div className="ta-saccade-center-cross" aria-hidden="true">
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

      {/* 8 permanently mounted 1:1 anchor rings aligned to centered ergonomic Optical Field */}
      {SACCADE_ANCHORS.map((anchor) => {
        const isActive = anchor.id === activeAnchorId;
        const pt = getAnchorPoint(anchor.id, field);
        return (
          <div
            key={anchor.id}
            className={`ta-saccade-anchor ${isActive ? 'is-active' : ''}`}
            style={{
              left: `${pt.x}px`,
              top: `${pt.y}px`,
            }}
            aria-hidden={!isActive}
          >
            <svg viewBox="0 0 68 68" role="presentation">
              {/* Permanently mounted idle ring layer */}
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

              {/* Permanently mounted concentric pulse & rhythm arc layer */}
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

              {/* Permanently mounted active bloom core layer */}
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
      <div className="ta-bottom-meta tabular-nums">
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
          剩余 <strong>{remainingSec}s</strong>
        </span>
      </div>

      <div className="ta-edge-progress" aria-hidden="true">
        <div ref={edgeBarFillRef} className="ta-edge-progress-fill" />
      </div>
    </div>
  );
};
