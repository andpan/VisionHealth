import React, { useEffect, useRef, useState } from 'react';
import type { ExerciseProps } from '../types/vision';
import './trainersB.css';

// Natural asymmetric human breathing cadence: 4.0s inhale -> 0.6s calm apex -> 5.4s exhale
const INHALE_MS = 4_000;
const APEX_HOLD_MS = 600;
const EXHALE_MS = 5_400;
const BREATH_CYCLE_MS = INHALE_MS + APEX_HOLD_MS + EXHALE_MS; // 10.0s

// Layered atmospheric phase lag offsets (ms) for organic ripple feel
const OUTER_RING_LAG_MS = 340;
const OUTER_AURA_LAG_MS = 680;

type BreathPhase = 'inhale' | 'exhale';

interface ClosedRestUiState {
  remainingSec: number;
  breathPhase: BreathPhase;
  phaseRemainingSec: number;
}

/**
 * Returns normalized organic breathing depth in [0, 1] at any elapsed timestamp.
 * 0.0–4.0s: smooth cosine inhale (0 -> 1)
 * 4.0–4.6s: serene apex float (~1)
 * 4.6–10.0s: unhurried cosine exhale (1 -> 0)
 */
function sampleBreathCurve(timeMs: number): number {
  const safeMs = Math.max(0, timeMs);
  const inCycle = safeMs % BREATH_CYCLE_MS;

  if (inCycle < INHALE_MS) {
    const t = inCycle / INHALE_MS;
    return 0.5 - 0.5 * Math.cos(Math.PI * t);
  }

  if (inCycle < INHALE_MS + APEX_HOLD_MS) {
    const holdT = (inCycle - INHALE_MS) / APEX_HOLD_MS;
    return 1 + 0.012 * Math.sin(Math.PI * holdT);
  }

  const exhaleElapsed = inCycle - INHALE_MS - APEX_HOLD_MS;
  const t = exhaleElapsed / EXHALE_MS;
  return 0.5 + 0.5 * Math.cos(Math.PI * t);
}

function computeDiscreteUi(elapsedMs: number, totalMs: number): ClosedRestUiState {
  const safeElapsed = Math.min(totalMs, Math.max(0, elapsedMs));
  const inCycle = safeElapsed % BREATH_CYCLE_MS;
  const remainingSec = Math.max(0, Math.ceil((totalMs - safeElapsed) / 1_000));

  if (inCycle < INHALE_MS + APEX_HOLD_MS) {
    const inhaleRemMs = Math.max(0, INHALE_MS - inCycle);
    return {
      remainingSec,
      breathPhase: 'inhale',
      phaseRemainingSec: Math.max(1, Math.ceil(inhaleRemMs / 1_000)),
    };
  }

  const exhaleElapsed = inCycle - INHALE_MS - APEX_HOLD_MS;
  return {
    remainingSec,
    breathPhase: 'exhale',
    phaseRemainingSec: Math.max(1, Math.ceil((EXHALE_MS - exhaleElapsed) / 1_000)),
  };
}

export const ClosedEyeRest: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
}) => {
  const totalMs = Math.max(1_000, durationSec * 1_000);
  const enableMidpointCue = durationSec >= 20;

  const [uiState, setUiState] = useState<ClosedRestUiState>(() => computeDiscreteUi(0, totalMs));

  // Direct DOM refs updated inside rAF (zero 60Hz React re-renders)
  const outerAuraRef = useRef<HTMLDivElement | null>(null);
  const outerRingRef = useRef<HTMLDivElement | null>(null);
  const innerRingRef = useRef<HTMLDivElement | null>(null);
  const edgeFillRef = useRef<HTMLDivElement | null>(null);

  const elapsedMsRef = useRef<number>(0);
  const lastWallTimeRef = useRef<number | null>(null);
  const startedCueFiredRef = useRef<boolean>(false);
  const midpointCueFiredRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);
  const lastUiRef = useRef<ClosedRestUiState>(computeDiscreteUi(0, totalMs));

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
    startedCueFiredRef.current = false;
    midpointCueFiredRef.current = false;
    completedRef.current = false;

    const initialUi = computeDiscreteUi(0, totalMs);
    lastUiRef.current = initialUi;
    setUiState(initialUi);

    const applyDirectDomMotion = (currentElapsed: number) => {
      const innerDepth = sampleBreathCurve(currentElapsed);
      const midDepth = sampleBreathCurve(currentElapsed - OUTER_RING_LAG_MS);
      const auraDepth = sampleBreathCurve(currentElapsed - OUTER_AURA_LAG_MS);

      if (innerRingRef.current) {
        const scale = 0.78 + innerDepth * 0.3;
        const opacity = 0.42 + innerDepth * 0.34;
        innerRingRef.current.style.transform = `scale(${scale.toFixed(4)})`;
        innerRingRef.current.style.opacity = opacity.toFixed(3);
      }

      if (outerRingRef.current) {
        const scale = 0.8 + midDepth * 0.32;
        const opacity = 0.24 + midDepth * 0.32;
        outerRingRef.current.style.transform = `scale(${scale.toFixed(4)})`;
        outerRingRef.current.style.opacity = opacity.toFixed(3);
      }

      if (outerAuraRef.current) {
        const scale = 0.84 + auraDepth * 0.34;
        const opacity = 0.28 + auraDepth * 0.34;
        outerAuraRef.current.style.transform = `scale(${scale.toFixed(4)})`;
        outerAuraRef.current.style.opacity = opacity.toFixed(3);
      }

      if (edgeFillRef.current) {
        const progress = Math.min(1, Math.max(0, currentElapsed / totalMs));
        edgeFillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
      }
    };

    applyDirectDomMotion(0);

    let rafId = 0;
    let active = true;
    const midpointMs = totalMs / 2;

    const advance = () => {
      if (!active || completedRef.current) {
        return;
      }

      if (isPausedRef.current) {
        lastWallTimeRef.current = null;
        return;
      }

      if (!startedCueFiredRef.current) {
        startedCueFiredRef.current = true;
        onCueRef.current('close', '请轻轻闭上双眼，放松眉心与肩颈');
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
      applyDirectDomMotion(currentElapsed);

      if (
        enableMidpointCue &&
        !midpointCueFiredRef.current &&
        currentElapsed >= midpointMs &&
        currentElapsed < totalMs
      ) {
        midpointCueFiredRef.current = true;
        onCueRef.current('tick', '已过半程，继续保持闭眼放松');
      }

      const nextUi = computeDiscreteUi(currentElapsed, totalMs);
      const prevUi = lastUiRef.current;
      if (
        prevUi.remainingSec !== nextUi.remainingSec ||
        prevUi.breathPhase !== nextUi.breathPhase ||
        prevUi.phaseRemainingSec !== nextUi.phaseRemainingSec
      ) {
        lastUiRef.current = nextUi;
        setUiState(nextUi);
      }

      if (currentElapsed >= totalMs) {
        completedRef.current = true;
        onCueRef.current('complete', '暗休完成，请慢慢睁开双眼');
        onCompleteRef.current();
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
  }, [totalMs, enableMidpointCue]);

  const isInhale = uiState.breathPhase === 'inhale';

  return (
    <div className="tb-stage cr-stage" data-theme={theme} aria-live="polite">
      {/* Dual-layer organic muted-moss breathing halo locked to exact (50vw, 50vh) */}
      <div className="cr-breath-arena">
        <div ref={outerAuraRef} className="cr-breath-aura" aria-hidden="true" />
        <div ref={outerRingRef} className="cr-breath-ring-outer" aria-hidden="true" />
        <div ref={innerRingRef} className="cr-breath-ring dimmed-ring" aria-hidden="true" />
        <div className="cr-breath-core">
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
          <span className="cr-breath-sec">{uiState.phaseRemainingSec}s</span>
        </div>
      </div>

      {/* Whisper-quiet 1-line cue + remaining time pinned cleanly at bottom */}
      <div className="cr-footer">
        <p className="cr-cue">轻闭双眼，放松眉心与肩颈 · 结束时轻声唤醒</p>
        <div className="cr-meta">
          {isPaused && <span>已暂停</span>}
          <span>剩余 {uiState.remainingSec}s</span>
        </div>
      </div>

      {/* Ultra-thin 2px bottom edge progress hairline (driven directly via DOM ref) */}
      <div className="cr-edge-progress" aria-hidden="true">
        <div ref={edgeFillRef} className="cr-edge-progress-fill" />
      </div>
    </div>
  );
};
