import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { ExerciseProps, ExerciseStageMode } from '../types/vision';
import { ExerciseWallClock, VOICE_TAIL_GUARD_SEC } from './exerciseClock';
import {
  clamp01,
  easeFluidOut,
  easeOrganicBloom,
  easeSmoother,
  lerp,
  windowEase,
} from './morphMath';
import './trainersB.css';

// 15.0s ophthalmic focus cycle (5s near + 10s far; aligns 45s = 3 cycles, 60s = 4 cycles)
const NEAR_DURATION_MS = 5_000;
const FAR_DURATION_MS = 10_000;
const CYCLE_DURATION_MS = NEAR_DURATION_MS + FAR_DURATION_MS; // 15s
const DEFAULT_MORPH_MS = 1_800;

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

function svgScaleAround(cx: number, cy: number, sx: number, sy = sx): string {
  return `translate(${cx} ${cy}) scale(${sx.toFixed(4)} ${sy.toFixed(4)}) translate(${-cx} ${-cy})`;
}

export const DualFocusExercise: React.FC<ExerciseProps> = ({
  durationSec,
  isPaused,
  theme,
  onCue,
  onComplete,
  stageMode = 'active',
  morphDurationMs = DEFAULT_MORPH_MS,
}) => {
  const uid = useId().replace(/:/g, '');
  const sunGlowId = `${uid}-sun-glow`;
  const beamGradId = `${uid}-horizon-beam`;
  const mistGradId = `${uid}-horizon-mist`;

  const totalMs = Math.max(1_000, durationSec * 1_000);
  const totalCycles = Math.max(1, Math.ceil(durationSec / (CYCLE_DURATION_MS / 1_000)));
  const effectiveMorphMs = Math.max(250, morphDurationMs);

  const [phase, setPhase] = useState<FocusPhase>('near');

  // Direct DOM refs updated inside rAF / heartbeat (zero 1Hz React re-renders)
  const focalDotRef = useRef<HTMLDivElement | null>(null);
  const farWashRef = useRef<HTMLDivElement | null>(null);
  const promptStackRef = useRef<HTMLDivElement | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);
  const phaseSecTextRef = useRef<HTMLSpanElement | null>(null);
  const cycleTextRef = useRef<HTMLSpanElement | null>(null);
  const totalSecTextRef = useRef<HTMLSpanElement | null>(null);
  const edgeWrapRef = useRef<HTMLDivElement | null>(null);
  const phaseFillRef = useRef<HTMLDivElement | null>(null);
  const edgeFillRef = useRef<HTMLDivElement | null>(null);
  const nearBreathRef = useRef<HTMLDivElement | null>(null);
  const farBreathRef = useRef<HTMLDivElement | null>(null);

  // Near optical reticle sub-layer refs
  const nearOuterRingRef = useRef<SVGCircleElement | null>(null);
  const nearMidRingRef = useRef<SVGCircleElement | null>(null);
  const nearInnerRingRef = useRef<SVGCircleElement | null>(null);
  const nearCrosshairRef = useRef<SVGGElement | null>(null);
  const nearCoreRef = useRef<SVGGElement | null>(null);

  // Far horizon sub-layer refs
  const farGlowRef = useRef<SVGCircleElement | null>(null);
  const farRingRefs = useRef<Array<SVGCircleElement | null>>([]);
  const farBeamRef = useRef<SVGGElement | null>(null);
  const farCenterDotRef = useRef<SVGCircleElement | null>(null);

  const activeClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const morphClockRef = useRef<ExerciseWallClock>(new ExerciseWallClock());
  const elapsedMsRef = useRef<number>(0);
  const completedRef = useRef<boolean>(false);
  const lastCuedKeyRef = useRef<string | null>(null);
  const lastEdgeUpdateMsRef = useRef<number>(0);
  const lastUiRef = useRef<DualFocusUiState>({
    phase: 'near',
    cycleIndex: 1,
    phaseRemainingSec: NEAR_DURATION_MS / 1_000,
    remainingTotalSec: durationSec,
  });

  const stageModeRef = useRef<ExerciseStageMode>(stageMode);
  const morphDurMsRef = useRef<number>(effectiveMorphMs);
  const outroPhaseRef = useRef<FocusPhase>('near');

  const isPausedRef = useRef<boolean>(isPaused);
  const onCueRef = useRef(onCue);
  const onCompleteRef = useRef(onComplete);
  isPausedRef.current = isPaused;
  onCueRef.current = onCue;
  onCompleteRef.current = onComplete;

  const setFocalDot = useCallback((scale: number, opacity: number) => {
    if (!focalDotRef.current) return;
    focalDotRef.current.style.opacity = clamp01(opacity).toFixed(3);
    focalDotRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${scale.toFixed(4)})`;
  }, []);

  const setChrome = useCallback((opacity: number, shiftY: number) => {
    const op = clamp01(opacity).toFixed(3);
    const y = shiftY.toFixed(2);
    if (promptStackRef.current) {
      promptStackRef.current.style.opacity = op;
      promptStackRef.current.style.transform = `translate3d(-50%, ${y}px, 0)`;
    }
    if (dockRef.current) {
      dockRef.current.style.opacity = op;
      dockRef.current.style.transform = `translate3d(-50%, ${y}px, 0)`;
    }
    if (edgeWrapRef.current) {
      edgeWrapRef.current.style.opacity = op;
    }
  }, []);

  const resetActiveSvgLayers = useCallback(() => {
    const nearEls = [
      nearOuterRingRef.current,
      nearMidRingRef.current,
      nearInnerRingRef.current,
      nearCrosshairRef.current,
      nearCoreRef.current,
    ];
    for (const el of nearEls) {
      if (el) {
        el.setAttribute('opacity', '1');
        el.setAttribute('transform', '');
      }
    }
    if (farGlowRef.current) {
      farGlowRef.current.setAttribute('opacity', '1');
      farGlowRef.current.setAttribute('transform', '');
    }
    for (const ring of farRingRefs.current) {
      if (ring) {
        ring.setAttribute('opacity', '1');
        ring.setAttribute('transform', '');
      }
    }
    if (farBeamRef.current) {
      farBeamRef.current.setAttribute('opacity', '1');
      farBeamRef.current.setAttribute('transform', '');
    }
    if (farCenterDotRef.current) {
      farCenterDotRef.current.setAttribute('opacity', '1');
      farCenterDotRef.current.setAttribute('transform', '');
    }
  }, []);

  /**
   * Intro choreography (Optical Lens Focus):
   * 0%–36%  24px center dot condenses into the precision near-focus pinpoint core
   * 18%–84% Three concentric optical rings ripple outward (inner -> mid -> outer)
   * 52%–88% Four precision crosshairs glide inward to lock focus
   * 68%–100% Prompts & bottom dock float softly into view
   */
  const applyIntroFrame = useCallback(
    (t: number) => {
      // 1. Center dot focuses smoothly into precision reticle core
      const dotFocus = windowEase(t, 0.0, 0.34, easeSmoother);
      setFocalDot(lerp(1, 0.54, dotFocus), 1 - dotFocus);

      const coreAppear = windowEase(t, 0.14, 0.38, easeFluidOut);
      if (nearCoreRef.current) {
        nearCoreRef.current.setAttribute('opacity', coreAppear.toFixed(3));
        nearCoreRef.current.setAttribute(
          'transform',
          svgScaleAround(130, 130, lerp(1.38, 1, coreAppear)),
        );
      }

      // 2. Concentric optical rings ripple outward inner -> mid -> outer
      const rInner = windowEase(t, 0.18, 0.56, easeOrganicBloom);
      const rMid = windowEase(t, 0.3, 0.7, easeOrganicBloom);
      const rOuter = windowEase(t, 0.42, 0.84, easeOrganicBloom);

      if (nearInnerRingRef.current) {
        nearInnerRingRef.current.setAttribute(
          'opacity',
          windowEase(t, 0.18, 0.42, easeFluidOut).toFixed(3),
        );
        nearInnerRingRef.current.setAttribute(
          'transform',
          svgScaleAround(130, 130, lerp(0.22, 1, rInner)),
        );
      }
      if (nearMidRingRef.current) {
        nearMidRingRef.current.setAttribute(
          'opacity',
          windowEase(t, 0.3, 0.56, easeFluidOut).toFixed(3),
        );
        nearMidRingRef.current.setAttribute(
          'transform',
          svgScaleAround(130, 130, lerp(0.22, 1, rMid)),
        );
      }
      if (nearOuterRingRef.current) {
        nearOuterRingRef.current.setAttribute(
          'opacity',
          windowEase(t, 0.42, 0.72, easeFluidOut).toFixed(3),
        );
        nearOuterRingRef.current.setAttribute(
          'transform',
          svgScaleAround(130, 130, lerp(0.45, 1, rOuter)),
        );
      }

      // 3. Crosshair ticks glide gently inward to lock optical focus
      const tickT = windowEase(t, 0.52, 0.88, easeFluidOut);
      if (nearCrosshairRef.current) {
        nearCrosshairRef.current.setAttribute('opacity', tickT.toFixed(3));
        nearCrosshairRef.current.setAttribute(
          'transform',
          svgScaleAround(130, 130, lerp(1.24, 1, tickT)),
        );
      }

      // 4. Chrome & calm reset
      if (farWashRef.current) {
        farWashRef.current.style.opacity = '0';
      }
      if (nearBreathRef.current) {
        nearBreathRef.current.style.transform = 'scale(1)';
      }
      if (farBreathRef.current) {
        farBreathRef.current.style.transform = 'scale(1)';
      }
      const uiT = windowEase(t, 0.66, 1.0, easeFluidOut);
      setChrome(uiT, (1 - uiT) * 8);
    },
    [setChrome, setFocalDot],
  );

  /**
   * Outro choreography (Dual-State Aware: near reticle OR far horizon):
   * Smoothly gathers rings outer-to-inner back into the exact 24px Center Focal Dot.
   */
  const applyOutroFrame = useCallback(
    (t: number) => {
      const uiFade = 1 - windowEase(t, 0.0, 0.3, easeSmoother);
      setChrome(uiFade, (1 - uiFade) * 6);

      if (outroPhaseRef.current === 'near') {
        if (farWashRef.current) {
          farWashRef.current.style.opacity = '0';
        }

        // Crosshairs glide softly out, then outer -> mid -> inner rings fold inward
        const tickFade = 1 - windowEase(t, 0.04, 0.34, easeSmoother);
        if (nearCrosshairRef.current) {
          nearCrosshairRef.current.setAttribute('opacity', tickFade.toFixed(3));
          nearCrosshairRef.current.setAttribute(
            'transform',
            svgScaleAround(130, 130, lerp(1.2, 1, tickFade)),
          );
        }

        const rOuter = 1 - windowEase(t, 0.1, 0.52, easeSmoother);
        const rMid = 1 - windowEase(t, 0.2, 0.64, easeSmoother);
        const rInner = 1 - windowEase(t, 0.3, 0.76, easeSmoother);

        if (nearOuterRingRef.current) {
          nearOuterRingRef.current.setAttribute('opacity', rOuter.toFixed(3));
          nearOuterRingRef.current.setAttribute(
            'transform',
            svgScaleAround(130, 130, lerp(0.35, 1, rOuter)),
          );
        }
        if (nearMidRingRef.current) {
          nearMidRingRef.current.setAttribute('opacity', rMid.toFixed(3));
          nearMidRingRef.current.setAttribute(
            'transform',
            svgScaleAround(130, 130, lerp(0.2, 1, rMid)),
          );
        }
        if (nearInnerRingRef.current) {
          nearInnerRingRef.current.setAttribute('opacity', rInner.toFixed(3));
          nearInnerRingRef.current.setAttribute(
            'transform',
            svgScaleAround(130, 130, lerp(0.22, 1, rInner)),
          );
        }

        const coreFade = 1 - windowEase(t, 0.56, 0.86, easeSmoother);
        if (nearCoreRef.current) {
          nearCoreRef.current.setAttribute('opacity', coreFade.toFixed(3));
          nearCoreRef.current.setAttribute(
            'transform',
            svgScaleAround(130, 130, lerp(1.35, 1, coreFade)),
          );
        }
      } else {
        // Far horizon outro: beam draws inward horizontally & 4 distance rings ripple outer-to-inner
        if (farWashRef.current) {
          const washOp = 0.58 * (1 - windowEase(t, 0.0, 0.55, easeSmoother));
          farWashRef.current.style.opacity = washOp.toFixed(3);
        }

        const beamFade = 1 - windowEase(t, 0.04, 0.5, easeSmoother);
        if (farBeamRef.current) {
          farBeamRef.current.setAttribute('opacity', beamFade.toFixed(3));
          farBeamRef.current.setAttribute(
            'transform',
            svgScaleAround(440, 240, Math.max(0.01, beamFade), 1),
          );
        }

        // 4 concentric rings (indices 3 -> 0) retract outer-to-inner cleanly
        const ringWindows: ReadonlyArray<readonly [number, number]> = [
          [0.34, 0.78], // r=74 (innermost)
          [0.25, 0.7],  // r=134
          [0.16, 0.6],  // r=196
          [0.08, 0.52], // r=236 (outermost)
        ];
        for (let i = 0; i < 4; i++) {
          const ring = farRingRefs.current[i];
          if (!ring) continue;
          const [start, end] = ringWindows[i];
          const remain = 1 - windowEase(t, start, end, easeSmoother);
          ring.setAttribute('opacity', remain.toFixed(3));
          ring.setAttribute(
            'transform',
            svgScaleAround(440, 240, lerp(0.18, 1, remain)),
          );
        }

        const glowRemain = 1 - windowEase(t, 0.24, 0.74, easeSmoother);
        if (farGlowRef.current) {
          farGlowRef.current.setAttribute('opacity', glowRemain.toFixed(3));
          farGlowRef.current.setAttribute(
            'transform',
            svgScaleAround(440, 240, lerp(0.24, 1, glowRemain)),
          );
        }
        if (farCenterDotRef.current) {
          const centerFade = 1 - windowEase(t, 0.54, 0.84, easeSmoother);
          farCenterDotRef.current.setAttribute('opacity', centerFade.toFixed(3));
        }
      }

      // Canonical 24px Center Focal Dot blooms cleanly into place at (50vw, 50vh)
      const dotBloom = windowEase(t, 0.56, 0.96, easeFluidOut);
      setFocalDot(lerp(0.54, 1, dotBloom), dotBloom);
    },
    [setChrome, setFocalDot],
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
      outroPhaseRef.current = lastUiRef.current.phase;
    } else if (stageMode === 'active') {
      morphClockRef.current.freeze();
      setFocalDot(1, 0);
      resetActiveSvgLayers();
      setChrome(1, 0);
    }
  }, [
    stageMode,
    effectiveMorphMs,
    applyIntroFrame,
    setFocalDot,
    resetActiveSvgLayers,
    setChrome,
  ]);

  useEffect(() => {
    activeClockRef.current.reset(0);
    morphClockRef.current.reset(0);
    elapsedMsRef.current = 0;
    completedRef.current = false;
    lastCuedKeyRef.current = null;
    lastEdgeUpdateMsRef.current = 0;

    const initial = computeMetrics(0, totalMs);
    const initialUi: DualFocusUiState = {
      phase: initial.phase,
      cycleIndex: initial.cycleIndex,
      phaseRemainingSec: initial.phaseRemainingSec,
      remainingTotalSec: initial.remainingTotalSec,
    };
    lastUiRef.current = initialUi;
    setPhase(initialUi.phase);

    if (phaseSecTextRef.current) {
      phaseSecTextRef.current.textContent = `${initialUi.phaseRemainingSec}s`;
    }
    if (cycleTextRef.current) {
      cycleTextRef.current.textContent = `第 ${Math.min(initialUi.cycleIndex, totalCycles)}/${totalCycles} 轮`;
    }
    if (totalSecTextRef.current) {
      totalSecTextRef.current.textContent = `${initialUi.remainingTotalSec}s`;
    }
    if (phaseFillRef.current) {
      phaseFillRef.current.style.transform = 'scaleX(1)';
    }
    if (edgeFillRef.current) {
      edgeFillRef.current.style.transform = 'scaleX(0)';
    }

    if (stageModeRef.current === 'intro') {
      applyIntroFrame(0);
    } else if (stageModeRef.current === 'active') {
      setFocalDot(1, 0);
      resetActiveSvgLayers();
      setChrome(1, 0);
    }

    let rafId = 0;

    const advanceActiveLogic = (nowMs: number): DualFocusMetrics => {
      const running =
        stageModeRef.current === 'active' &&
        !isPausedRef.current &&
        !completedRef.current;
      const currentElapsed = Math.min(
        totalMs,
        activeClockRef.current.sampleMs(running, nowMs),
      );
      elapsedMsRef.current = currentElapsed;
      const metrics = computeMetrics(currentElapsed, totalMs);

      if (!running || completedRef.current) {
        return metrics;
      }

      if (currentElapsed >= totalMs) {
        const finalUi: DualFocusUiState = {
          phase: metrics.phase,
          cycleIndex: metrics.cycleIndex,
          phaseRemainingSec: 0,
          remainingTotalSec: 0,
        };
        lastUiRef.current = finalUi;
        if (phaseSecTextRef.current) phaseSecTextRef.current.textContent = '0s';
        if (totalSecTextRef.current) totalSecTextRef.current.textContent = '0s';
        if (edgeFillRef.current) edgeFillRef.current.style.transform = 'scaleX(1)';
        completedRef.current = true;
        activeClockRef.current.freeze(nowMs);
        onCompleteRef.current();
        return metrics;
      }

      const cueKey = `${metrics.cycleIndex}:${metrics.phase}`;
      if (lastCuedKeyRef.current !== cueKey) {
        lastCuedKeyRef.current = cueKey;
        const remainingSec = (totalMs - currentElapsed) / 1000;
        if (remainingSec >= VOICE_TAIL_GUARD_SEC) {
          if (metrics.phase === 'near') {
            onCueRef.current(
              'near',
              metrics.cycleIndex === 1 ? '请看屏幕圆点' : '看近',
            );
          } else {
            onCueRef.current(
              'far',
              metrics.cycleIndex === 1 ? '请望向远处放松' : '看远',
            );
          }
        }
      }

      const prev = lastUiRef.current;
      if (prev.phase !== metrics.phase) {
        setPhase(metrics.phase);
      }
      if (prev.phaseRemainingSec !== metrics.phaseRemainingSec && phaseSecTextRef.current) {
        phaseSecTextRef.current.textContent = `${metrics.phaseRemainingSec}s`;
      }
      if (prev.cycleIndex !== metrics.cycleIndex && cycleTextRef.current) {
        cycleTextRef.current.textContent = `第 ${Math.min(metrics.cycleIndex, totalCycles)}/${totalCycles} 轮`;
      }
      if (prev.remainingTotalSec !== metrics.remainingTotalSec && totalSecTextRef.current) {
        totalSecTextRef.current.textContent = `${metrics.remainingTotalSec}s`;
      }
      lastUiRef.current = {
        phase: metrics.phase,
        cycleIndex: metrics.cycleIndex,
        phaseRemainingSec: metrics.phaseRemainingSec,
        remainingTotalSec: metrics.remainingTotalSec,
      };

      return metrics;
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

      const metrics = advanceActiveLogic(now);
      if (!completedRef.current) {
        if (farWashRef.current) {
          farWashRef.current.style.opacity = metrics.phase === 'far' ? '0.58' : '0';
        }
        if (phaseFillRef.current) {
          phaseFillRef.current.style.transform = `scaleX(${(1 - metrics.phaseProgress).toFixed(4)})`;
        }
        if (edgeFillRef.current && now - lastEdgeUpdateMsRef.current >= 66) {
          lastEdgeUpdateMsRef.current = now;
          edgeFillRef.current.style.transform = `scaleX(${metrics.sessionProgress.toFixed(4)})`;
        }

        const tSec = elapsedMsRef.current / 1_000;
        if (nearBreathRef.current) {
          const nearScale = 1 + 0.02 * Math.sin(tSec * 1.35);
          nearBreathRef.current.style.transform = `scale(${nearScale.toFixed(4)})`;
        }
        if (farBreathRef.current) {
          const farScale = 1 + 0.024 * Math.sin(tSec * 0.82);
          farBreathRef.current.style.transform = `scale(${farScale.toFixed(4)})`;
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
    totalCycles,
    applyIntroFrame,
    applyOutroFrame,
    setFocalDot,
    resetActiveSvgLayers,
    setChrome,
  ]);

  const isNear = phase === 'near';

  return (
    <div className="tb-stage df-stage" data-theme={theme} aria-live="polite">
      {/* Subtle full-screen atmospheric shift during far-gaze phase */}
      <div ref={farWashRef} className="df-far-wash" aria-hidden="true" />

      {/* Canonical 24px Center Focal Dot at exact (50vw, 50vh) */}
      <div ref={focalDotRef} className="tb-focal-dot-layer" aria-hidden="true">
        <span className="tb-focal-dot-halo" />
        <span className="tb-focal-dot-core">
          <span className="tb-focal-dot-pinpoint" />
        </span>
      </div>

      {/* Both Near & Far visuals anchored strictly at exact (50vw, 50vh) */}
      <div className="df-visual-arena" aria-hidden="true">
        <div className="df-arena-morph">
          {/* Near-Focus: precision centered optical fixation reticle (strict 1:1) */}
          <div
            className={`df-near-target ${
              isNear ? 'df-near-target--active' : 'df-near-target--inactive'
            }`}
          >
            <div ref={nearBreathRef} className="df-live-breath">
              <svg className="df-near-svg" viewBox="0 0 260 260" preserveAspectRatio="xMidYMid meet">
                <circle
                  ref={nearOuterRingRef}
                  className="df-near-ring-outer"
                  cx="130"
                  cy="130"
                  r="102"
                />
                <circle
                  ref={nearMidRingRef}
                  className="df-near-ring-mid"
                  cx="130"
                  cy="130"
                  r="64"
                />
                <circle
                  ref={nearInnerRingRef}
                  className="df-near-ring-inner"
                  cx="130"
                  cy="130"
                  r="28"
                />
                <g ref={nearCrosshairRef}>
                  <line className="df-near-crosshair" x1="130" y1="38" x2="130" y2="56" />
                  <line className="df-near-crosshair" x1="130" y1="204" x2="130" y2="222" />
                  <line className="df-near-crosshair" x1="38" y1="130" x2="56" y2="130" />
                  <line className="df-near-crosshair" x1="204" y1="130" x2="222" y2="130" />
                </g>
                <g ref={nearCoreRef}>
                  <circle className="df-near-core" cx="130" cy="130" r="6.5" />
                  <circle className="df-near-microdot" cx="130" cy="130" r="2" />
                </g>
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

                <circle ref={farGlowRef} cx="440" cy="240" r="144" fill={`url(#${sunGlowId})`} />
                <circle
                  ref={(el) => {
                    farRingRefs.current[0] = el;
                  }}
                  className="df-far-ring"
                  cx="440"
                  cy="240"
                  r="74"
                  strokeWidth="1.25"
                  strokeOpacity="0.28"
                />
                <circle
                  ref={(el) => {
                    farRingRefs.current[1] = el;
                  }}
                  className="df-far-ring"
                  cx="440"
                  cy="240"
                  r="134"
                  strokeWidth="1.1"
                  strokeOpacity="0.17"
                />
                <circle
                  ref={(el) => {
                    farRingRefs.current[2] = el;
                  }}
                  className="df-far-ring"
                  cx="440"
                  cy="240"
                  r="196"
                  strokeWidth="1"
                  strokeOpacity="0.1"
                />
                <circle
                  ref={(el) => {
                    farRingRefs.current[3] = el;
                  }}
                  className="df-far-ring"
                  cx="440"
                  cy="240"
                  r="236"
                  strokeWidth="0.9"
                  strokeOpacity="0.07"
                  strokeDasharray="4 9"
                />
                <g ref={farBeamRef}>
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
                </g>
                <circle
                  ref={farCenterDotRef}
                  className="df-far-center-dot"
                  cx="440"
                  cy="240"
                  r="3.5"
                />
              </svg>
            </div>
          </div>
        </div>
      </div>

      {/* Smooth cross-fading Chinese prompt below center arena */}
      <div ref={promptStackRef} className="df-prompt-stack">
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
      <div ref={dockRef} className="tb-floating-dock tb-floating-dock--pinned" role="status">
        <span className="tb-dock-label tb-dock-accent tabular-nums">
          {isNear ? '近焦' : '远焦'} ·{' '}
          <span ref={phaseSecTextRef}>
            {isNear ? NEAR_DURATION_MS / 1_000 : FAR_DURATION_MS / 1_000}s
          </span>
        </span>
        <div
          className="df-phase-track"
          role="progressbar"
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
        <span ref={cycleTextRef} className="tb-dock-label tabular-nums">
          第 1/{totalCycles} 轮
        </span>
        <span className="tb-dock-divider" aria-hidden="true" />
        <span className="tb-dock-timer">
          {isPaused ? '已暂停 · ' : ''}
          <span ref={totalSecTextRef}>{durationSec}s</span>
        </span>
      </div>

      {/* Thin 2px bottom edge progress bar */}
      <div ref={edgeWrapRef} className="tb-edge-progress" aria-hidden="true">
        <div ref={edgeFillRef} className="tb-edge-progress-fill" />
      </div>
    </div>
  );
};
