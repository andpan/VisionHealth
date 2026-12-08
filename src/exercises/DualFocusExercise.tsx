import React, { useEffect, useId, useRef, useState } from 'react';
import type { ExerciseProps } from '../types/vision';
import './trainersB.css';

const NEAR_DURATION_MS = 5_000;
const FAR_DURATION_MS = 7_000;
const CYCLE_DURATION_MS = NEAR_DURATION_MS + FAR_DURATION_MS; // 12s

type FocusPhase = 'near' | 'far';

interface DualFocusUiState {
  phase: FocusPhase;
  cycleIndex: number;
  phaseRemainingSec: number;
  remainingTotalSec: number;
}

interface DualFocusMetrics {
  phase: FocusPhase;
  cycleIndex: number;
  phaseElapsedMs: number;
  phaseDurationMs: number;
  phaseRemainingSec: number;
  remainingTotalSec: number;
  phaseProgress: number;
  sessionProgress: number;
}

function computeMetrics(elapsedMs: number, totalMs: number): DualFocusMetrics {
  const safeElapsed = Math.min(totalMs, Math.max(0, elapsedMs));
  const cycleIndex = Math.floor(safeElapsed / CYCLE_DURATION_MS) + 1;
  const inCycleMs = safeElapsed % CYCLE_DURATION_MS;
  const isNear = inCycleMs < NEAR_DURATION_MS;
  const phase: FocusPhase = isNear ? 'near' : 'far';
  const phaseElapsedMs = isNear ? inCycleMs : inCycleMs - NEAR_DURATION_MS;
  const phaseDurationMs = isNear ? NEAR_DURATION_MS : FAR_DURATION_MS;

  return {
    phase,
    cycleIndex,
    phaseElapsedMs,
    phaseDurationMs,
    phaseRemainingSec: Math.max(0, Math.ceil((phaseDurationMs - phaseElapsedMs) / 1_000)),
    remainingTotalSec: Math.max(0, Math.ceil((totalMs - safeElapsed) / 1_000)),
    phaseProgress: Math.min(1, Math.max(0, phaseElapsedMs / phaseDurationMs)),
    sessionProgress: Math.min(1, Math.max(0, safeElapsed / totalMs)),
  };
}

export const DualFocusExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
}) => {
  const uid = useId().replace(/:/g, '');
  const sunGlowId = `${uid}-sun-glow`;
  const beamGradId = `${uid}-horizon-beam`;
  const mistGradId = `${uid}-horizon-mist`;

  const totalMs = Math.max(1_000, durationSec * 1_000);
  const totalCycles = Math.max(1, Math.ceil(durationSec / (CYCLE_DURATION_MS / 1_000)));

  const [uiState, setUiState] = useState<DualFocusUiState>(() => {
    const initial = computeMetrics(0, totalMs);
    return {
      phase: initial.phase,
      cycleIndex: initial.cycleIndex,
      phaseRemainingSec: initial.phaseRemainingSec,
      remainingTotalSec: initial.remainingTotalSec,
    };
  });

  // Direct DOM refs updated inside rAF (zero 60Hz React re-renders)
  const phaseFillRef = useRef<HTMLDivElement | null>(null);
  const edgeFillRef = useRef<HTMLDivElement | null>(null);
  const nearBreathRef = useRef<HTMLDivElement | null>(null);
  const farBreathRef = useRef<HTMLDivElement | null>(null);

  const elapsedMsRef = useRef<number>(0);
  const lastWallTimeRef = useRef<number | null>(null);
  const completedRef = useRef<boolean>(false);
  const lastCuedKeyRef = useRef<string | null>(null);
  const lastUiRef = useRef<DualFocusUiState>({
    phase: 'near',
    cycleIndex: 1,
    phaseRemainingSec: NEAR_DURATION_MS / 1_000,
    remainingTotalSec: durationSec,
  });

  const isPausedRef = useRef<boolean>(isPaused);
  const onCueRef = useRef(onCue);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    isPausedRef.current = isPaused;
    if (isPaused) {
      lastWallTimeRef.current = null;
    }
  }, [isPaused]);

  useEffect(() => {
    onCueRef.current = onCue;
  }, [onCue]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    elapsedMsRef.current = 0;
    lastWallTimeRef.current = null;
    completedRef.current = false;
    lastCuedKeyRef.current = null;

    const initial = computeMetrics(0, totalMs);
    const initialUi: DualFocusUiState = {
      phase: initial.phase,
      cycleIndex: initial.cycleIndex,
      phaseRemainingSec: initial.phaseRemainingSec,
      remainingTotalSec: initial.remainingTotalSec,
    };
    lastUiRef.current = initialUi;
    setUiState(initialUi);

    if (phaseFillRef.current) {
      phaseFillRef.current.style.transform = 'scaleX(1)';
    }
    if (edgeFillRef.current) {
      edgeFillRef.current.style.transform = 'scaleX(0)';
    }

    let rafId = 0;
    let active = true;

    const applyDirectDomMotion = (elapsedMs: number, metrics: DualFocusMetrics) => {
      if (phaseFillRef.current) {
        phaseFillRef.current.style.transform = `scaleX(${(1 - metrics.phaseProgress).toFixed(4)})`;
      }
      if (edgeFillRef.current) {
        edgeFillRef.current.style.transform = `scaleX(${metrics.sessionProgress.toFixed(4)})`;
      }

      // Gentle centered breathing micro-motion anchored at (50vw, 50vh)
      const tSec = elapsedMs / 1_000;
      if (nearBreathRef.current) {
        const nearScale = 1 + 0.02 * Math.sin(tSec * 1.35);
        nearBreathRef.current.style.transform = `scale(${nearScale.toFixed(4)})`;
      }
      if (farBreathRef.current) {
        const farScale = 1 + 0.024 * Math.sin(tSec * 0.82);
        farBreathRef.current.style.transform = `scale(${farScale.toFixed(4)})`;
      }
    };

    const advance = () => {
      if (!active || completedRef.current) {
        return;
      }

      if (isPausedRef.current) {
        lastWallTimeRef.current = null;
        return;
      }

      const now = Date.now();
      if (lastWallTimeRef.current === null) {
        lastWallTimeRef.current = now;
      } else {
        const delta = Math.max(0, now - lastWallTimeRef.current);
        lastWallTimeRef.current = now;
        elapsedMsRef.current = Math.min(totalMs, elapsedMsRef.current + delta);
      }

      const currentElapsed = elapsedMsRef.current;
      const metrics = computeMetrics(currentElapsed, totalMs);
      applyDirectDomMotion(currentElapsed, metrics);

      if (currentElapsed >= totalMs) {
        const finalUi: DualFocusUiState = {
          phase: metrics.phase,
          cycleIndex: metrics.cycleIndex,
          phaseRemainingSec: 0,
          remainingTotalSec: 0,
        };
        lastUiRef.current = finalUi;
        setUiState(finalUi);
        completedRef.current = true;
        onCompleteRef.current();
        return;
      }

      const cueKey = `${metrics.cycleIndex}:${metrics.phase}`;
      if (lastCuedKeyRef.current !== cueKey) {
        lastCuedKeyRef.current = cueKey;
        if (metrics.phase === 'near') {
          onCueRef.current('near', '看屏幕中央圆点');
        } else {
          onCueRef.current('far', '越过屏幕，看向六米外远处或墙面');
        }
      }

      const prev = lastUiRef.current;
      if (
        prev.phase !== metrics.phase ||
        prev.cycleIndex !== metrics.cycleIndex ||
        prev.phaseRemainingSec !== metrics.phaseRemainingSec ||
        prev.remainingTotalSec !== metrics.remainingTotalSec
      ) {
        const nextUi: DualFocusUiState = {
          phase: metrics.phase,
          cycleIndex: metrics.cycleIndex,
          phaseRemainingSec: metrics.phaseRemainingSec,
          remainingTotalSec: metrics.remainingTotalSec,
        };
        lastUiRef.current = nextUi;
        setUiState(nextUi);
      }
    };

    const tickFrame = () => {
      if (!active) {
        return;
      }
      advance();
      if (!completedRef.current) {
        rafId = window.requestAnimationFrame(tickFrame);
      }
    };

    rafId = window.requestAnimationFrame(tickFrame);
    const intervalId = window.setInterval(advance, 250);

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      window.clearInterval(intervalId);
    };
  }, [totalMs]);

  const isNear = uiState.phase === 'near';

  return (
    <div className="tb-stage df-stage" data-theme={theme} aria-live="polite">
      {/* Subtle full-screen atmospheric shift during far-gaze phase */}
      <div
        className={`df-far-wash ${isNear ? '' : 'df-far-wash--active'}`}
        aria-hidden="true"
      />

      {/* Both Near & Far visuals anchored strictly at exact (50vw, 50vh) */}
      <div className="df-visual-arena" aria-hidden="true">
        {/* Near-Focus: precision centered optical fixation reticle (strict 1:1) */}
        <div
          className={`df-near-target ${
            isNear ? 'df-near-target--active' : 'df-near-target--inactive'
          }`}
        >
          <div ref={nearBreathRef} className="df-live-breath">
            <svg className="df-near-svg" viewBox="0 0 260 260" preserveAspectRatio="xMidYMid meet">
              <circle className="df-near-ring-outer" cx="130" cy="130" r="102" />
              <circle className="df-near-ring-mid" cx="130" cy="130" r="64" />
              <circle className="df-near-ring-inner" cx="130" cy="130" r="28" />
              <line className="df-near-crosshair" x1="130" y1="38" x2="130" y2="56" />
              <line className="df-near-crosshair" x1="130" y1="204" x2="130" y2="222" />
              <line className="df-near-crosshair" x1="38" y1="130" x2="56" y2="130" />
              <line className="df-near-crosshair" x1="204" y1="130" x2="222" y2="130" />
              <circle className="df-near-core" cx="130" cy="130" r="6.5" />
              <circle className="df-near-microdot" cx="130" cy="130" r="2" />
            </svg>
          </div>
        </div>

        {/* Far-Focus: center-origin expanding concentric rings + feather-faded horizon beam */}
        <div
          className={`df-far-motif ${
            !isNear ? 'df-far-motif--active' : 'df-far-motif--inactive'
          }`}
        >
          <div ref={farBreathRef} className="df-live-breath">
            <svg className="df-far-svg" viewBox="0 0 880 480" preserveAspectRatio="xMidYMid meet">
              <defs>
                <radialGradient
                  id={sunGlowId}
                  gradientUnits="userSpaceOnUse"
                  cx="440"
                  cy="240"
                  r="144"
                >
                  <stop offset="0%" stopColor="var(--target-primary)" stopOpacity="0.22" />
                  <stop offset="52%" stopColor="var(--target-primary)" stopOpacity="0.08" />
                  <stop offset="100%" stopColor="var(--target-primary)" stopOpacity="0" />
                </radialGradient>
                <linearGradient
                  id={beamGradId}
                  gradientUnits="userSpaceOnUse"
                  x1="20"
                  y1="240"
                  x2="860"
                  y2="240"
                >
                  <stop offset="0%" stopColor="var(--target-primary)" stopOpacity="0" />
                  <stop offset="22%" stopColor="var(--target-primary)" stopOpacity="0.18" />
                  <stop offset="50%" stopColor="var(--target-primary)" stopOpacity="0.45" />
                  <stop offset="78%" stopColor="var(--target-primary)" stopOpacity="0.18" />
                  <stop offset="100%" stopColor="var(--target-primary)" stopOpacity="0" />
                </linearGradient>
                <linearGradient
                  id={mistGradId}
                  gradientUnits="userSpaceOnUse"
                  x1="20"
                  y1="240"
                  x2="860"
                  y2="240"
                >
                  <stop offset="0%" stopColor="var(--target-primary)" stopOpacity="0" />
                  <stop offset="50%" stopColor="var(--target-primary)" stopOpacity="0.12" />
                  <stop offset="100%" stopColor="var(--target-primary)" stopOpacity="0" />
                </linearGradient>
              </defs>

              {/* Soft circular center horizon glow (strict 1:1 circle, never squashed) */}
              <circle cx="440" cy="240" r="144" fill={`url(#${sunGlowId})`} />

              {/* Concentric expanding distance rings radiating from (440, 240) */}
              <circle
                className="df-far-ring"
                cx="440"
                cy="240"
                r="74"
                strokeWidth="1.25"
                strokeOpacity="0.28"
              />
              <circle
                className="df-far-ring"
                cx="440"
                cy="240"
                r="134"
                strokeWidth="1.1"
                strokeOpacity="0.17"
              />
              <circle
                className="df-far-ring"
                cx="440"
                cy="240"
                r="196"
                strokeWidth="1"
                strokeOpacity="0.1"
              />
              <circle
                className="df-far-ring"
                cx="440"
                cy="240"
                r="236"
                strokeWidth="0.9"
                strokeOpacity="0.07"
                strokeDasharray="4 9"
              />

              {/* Seamless feather-faded horizontal atmospheric horizon beam */}
              <line
                x1="20"
                y1="240"
                x2="860"
                y2="240"
                stroke={`url(#${mistGradId})`}
                strokeWidth="12"
                strokeLinecap="round"
              />
              <line
                x1="20"
                y1="240"
                x2="860"
                y2="240"
                stroke={`url(#${beamGradId})`}
                strokeWidth="1.35"
                strokeLinecap="round"
              />

              {/* Delicate shared optical center reference */}
              <circle className="df-far-center-dot" cx="440" cy="240" r="3.5" />
            </svg>
          </div>
        </div>
      </div>

      {/* Smooth cross-fading Chinese prompt below center arena */}
      <div className="df-prompt-stack">
        <div
          className={`df-prompt ${isNear ? 'df-prompt--active' : 'df-prompt--inactive'}`}
          aria-hidden={!isNear}
        >
          <h3 className="df-prompt-title">注视屏幕中央圆点</h3>
          <p className="df-prompt-sub">轻柔看清中心细环与微点，自然呼吸</p>
        </div>
        <div
          className={`df-prompt ${!isNear ? 'df-prompt--active' : 'df-prompt--inactive'}`}
          aria-hidden={isNear}
        >
          <h3 className="df-prompt-title">望向屏幕后方远处</h3>
          <p className="df-prompt-sub">越过屏幕看向 6 米外墙面或窗外，听提示音切换</p>
        </div>
      </div>

      {/* Minimal floating bottom-center dock */}
      <div className="tb-floating-dock tb-floating-dock--pinned" role="status">
        <span className="tb-dock-label tb-dock-accent">
          {isNear ? '近焦' : '远焦'} · {uiState.phaseRemainingSec}s
        </span>
        <div
          className="df-phase-track"
          role="progressbar"
          aria-valuenow={uiState.phaseRemainingSec}
          aria-valuemin={0}
          aria-valuemax={isNear ? NEAR_DURATION_MS / 1_000 : FAR_DURATION_MS / 1_000}
          aria-label={isNear ? '近焦阶段进度' : '远焦阶段进度'}
        >
          <div
            ref={phaseFillRef}
            className={`df-phase-fill ${isNear ? '' : 'df-phase-fill--far'}`}
          />
        </div>
        <span className="tb-dock-divider" aria-hidden="true" />
        <span className="tb-dock-label tabular-nums">
          第 {Math.min(uiState.cycleIndex, totalCycles)}/{totalCycles} 轮
        </span>
        <span className="tb-dock-divider" aria-hidden="true" />
        <span className="tb-dock-timer">
          {isPaused ? '已暂停 · ' : ''}
          {uiState.remainingTotalSec}s
        </span>
      </div>

      {/* Thin 2px bottom edge progress bar (driven directly via DOM ref) */}
      <div className="tb-edge-progress" aria-hidden="true">
        <div ref={edgeFillRef} className="tb-edge-progress-fill" />
      </div>
    </div>
  );
};
