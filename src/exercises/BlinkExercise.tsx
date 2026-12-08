import React, { useEffect, useId, useRef, useState } from 'react';
import type { AudioCueType, ExerciseProps } from '../types/vision';
import './trainersA.css';

type BlinkPhaseId = 'close' | 'squeeze' | 'open';

interface BlinkPhaseSpec {
  id: BlinkPhaseId;
  startSec: number;
  endSec: number;
  label: string;
  cue: AudioCueType;
  voiceText: string;
}

const CYCLE_DURATION_SEC = 6.0;

const BLINK_PHASES: readonly BlinkPhaseSpec[] = [
  {
    id: 'close',
    startSec: 0.0,
    endSec: 2.0,
    label: '轻闭双眼',
    cue: 'close',
    voiceText: '轻轻闭上双眼',
  },
  {
    id: 'squeeze',
    startSec: 2.0,
    endSec: 3.0,
    label: '轻轻挤眼',
    cue: 'squeeze',
    voiceText: '轻轻挤一下眼皮',
  },
  {
    id: 'open',
    startSec: 3.0,
    endSec: 6.0,
    label: '自然睁眼',
    cue: 'open',
    voiceText: '睁开双眼，自然放松',
  },
];

const RING_RADIUS = 114;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

// Anatomical eyelid Bezier control points (center y=130):
// Upper travels 85% downward (82 -> 153.4), lower rises 15% upward (166 -> 153.4).
const UPPER_OPEN_CTRL_Y = 82;
const LOWER_OPEN_CTRL_Y = 166;
const CLOSED_MEET_CTRL_Y = 153.4;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function easeInOutCubic(t: number): number {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function getPhaseForCycleTime(cycleTime: number): BlinkPhaseSpec {
  if (cycleTime < 2.0) return BLINK_PHASES[0];
  if (cycleTime < 3.0) return BLINK_PHASES[1];
  return BLINK_PHASES[2];
}

export const BlinkExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
}) => {
  const safeDuration = Math.max(1, durationSec);
  const clipId = useId();

  const [phaseId, setPhaseId] = useState<BlinkPhaseId>('close');
  const [cycleNumber, setCycleNumber] = useState<number>(1);
  const [remainingSec, setRemainingSec] = useState<number>(Math.ceil(safeDuration));

  const onCueRef = useRef(onCue);
  const onCompleteRef = useRef(onComplete);
  onCueRef.current = onCue;
  onCompleteRef.current = onComplete;

  const isPausedRef = useRef(isPaused);
  isPausedRef.current = isPaused;

  const elapsedRef = useRef<number>(0);
  const lastFrameTimeRef = useRef<number | null>(null);
  const completedRef = useRef<boolean>(false);
  const lastPhaseKeyRef = useRef<string>('');
  const lastRemainingRef = useRef<number>(Math.ceil(safeDuration));
  const lastCycleRef = useRef<number>(1);

  // Direct SVG & progress DOM refs for zero-jank 60+ FPS animation
  const outerHaloRef = useRef<SVGCircleElement | null>(null);
  const innerHaloRef = useRef<SVGCircleElement | null>(null);
  const squeezeRingRef = useRef<SVGCircleElement | null>(null);
  const progressArcRef = useRef<SVGCircleElement | null>(null);
  const clipPathRef = useRef<SVGPathElement | null>(null);
  const upperLidRef = useRef<SVGPathElement | null>(null);
  const lowerLidRef = useRef<SVGPathElement | null>(null);
  const irisGroupRef = useRef<SVGGElement | null>(null);
  const squeezeGroupRef = useRef<SVGGElement | null>(null);
  const phaseLineFillRef = useRef<HTMLDivElement | null>(null);
  const edgeBarFillRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const dur = Math.max(1, durationSec);
    elapsedRef.current = 0;
    lastFrameTimeRef.current = null;
    completedRef.current = false;
    lastPhaseKeyRef.current = '';
    lastCycleRef.current = 1;
    lastRemainingRef.current = Math.ceil(dur);
    setPhaseId('close');
    setCycleNumber(1);
    setRemainingSec(Math.ceil(dur));
  }, [durationSec]);

  useEffect(() => {
    let rafId = 0;

    const applyVisualFrame = (elapsed: number) => {
      const clampedElapsed = clamp(elapsed, 0, safeDuration);
      const cycleTime = clampedElapsed % CYCLE_DURATION_SEC;
      const phase = getPhaseForCycleTime(cycleTime);
      const phaseDuration = phase.endSec - phase.startSec;
      const phaseProgress = clamp((cycleTime - phase.startSec) / phaseDuration, 0, 1);

      let openness = 1;
      let squeeze = 0;
      let haloScale = 1;

      if (phase.id === 'close') {
        // Anatomically natural close: faster gentle cubic ease-in-out over 0.85s, then calm rest
        const closeT = easeInOutCubic(clamp(cycleTime / 0.85, 0, 1));
        openness = 1 - closeT;
        squeeze = 0;
        haloScale = 1.0 - closeT * 0.09;
      } else if (phase.id === 'squeeze') {
        // Gentle concentric inward squeeze pulse (smooth sine bell 0 -> 1 -> 0)
        openness = 0;
        squeeze = Math.sin(phaseProgress * Math.PI);
        haloScale = 0.91 - squeeze * 0.07;
      } else {
        // Relaxed opening over 1.10s with calm breath that settles smoothly back to 1.0 at t=6.0
        const openT = easeInOutCubic(clamp((cycleTime - 3.0) / 1.1, 0, 1));
        openness = openT;
        squeeze = 0;
        const calmBreath = Math.sin(phaseProgress * Math.PI) * 0.045;
        haloScale = 0.91 + openT * 0.09 + calmBreath;
      }

      const squeezeInset = squeeze * 4.2;
      const xLeft = 72 + squeezeInset;
      const xRight = 188 - squeezeInset;
      const midY = 130;

      // Subtle inward/upward press during gentle squeeze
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
          clamp(openness * 1.15, 0, 1).toFixed(3),
        );
      }
      if (squeezeGroupRef.current) {
        squeezeGroupRef.current.setAttribute(
          'opacity',
          (squeeze * 0.62).toFixed(3),
        );
      }

      if (outerHaloRef.current) {
        outerHaloRef.current.setAttribute('r', (98 * haloScale).toFixed(2));
        outerHaloRef.current.setAttribute(
          'opacity',
          (0.42 + haloScale * 0.24 + squeeze * 0.08).toFixed(3),
        );
      }
      if (innerHaloRef.current) {
        innerHaloRef.current.setAttribute('r', (75 * haloScale).toFixed(2));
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
        squeezeRingRef.current.setAttribute(
          'r',
          (84 - squeeze * 14).toFixed(2),
        );
        squeezeRingRef.current.setAttribute(
          'opacity',
          (squeeze * 0.48).toFixed(3),
        );
        squeezeRingRef.current.setAttribute(
          'stroke-width',
          (1.2 + squeeze * 1.3).toFixed(2),
        );
      }

      const overallProgress = clamp(clampedElapsed / safeDuration, 0, 1);
      if (progressArcRef.current) {
        const dashOffset = RING_CIRCUMFERENCE * (1 - overallProgress);
        progressArcRef.current.setAttribute(
          'stroke-dashoffset',
          dashOffset.toFixed(2),
        );
      }

      if (phaseLineFillRef.current) {
        phaseLineFillRef.current.style.transform = `scaleX(${phaseProgress.toFixed(4)})`;
      }
      if (edgeBarFillRef.current) {
        edgeBarFillRef.current.style.transform = `scaleX(${overallProgress.toFixed(4)})`;
      }
    };

    applyVisualFrame(elapsedRef.current);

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

      if (elapsedRef.current >= safeDuration) {
        elapsedRef.current = safeDuration;
        applyVisualFrame(safeDuration);
        if (lastRemainingRef.current !== 0) {
          lastRemainingRef.current = 0;
          setRemainingSec(0);
        }
        completedRef.current = true;
        onCompleteRef.current();
        return;
      }

      const currentElapsed = elapsedRef.current;
      const cycleIdx = Math.floor(currentElapsed / CYCLE_DURATION_SEC) + 1;
      const cycleTime = currentElapsed % CYCLE_DURATION_SEC;
      const phase = getPhaseForCycleTime(cycleTime);
      const phaseKey = `${cycleIdx}:${phase.id}`;

      if (lastPhaseKeyRef.current !== phaseKey) {
        lastPhaseKeyRef.current = phaseKey;
        setPhaseId(phase.id);
        onCueRef.current(phase.cue, phase.voiceText);
      }

      if (lastCycleRef.current !== cycleIdx) {
        lastCycleRef.current = cycleIdx;
        setCycleNumber(cycleIdx);
      }

      const nextRemaining = Math.max(0, Math.ceil(safeDuration - currentElapsed));
      if (lastRemainingRef.current !== nextRemaining) {
        lastRemainingRef.current = nextRemaining;
        setRemainingSec(nextRemaining);
      }

      applyVisualFrame(currentElapsed);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      lastFrameTimeRef.current = null;
    };
  }, [safeDuration]);

  const totalCycles = Math.max(1, Math.ceil(safeDuration / CYCLE_DURATION_SEC));

  return (
    <div
      className="ta-fullscreen ta-optical-ambient ta-blink-root"
      data-theme={theme}
      aria-label="深度完整眨眼训练"
    >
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

          {/* Outer calm session progress ring (unified serene sage/forest palette) */}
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

          {/* Serene breathing halos */}
          <circle
            ref={outerHaloRef}
            cx="130"
            cy="130"
            r="98"
            fill="var(--target-glow)"
            opacity="0.65"
          />
          <circle
            ref={innerHaloRef}
            cx="130"
            cy="130"
            r="75"
            fill="var(--highlight)"
            stroke="var(--target-primary)"
            strokeOpacity="0.38"
            strokeWidth="1.25"
          />

          {/* Smooth concentric inward squeeze ring (zero color switch) */}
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

          {/* Eye interior clipped inside opening eyelid contour */}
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

          {/* Subtle unified-palette squeeze corner accents (smooth sine opacity) */}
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
        </svg>
      </div>

      <div className="ta-blink-cue" role="status" aria-live="polite">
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

      <div className="ta-bottom-meta tabular-nums">
        <span>
          第 <strong>{cycleNumber}</strong> / {totalCycles} 轮
        </span>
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
