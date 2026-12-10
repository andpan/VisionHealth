import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { EXERCISE_COMPONENTS } from '../exercises';
import {
  clamp01,
  easeFluidOut,
  easeSineInOut,
  easeSmoother,
  lerp,
  windowEase,
} from '../exercises/morphMath';
import { platformAdapter } from '../platform';
import {
  DEFAULT_TRANSITION_DURATION_SEC,
  clampTransitionDurationSec,
  getExerciseMeta,
  recordSession,
} from '../store/storage';
import type {
  AudioCueType,
  AudioMode,
  ExerciseId,
  ExerciseStageMode,
  PlanStep,
  SessionRecord,
  ThemeMode,
  TrainingLaunchOrigin,
} from '../types/vision';

export interface ExercisePlayerProps {
  steps: PlanStep[];
  planId?: string;
  planName?: string;
  theme: ThemeMode;
  audioMode: AudioMode;
  transitionDurationSec?: number;
  launchOrigin?: TrainingLaunchOrigin;
  onStagePainted?: () => void;
  onAudioModeChange: (mode: AudioMode) => void;
  onCompleteQueue: (session: SessionRecord) => void;
  onExitEarly: () => void;
}

type StagePhase =
  | 'opening'
  | 'focusing'
  | 'intro'
  | 'active'
  | 'outro'
  | 'bridging'
  | 'finishing'
  | 'closing';

type BridgeVisualMode = 'opening' | 'focusing' | 'bridging' | 'closing';

const HUD_IDLE_TIMEOUT_MS = 2500;
const BRIDGE_ARC_RADIUS = 34;
const BRIDGE_ARC_CIRCUMFERENCE = 2 * Math.PI * BRIDGE_ARC_RADIUS;
const SKIP_MAX_TOTAL_MS = 2400;

const AUDIO_CYCLE: AudioMode[] = ['chime', 'voice', 'mute'];
const AUDIO_LABELS: Record<AudioMode, string> = {
  chime: '柔音',
  voice: '语音',
  mute: '静音',
};

function formatModuleAnnouncement(exerciseId: ExerciseId, name: string): string {
  switch (exerciseId) {
    case 'closed-rest':
      return '接下来是，闭眼暗休，请轻闭双眼';
    case 'stereogram':
      return '接下来是，裸眼3D双点融合';
    case 'saccade':
      return '接下来是，四向与对角扫视';
    default:
      return `接下来是，${name}`;
  }
}

function exitFullscreenSafely(): void {
  void platformAdapter.setFullscreen(false);
}

interface TransitionTimings {
  launchMorphMs: number;
  openingMs: number;
  focusingMs: number;
  outroMs: number;
  bridgeMs: number;
  introMs: number;
  initialIntroMs: number;
  finalOutroMs: number;
  closingMs: number;
}

function computeTimings(totalTransitionMs: number): TransitionTimings {
  const safeTotal = Math.max(1000, totalTransitionMs);
  const launchMorphMs = Math.round(
    Math.min(1080, Math.max(720, safeTotal * 0.185)),
  );
  const focusingMs = Math.round(
    Math.min(1900, Math.max(1150, safeTotal * 0.33)),
  );
  const outroMs = Math.round(safeTotal * 0.34);
  const bridgeMs = Math.round(safeTotal * 0.24);
  const introMs = Math.max(420, safeTotal - outroMs - bridgeMs);
  const openingMs = Math.round(Math.min(480, Math.max(280, safeTotal * 0.09)));
  const initialIntroMs = Math.min(2200, Math.max(680, introMs));
  const finalOutroMs = Math.min(1550, Math.max(560, outroMs));
  const closingMs = Math.round(Math.min(380, Math.max(220, safeTotal * 0.075)));
  return {
    launchMorphMs,
    openingMs,
    focusingMs,
    outroMs,
    bridgeMs,
    introMs,
    initialIntroMs,
    finalOutroMs,
    closingMs,
  };
}

interface CenterFocalBridgeProps {
  mode: BridgeVisualMode;
  durationMs: number;
  fromDimmed: boolean;
  toDimmed: boolean;
  nextLabel?: string;
}

/**
 * Universal rAF-driven Canonical Center Focal Dot Bridge at exact (50vw, 50vh).
 * Guarantees pixel-identical scale(1) / opacity(1) dot handoff at every boundary
 * across any user-orchestrated sequence of exercises (including normal <-> dimmed).
 */
function CenterFocalBridge({
  mode,
  durationMs,
  fromDimmed,
  toDimmed,
  nextLabel,
}: CenterFocalBridgeProps) {
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const focusRingRef = useRef<HTMLSpanElement | null>(null);
  const rippleRef = useRef<HTMLSpanElement | null>(null);
  const ringSvgRef = useRef<SVGSVGElement | null>(null);
  const arcRef = useRef<SVGCircleElement | null>(null);
  const normalDotRef = useRef<HTMLDivElement | null>(null);
  const dimmedDotRef = useRef<HTMLDivElement | null>(null);
  const normalHaloRef = useRef<HTMLSpanElement | null>(null);
  const dimmedHaloRef = useRef<HTMLSpanElement | null>(null);
  const normalCoreRef = useRef<HTMLSpanElement | null>(null);
  const dimmedCoreRef = useRef<HTMLSpanElement | null>(null);
  const labelRef = useRef<HTMLDivElement | null>(null);

  const applyFrame = useCallback(
    (t: number) => {
      const clamped = clamp01(t);

      // Compute smooth normal <-> dimmed dot crossfade
      let dimMix = toDimmed ? 1 : 0;
      if (mode === 'bridging' && fromDimmed !== toDimmed) {
        const mixT = windowEase(clamped, 0.12, 0.88, easeSineInOut);
        dimMix = lerp(fromDimmed ? 1 : 0, toDimmed ? 1 : 0, mixT);
      } else if (mode === 'closing') {
        dimMix = fromDimmed ? 1 : 0;
      }

      let anchorOp = 1;
      let coreScale = 1;
      let haloScale = 1;
      let focusRingOp = 0;
      let focusRingScale = 1.85;
      let rippleOp = 0;
      let rippleScale = 0.85;
      let ringOp = 0;
      let ringScale = 0.88;
      let arcProgress = 0;
      let labelOp = 0;
      let labelY = 6;

      if (mode === 'opening') {
        const e = easeFluidOut(clamped);
        anchorOp = windowEase(clamped, 0, 0.65, easeFluidOut);
        coreScale = lerp(0.66, 1, e);
        haloScale = lerp(0.76, 1, e);
      } else if (mode === 'closing') {
        const e = easeSmoother(clamped);
        anchorOp = 1 - windowEase(clamped, 0.2, 1, easeSmoother);
        coreScale = lerp(1, 0.72, e);
        haloScale = lerp(1, 0.62, e);
      } else if (mode === 'focusing') {
        // Initial focus-acquisition ritual after button lands at exact (50vw, 50vh):
        // 1) Inward converging lock-on ring draws peripheral gaze gently to center
        const lockT = windowEase(clamped, 0.0, 0.42, easeFluidOut);
        focusRingScale = lerp(1.88, 1.0, lockT);
        focusRingOp =
          windowEase(clamped, 0.0, 0.16, easeFluidOut) *
          (1 - windowEase(clamped, 0.26, 0.46, easeSmoother)) *
          0.56;

        // 2) Calming outward ripple wave + deep harmonic breath (strictly 1.0 at t=0 and t=1)
        const rippleT = windowEase(clamped, 0.16, 0.76, easeFluidOut);
        rippleScale = lerp(0.84, 2.08, rippleT);
        rippleOp =
          windowEase(clamped, 0.16, 0.3, easeFluidOut) *
          (1 - windowEase(clamped, 0.36, 0.76, easeSmoother)) *
          0.46;

        const breath = Math.sin(Math.PI * clamped);
        coreScale = 1 + 0.08 * breath;
        haloScale = 1 + 0.32 * breath;

        // 3) Readiness progress ring around the dot
        const ringIn = windowEase(clamped, 0.06, 0.24, easeFluidOut);
        const ringOut = 1 - windowEase(clamped, 0.82, 0.98, easeSmoother);
        ringOp = ringIn * ringOut;
        ringScale = 0.92 + 0.08 * ringIn - 0.05 * (1 - ringOut);
        arcProgress = windowEase(clamped, 0.1, 0.84, easeSineInOut);

        // 4) Whisper-quiet gaze cue below center dot
        const labelIn = windowEase(clamped, 0.06, 0.28, easeFluidOut);
        const labelOut = 1 - windowEase(clamped, 0.74, 0.95, easeSmoother);
        labelOp = labelIn * labelOut * 0.92;
        labelY = (1 - labelIn) * 7 - (1 - labelOut) * 4;
      } else {
        // Bridging: single full organic breath (sin(pi*t) === 0 at both endpoints => zero jump)
        const breath = Math.sin(Math.PI * clamped);
        coreScale = 1 + 0.045 * breath;
        haloScale = 1 + 0.16 * breath;

        const ringIn = windowEase(clamped, 0.0, 0.24, easeFluidOut);
        const ringOut = 1 - windowEase(clamped, 0.76, 1.0, easeSmoother);
        ringOp = ringIn * ringOut;
        ringScale = 0.88 + 0.12 * ringIn - 0.06 * (1 - ringOut);
        arcProgress = windowEase(clamped, 0.1, 0.86, easeSineInOut);

        const labelIn = windowEase(clamped, 0.04, 0.28, easeFluidOut);
        const labelOut = 1 - windowEase(clamped, 0.74, 0.96, easeSmoother);
        labelOp = labelIn * labelOut * 0.9;
        labelY = (1 - labelIn) * 6 - (1 - labelOut) * 4;
      }

      if (anchorRef.current) {
        anchorRef.current.style.opacity = anchorOp.toFixed(3);
      }
      if (focusRingRef.current) {
        focusRingRef.current.style.opacity = focusRingOp.toFixed(3);
        focusRingRef.current.style.transform = `scale(${focusRingScale.toFixed(4)})`;
      }
      if (rippleRef.current) {
        rippleRef.current.style.opacity = rippleOp.toFixed(3);
        rippleRef.current.style.transform = `scale(${rippleScale.toFixed(4)})`;
      }
      if (normalDotRef.current) {
        normalDotRef.current.style.opacity = (1 - dimMix).toFixed(3);
      }
      if (dimmedDotRef.current) {
        dimmedDotRef.current.style.opacity = dimMix.toFixed(3);
      }

      const haloTransform = `scale(${haloScale.toFixed(4)})`;
      const coreTransform = `scale(${coreScale.toFixed(4)})`;
      if (normalHaloRef.current) normalHaloRef.current.style.transform = haloTransform;
      if (dimmedHaloRef.current) dimmedHaloRef.current.style.transform = haloTransform;
      if (normalCoreRef.current) normalCoreRef.current.style.transform = coreTransform;
      if (dimmedCoreRef.current) dimmedCoreRef.current.style.transform = coreTransform;

      if (ringSvgRef.current) {
        ringSvgRef.current.style.opacity = ringOp.toFixed(3);
        ringSvgRef.current.style.transform = `rotate(-90deg) scale(${ringScale.toFixed(4)})`;
      }
      if (arcRef.current) {
        const dashOffset = BRIDGE_ARC_CIRCUMFERENCE * (1 - arcProgress);
        arcRef.current.setAttribute('stroke-dashoffset', dashOffset.toFixed(2));
      }
      if (labelRef.current) {
        labelRef.current.style.opacity = labelOp.toFixed(3);
        labelRef.current.style.transform = `translate3d(-50%, ${labelY.toFixed(2)}px, 0)`;
      }
    },
    [fromDimmed, mode, toDimmed],
  );

  // Paint exact t=0 before browser commit to eliminate 1-frame flash
  useLayoutEffect(() => {
    applyFrame(0);
  }, [applyFrame, durationMs]);

  useEffect(() => {
    const safeDur = Math.max(120, durationMs);
    let rafId = 0;
    const startAt = performance.now();

    const tick = (now: number) => {
      const t = clamp01((now - startAt) / safeDur);
      applyFrame(t);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [applyFrame, durationMs]);

  const showRingAndLabel =
    (mode === 'bridging' || mode === 'focusing') && Boolean(nextLabel);

  return (
    <div
      className="player-bridge-layer"
      role="status"
      aria-live="polite"
      aria-label={
        mode === 'focusing' && nextLabel
          ? `请注视中心圆点，即将开始${nextLabel}`
          : nextLabel
            ? `下一项：${nextLabel}`
            : '准备过渡'
      }
    >
      <div ref={anchorRef} className="player-bridge-anchor" aria-hidden="true">
        {mode === 'focusing' && (
          <>
            <span ref={focusRingRef} className="player-bridge-focus-ring" />
            <span ref={rippleRef} className="player-bridge-ripple" />
          </>
        )}

        {showRingAndLabel && (
          <svg
            ref={ringSvgRef}
            className="player-bridge-progress-svg"
            viewBox="0 0 76 76"
            width="76"
            height="76"
          >
            <circle
              className="player-bridge-track"
              cx="38"
              cy="38"
              r={BRIDGE_ARC_RADIUS}
            />
            <circle
              ref={arcRef}
              className="player-bridge-arc"
              cx="38"
              cy="38"
              r={BRIDGE_ARC_RADIUS}
              strokeDasharray={BRIDGE_ARC_CIRCUMFERENCE}
              strokeDashoffset={BRIDGE_ARC_CIRCUMFERENCE}
            />
          </svg>
        )}

        {/* Stacked normal & dimmed canonical 24px dots for zero-snap color crossfade */}
        <div ref={normalDotRef} className="player-focal-stack">
          <span ref={normalHaloRef} className="player-focal-halo" />
          <span ref={normalCoreRef} className="player-focal-core">
            <span className="player-focal-pinpoint" />
          </span>
        </div>

        <div
          ref={dimmedDotRef}
          className="player-focal-stack player-focal-stack--dimmed"
        >
          <span ref={dimmedHaloRef} className="player-focal-halo" />
          <span ref={dimmedCoreRef} className="player-focal-core">
            <span className="player-focal-pinpoint" />
          </span>
        </div>
      </div>

      {showRingAndLabel && (
        <div ref={labelRef} className="player-bridge-label">
          {mode === 'focusing' ? (
            <>
              <span className="player-bridge-label-main">请注视中心圆点</span>
              <span className="player-bridge-label-sub">
                即将开始 · {nextLabel}
              </span>
            </>
          ) : (
            <span>下一项 · {nextLabel}</span>
          )}
        </div>
      )}
    </div>
  );
}

interface LaunchMorphOverlayProps {
  origin: TrainingLaunchOrigin;
  durationMs: number;
  toDimmed: boolean;
  onFirstFramePainted?: () => void;
}

/**
 * Shared-element opening morph:
 * 1) Expands the reminder card smoothly from its exact screen rect to fullscreen canvas
 *    (or fades the calm canvas in when launched from an inline button).
 * 2) Flies the primary "开始" pill along a gentle quadratic arc to exact (50vw, 50vh)
 *    while morphing into the exact canonical 24px Center Focal Dot + 44px halo + 6px pinpoint.
 * Hands off seamlessly at t=1.0 to the first exercise's existing intro animation.
 */
function LaunchMorphOverlay({
  origin,
  durationMs,
  toDimmed,
  onFirstFramePainted,
}: LaunchMorphOverlayProps) {
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const pillWrapRef = useRef<HTMLDivElement | null>(null);
  const pillHaloRef = useRef<HTMLSpanElement | null>(null);
  const pillBodyRef = useRef<HTMLSpanElement | null>(null);
  const pillContentRef = useRef<HTMLSpanElement | null>(null);
  const pillPinpointRef = useRef<HTMLSpanElement | null>(null);
  const paintedFiredRef = useRef<boolean>(false);

  const onPaintedRef = useRef(onFirstFramePainted);
  onPaintedRef.current = onFirstFramePainted;

  const applyFrame = useCallback(
    (t: number) => {
      const clamped = clamp01(t);
      const vw = Math.max(320, window.innerWidth);
      const vh = Math.max(240, window.innerHeight);

      // 1. Expanding reminder card over a 100% opaque calm stage (zero dashboard bleed-through)
      if (cardRef.current && origin.cardRect) {
        const cr = origin.cardRect;
        // Clamp starting card softly inside viewport in case monitor geometry changed
        const sx = Math.max(-40, Math.min(vw - 120, cr.x));
        const sy = Math.max(-40, Math.min(vh - 120, cr.y));
        const sw = Math.max(240, Math.min(vw, cr.width));
        const sh = Math.max(180, Math.min(vh, cr.height));

        const expandT = windowEase(clamped, 0.0, 0.82, easeSmoother);
        const curX = lerp(sx, 0, expandT);
        const curY = lerp(sy, 0, expandT);
        const curW = lerp(sw, vw, expandT);
        const curH = lerp(sh, vh, expandT);
        const curRadius = lerp(22, 0, expandT);
        const chromeFade = 1 - windowEase(clamped, 0.0, 0.55, easeSmoother);
        const cardFinishFade = 1 - windowEase(clamped, 0.68, 0.96, easeSmoother);

        cardRef.current.style.transform = `translate3d(${curX.toFixed(2)}px, ${curY.toFixed(2)}px, 0)`;
        cardRef.current.style.width = `${curW.toFixed(2)}px`;
        cardRef.current.style.height = `${curH.toFixed(2)}px`;
        cardRef.current.style.borderRadius = `${curRadius.toFixed(2)}px`;
        cardRef.current.style.opacity = cardFinishFade.toFixed(3);
        cardRef.current.style.borderColor = `color-mix(in srgb, var(--border-muted) ${Math.round(chromeFade * 100)}%, transparent)`;
      }

      if (scrimRef.current) {
        const scrimOp = origin.cardRect
          ? (1 - windowEase(clamped, 0.08, 0.78, easeSmoother)) * 0.14
          : 0;
        scrimRef.current.style.opacity = scrimOp.toFixed(3);
      }

      // 2. Start button -> canonical 24px Center Focal Dot at exact (50vw, 50vh)
      const br = origin.buttonRect;
      const startW = Math.max(24, br.width);
      const startH = Math.max(24, br.height);
      const startCx = Math.max(24, Math.min(vw - 24, br.x + startW * 0.5));
      const startCy = Math.max(24, Math.min(vh - 24, br.y + startH * 0.5));
      const endCx = vw * 0.5;
      const endCy = vh * 0.5;

      // Subtle upward quadratic arc for organic gravity-free trajectory
      const dist = Math.hypot(endCx - startCx, endCy - startCy);
      const arcLift = Math.min(76, Math.max(16, dist * 0.15));
      const ctrlX = (startCx + endCx) * 0.5;
      const ctrlY = (startCy + endCy) * 0.5 - arcLift;

      const moveT = windowEase(clamped, 0.05, 0.9, easeSmoother);
      const mt = 1 - moveT;
      const curCx = mt * mt * startCx + 2 * mt * moveT * ctrlX + moveT * moveT * endCx;
      const curCy = mt * mt * startCy + 2 * mt * moveT * ctrlY + moveT * moveT * endCy;

      const morphT = windowEase(clamped, 0.06, 0.86, easeSmoother);
      const curW = lerp(startW, 24, morphT);
      const curH = lerp(startH, 24, morphT);
      const curRadius = lerp(Math.min(12, startH * 0.5), 12, morphT);

      if (pillWrapRef.current) {
        pillWrapRef.current.style.transform = `translate3d(${curCx.toFixed(2)}px, ${curCy.toFixed(2)}px, 0) translate(-50%, -50%)`;
      }

      if (pillBodyRef.current) {
        pillBodyRef.current.style.width = `${curW.toFixed(2)}px`;
        pillBodyRef.current.style.height = `${curH.toFixed(2)}px`;
        pillBodyRef.current.style.borderRadius = `${curRadius.toFixed(2)}px`;
      }

      if (pillContentRef.current) {
        const labelFade = 1 - windowEase(clamped, 0.0, 0.24, easeSmoother);
        const labelScale = lerp(0.84, 1, labelFade);
        pillContentRef.current.style.opacity = labelFade.toFixed(3);
        pillContentRef.current.style.transform = `scale(${labelScale.toFixed(4)})`;
      }

      if (pillHaloRef.current) {
        const haloIn = windowEase(clamped, 0.62, 1.0, easeFluidOut);
        const haloScale = lerp(0.56, 1, haloIn);
        pillHaloRef.current.style.opacity = haloIn.toFixed(3);
        pillHaloRef.current.style.transform = `scale(${haloScale.toFixed(4)})`;
      }

      if (pillPinpointRef.current) {
        const pinIn = windowEase(clamped, 0.68, 1.0, easeFluidOut);
        const pinScale = lerp(0.35, 1, pinIn);
        pillPinpointRef.current.style.opacity = pinIn.toFixed(3);
        pillPinpointRef.current.style.transform = `scale(${pinScale.toFixed(4)})`;
      }
    },
    [origin],
  );

  useLayoutEffect(() => {
    applyFrame(0);
  }, [applyFrame]);

  useEffect(() => {
    const safeDur = Math.max(220, durationMs);
    let rafId = 0;
    const startAt = performance.now();

    const tick = (now: number) => {
      if (!paintedFiredRef.current) {
        paintedFiredRef.current = true;
        onPaintedRef.current?.();
      }
      const t = clamp01((now - startAt) / safeDur);
      applyFrame(t);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [applyFrame, durationMs]);

  return (
    <div
      className={`player-launch-morph-layer${toDimmed ? ' is-dimmed' : ''}`}
      aria-hidden="true"
    >
      <div className="player-launch-backdrop" />
      {origin.cardRect && <div ref={scrimRef} className="player-launch-scrim" />}
      {origin.cardRect && <div ref={cardRef} className="player-launch-card" />}
      <div ref={pillWrapRef} className="player-launch-pill-wrap">
        <span ref={pillHaloRef} className="player-launch-halo" />
        <span ref={pillBodyRef} className="player-launch-pill-body">
          {origin.buttonLabel && (
            <span ref={pillContentRef} className="player-launch-pill-content">
              <Play size={14} />
              <span>{origin.buttonLabel}</span>
            </span>
          )}
          <span ref={pillPinpointRef} className="player-launch-pinpoint" />
        </span>
      </div>
    </div>
  );
}

export function ExercisePlayer({
  steps,
  planId,
  planName,
  theme,
  audioMode,
  transitionDurationSec = DEFAULT_TRANSITION_DURATION_SEC,
  launchOrigin,
  onStagePainted,
  onAudioModeChange,
  onCompleteQueue,
  onExitEarly,
}: ExercisePlayerProps) {
  const totalTransitionMs =
    clampTransitionDurationSec(transitionDurationSec) * 1000;
  const timings = computeTimings(totalTransitionMs);

  const hasLaunchMorph = Boolean(launchOrigin);
  const initialOpeningMs = hasLaunchMorph
    ? timings.launchMorphMs
    : timings.openingMs;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [stagePhase, setStagePhase] = useState<StagePhase>('opening');
  const [activeMorphMs, setActiveMorphMs] = useState<number>(initialOpeningMs);
  const [activeVeilMs, setActiveVeilMs] = useState<number>(
    Math.max(
      950,
      initialOpeningMs +
        timings.focusingMs +
        Math.round(timings.initialIntroMs * 0.45),
    ),
  );
  const [pendingNextIndex, setPendingNextIndex] = useState<number | null>(null);
  const [bridgeFromDimmed, setBridgeFromDimmed] = useState<boolean>(
    () => steps[0]?.exerciseId === 'closed-rest',
  );
  const [bridgeToDimmed, setBridgeToDimmed] = useState<boolean>(
    () => steps[0]?.exerciseId === 'closed-rest',
  );
  const [veilMounted, setVeilMounted] = useState<boolean>(
    () => steps[0]?.exerciseId === 'closed-rest',
  );
  const [isPaused, setIsPaused] = useState(false);
  const hudRef = useRef<HTMLDivElement | null>(null);
  const isPausedRef = useRef<boolean>(false);
  isPausedRef.current = isPaused;
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => {
    if (platformAdapter.kind === 'tauri') {
      return true;
    }
    return typeof document !== 'undefined'
      ? Boolean(document.fullscreenElement)
      : false;
  });

  const audioModeRef = useRef<AudioMode>(audioMode);
  audioModeRef.current = audioMode;

  const stagePhaseRef = useRef<StagePhase>(stagePhase);
  stagePhaseRef.current = stagePhase;

  const totalTransitionMsRef = useRef<number>(totalTransitionMs);
  totalTransitionMsRef.current = totalTransitionMs;

  const timingsRef = useRef<TransitionTimings>(timings);
  timingsRef.current = timings;

  const stepsRef = useRef<PlanStep[]>(steps);
  stepsRef.current = steps;

  const completedIdsRef = useRef<ExerciseId[]>([]);
  const completedSecRef = useRef<number>(0);
  const finishedStepIndexRef = useRef<number>(-1);
  const isTransitioningRef = useRef<boolean>(false);
  const lastCompleteCueAtRef = useRef<number>(0);
  const completedNormallyRef = useRef<boolean>(false);
  const hudTimerRef = useRef<number | null>(null);
  const transitionTimersRef = useRef<number[]>([]);

  const clearTransitionTimers = useCallback(() => {
    for (const id of transitionTimersRef.current) {
      window.clearTimeout(id);
    }
    transitionTimersRef.current = [];
  }, []);

  const scheduleTransition = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(() => {
      transitionTimersRef.current = transitionTimersRef.current.filter(
        (item) => item !== id,
      );
      fn();
    }, delayMs);
    transitionTimersRef.current.push(id);
  }, []);

  const currentStep = steps[currentIndex];
  const pendingNextStep =
    pendingNextIndex !== null ? steps[pendingNextIndex] : null;
  const displayStep =
    stagePhase === 'bridging' && pendingNextStep ? pendingNextStep : currentStep;
  const displayIndex =
    stagePhase === 'bridging' && pendingNextIndex !== null
      ? pendingNextIndex
      : currentIndex;
  const displayMeta = displayStep ? getExerciseMeta(displayStep.exerciseId) : null;
  const nextMeta = pendingNextStep
    ? getExerciseMeta(pendingNextStep.exerciseId)
    : null;

  // Target dimming state begins right at outro onset toward closed-rest and lifts smoothly when leaving or finishing
  const rawDimmedTarget =
    stagePhase === 'finishing' || stagePhase === 'closing'
      ? false
      : (stagePhase === 'outro' || stagePhase === 'bridging') &&
          pendingNextStep !== null
        ? pendingNextStep.exerciseId === 'closed-rest'
        : currentStep?.exerciseId === 'closed-rest';
  const isDimmedTarget = veilMounted && rawDimmedTarget;

  const isStageBusy =
    stagePhase === 'opening' ||
    stagePhase === 'focusing' ||
    stagePhase === 'outro' ||
    stagePhase === 'bridging' ||
    stagePhase === 'finishing' ||
    stagePhase === 'closing';

  const wakeHud = useCallback(() => {
    if (hudRef.current) {
      hudRef.current.classList.remove('is-faded');
    }
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      if (
        hudRef.current &&
        !isPausedRef.current &&
        stagePhaseRef.current !== 'focusing' &&
        stagePhaseRef.current !== 'bridging'
      ) {
        hudRef.current.classList.add('is-faded');
      }
      hudTimerRef.current = null;
    }, HUD_IDLE_TIMEOUT_MS);
  }, []);

  useEffect(() => {
    if (isPaused || stagePhase === 'focusing' || stagePhase === 'bridging') {
      if (hudRef.current) {
        hudRef.current.classList.remove('is-faded');
      }
    } else {
      wakeHud();
    }
  }, [isPaused, stagePhase, wakeHud]);

  // Enable cinema veil transitions after first painted frame
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setVeilMounted(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, []);

  const hasLaunchMorphRef = useRef<boolean>(hasLaunchMorph);
  const onStagePaintedRef = useRef(onStagePainted);
  onStagePaintedRef.current = onStagePainted;

  // Initial opening morph -> center dot focusing ritual -> step-0 intro -> active
  useEffect(() => {
    const {
      launchMorphMs: morphMs,
      openingMs: defaultOpenMs,
      focusingMs: focusMs,
      initialIntroMs: firstIntroMs,
    } = timingsRef.current;
    const openMs = hasLaunchMorphRef.current ? morphMs : defaultOpenMs;
    const firstDimmed = stepsRef.current[0]?.exerciseId === 'closed-rest';
    setBridgeFromDimmed(firstDimmed);
    setBridgeToDimmed(firstDimmed);
    setActiveMorphMs(openMs);
    setActiveVeilMs(
      Math.max(950, openMs + focusMs + Math.round(firstIntroMs * 0.45)),
    );
    setStagePhase('opening');

    if (!hasLaunchMorphRef.current) {
      window.requestAnimationFrame(() => {
        onStagePaintedRef.current?.();
      });
    }

    scheduleTransition(() => {
      setActiveMorphMs(focusMs);
      setStagePhase('focusing');
      const firstStep = stepsRef.current[0];
      if (firstStep) {
        const firstMeta = getExerciseMeta(firstStep.exerciseId);
        soundEngine.speakAnnouncement(
          audioModeRef.current,
          formatModuleAnnouncement(firstStep.exerciseId, firstMeta.name),
        );
      }

      scheduleTransition(() => {
        setActiveMorphMs(firstIntroMs);
        setStagePhase('intro');

        scheduleTransition(() => {
          setStagePhase('active');
        }, firstIntroMs);
      }, focusMs);
    }, openMs);

    return () => {
      clearTransitionTimers();
    };
  }, [clearTransitionTimers, scheduleTransition]);

  useEffect(() => {
    wakeHud();
  }, [currentIndex, wakeHud]);

  useEffect(() => {
    const handleActivity = () => wakeHud();
    window.addEventListener('mousemove', handleActivity, { passive: true });
    window.addEventListener('pointerdown', handleActivity, { passive: true });
    return () => {
      window.removeEventListener('mousemove', handleActivity);
      window.removeEventListener('pointerdown', handleActivity);
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
      }
    };
  }, [wakeHud]);

  useEffect(() => {
    if (platformAdapter.kind !== 'web') {
      return;
    }
    const syncFullscreen = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    wakeHud();
    const nextFullscreen =
      platformAdapter.kind === 'tauri'
        ? !isFullscreen
        : !Boolean(document.fullscreenElement);
    void platformAdapter.setFullscreen(nextFullscreen).then((active) => {
      setIsFullscreen(active);
    });
  }, [isFullscreen, wakeHud]);

  const cycleAudioMode = useCallback(() => {
    void soundEngine.unlock();
    wakeHud();
    const idx = AUDIO_CYCLE.indexOf(audioModeRef.current);
    const next = AUDIO_CYCLE[(idx + 1) % AUDIO_CYCLE.length];
    if (next !== 'voice') {
      soundEngine.stopSpeech();
    }
    onAudioModeChange(next);
  }, [onAudioModeChange, wakeHud]);

  const finalizeSession = useCallback(() => {
    const ids = completedIdsRef.current;
    const totalSec = completedSecRef.current;
    platformAdapter.setWindowAttention(false);
    exitFullscreenSafely();

    if (ids.length === 0) {
      soundEngine.stopSpeech();
      onExitEarly();
      return;
    }

    completedNormallyRef.current = true;
    const recentlyPlayedComplete = Date.now() - lastCompleteCueAtRef.current < 3200;
    if (!recentlyPlayedComplete) {
      soundEngine.stopSpeech();
      soundEngine.playCue('complete', audioModeRef.current);
    }

    const session = recordSession({
      exerciseIds: ids,
      totalDurationSec: totalSec,
      planId,
      planName,
    });
    onCompleteQueue(session);
  }, [onCompleteQueue, onExitEarly, planId, planName]);

  const beginStepTransition = useCallback(
    (nextIndex: number, isSkip = false) => {
      const effectiveTotal = isSkip
        ? Math.min(totalTransitionMsRef.current, SKIP_MAX_TOTAL_MS)
        : totalTransitionMsRef.current;
      const { outroMs: oMs, bridgeMs: bMs, introMs: iMs } =
        computeTimings(effectiveTotal);

      const fromDimmed = steps[currentIndex]?.exerciseId === 'closed-rest';
      const toDimmed = steps[nextIndex]?.exerciseId === 'closed-rest';

      clearTransitionTimers();
      soundEngine.stopSpeech(!isSkip);
      setIsPaused(false);
      setPendingNextIndex(nextIndex);
      setBridgeFromDimmed(fromDimmed);
      setBridgeToDimmed(toDimmed);
      setActiveVeilMs(Math.max(900, oMs + bMs));
      setActiveMorphMs(oMs);
      setStagePhase('outro');

      scheduleTransition(() => {
        setActiveMorphMs(bMs);
        setStagePhase('bridging');
        wakeHud();
        const upcomingStep = stepsRef.current[nextIndex];
        if (upcomingStep) {
          const upcomingMeta = getExerciseMeta(upcomingStep.exerciseId);
          soundEngine.speakAnnouncement(
            audioModeRef.current,
            formatModuleAnnouncement(upcomingStep.exerciseId, upcomingMeta.name),
          );
        }

        scheduleTransition(() => {
          setCurrentIndex(nextIndex);
          setPendingNextIndex(null);
          setIsPaused(false);
          setActiveMorphMs(iMs);
          setStagePhase('intro');
          isTransitioningRef.current = false;

          scheduleTransition(() => {
            setStagePhase('active');
          }, iMs);
        }, bMs);
      }, oMs);
    },
    [clearTransitionTimers, currentIndex, scheduleTransition, steps, wakeHud],
  );

  const beginFinishSession = useCallback(
    (isSkip = false) => {
      const effectiveTotal = isSkip
        ? Math.min(totalTransitionMsRef.current, SKIP_MAX_TOTAL_MS)
        : totalTransitionMsRef.current;
      const { finalOutroMs: fMs, closingMs: cMs } = computeTimings(effectiveTotal);
      const fromDimmed = steps[currentIndex]?.exerciseId === 'closed-rest';

      clearTransitionTimers();
      setIsPaused(false);
      setPendingNextIndex(null);
      setBridgeFromDimmed(fromDimmed);
      setBridgeToDimmed(false);
      setActiveVeilMs(Math.max(760, fMs + cMs));
      setActiveMorphMs(fMs);
      setStagePhase('finishing');

      scheduleTransition(() => {
        setActiveMorphMs(cMs);
        setStagePhase('closing');

        scheduleTransition(() => {
          finalizeSession();
        }, cMs);
      }, fMs);
    },
    [clearTransitionTimers, currentIndex, finalizeSession, scheduleTransition, steps],
  );

  const handleCue = useCallback((cue: AudioCueType, voiceText?: string) => {
    const phase = stagePhaseRef.current;
    if (
      phase === 'opening' ||
      phase === 'focusing' ||
      phase === 'outro' ||
      phase === 'bridging' ||
      phase === 'closing'
    ) {
      return;
    }
    if (cue === 'complete') {
      lastCompleteCueAtRef.current = Date.now();
    }
    soundEngine.playCue(cue, audioModeRef.current, voiceText);
  }, []);

  const handleBreathBeat = useCallback(
    (
      phase: 'inhale' | 'exhale',
      frequencyHz: number,
      isPhaseStart: boolean,
      voiceText?: string,
    ) => {
      if (stagePhaseRef.current !== 'active') {
        return;
      }
      soundEngine.playBreathBeat(
        audioModeRef.current,
        phase,
        frequencyHz,
        isPhaseStart,
        voiceText,
      );
    },
    [],
  );

  const handleStepComplete = useCallback(() => {
    if (
      finishedStepIndexRef.current === currentIndex ||
      isTransitioningRef.current ||
      !currentStep
    ) {
      return;
    }
    finishedStepIndexRef.current = currentIndex;
    isTransitioningRef.current = true;

    completedIdsRef.current = [...completedIdsRef.current, currentStep.exerciseId];
    completedSecRef.current += currentStep.durationSec;

    if (currentIndex + 1 < steps.length) {
      beginStepTransition(currentIndex + 1, false);
    } else {
      beginFinishSession(false);
    }
  }, [
    beginFinishSession,
    beginStepTransition,
    currentIndex,
    currentStep,
    steps.length,
  ]);

  const handleSkipCurrent = useCallback(() => {
    if (
      isTransitioningRef.current ||
      stagePhaseRef.current === 'opening' ||
      stagePhaseRef.current === 'focusing'
    ) {
      return;
    }
    finishedStepIndexRef.current = currentIndex;
    isTransitioningRef.current = true;
    soundEngine.stopSpeech();
    wakeHud();

    if (currentIndex + 1 < steps.length) {
      beginStepTransition(currentIndex + 1, true);
    } else {
      beginFinishSession(true);
    }
  }, [beginFinishSession, beginStepTransition, currentIndex, steps.length, wakeHud]);

  const handleExit = useCallback(() => {
    clearTransitionTimers();
    isTransitioningRef.current = false;
    if (completedIdsRef.current.length > 0) {
      finalizeSession();
      return;
    }
    soundEngine.stopSpeech();
    platformAdapter.setWindowAttention(false);
    exitFullscreenSafely();
    onExitEarly();
  }, [clearTransitionTimers, finalizeSession, onExitEarly]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      wakeHud();
      if (event.key === 'Escape') {
        event.preventDefault();
        handleExit();
        return;
      }
      if (
        event.code === 'Space' &&
        stagePhaseRef.current === 'active' &&
        !isTransitioningRef.current &&
        !(event.target instanceof HTMLButtonElement) &&
        !(event.target instanceof HTMLInputElement)
      ) {
        event.preventDefault();
        setIsPaused((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [handleExit, wakeHud]);

  useEffect(() => {
    return () => {
      clearTransitionTimers();
      if (!completedNormallyRef.current) {
        soundEngine.stopSpeech();
      }
      exitFullscreenSafely();
    };
  }, [clearTransitionTimers]);

  if (!currentStep || !displayMeta) {
    return null;
  }

  const CurrentExercise = EXERCISE_COMPONENTS[currentStep.exerciseId];
  const showExerciseStage =
    stagePhase === 'intro' ||
    stagePhase === 'active' ||
    stagePhase === 'outro' ||
    stagePhase === 'finishing';
  const showLaunchMorph = stagePhase === 'opening' && Boolean(launchOrigin);
  const showBridgeLayer =
    (stagePhase === 'opening' && !launchOrigin) ||
    stagePhase === 'focusing' ||
    stagePhase === 'bridging' ||
    stagePhase === 'closing';

  const exerciseStageMode: ExerciseStageMode =
    stagePhase === 'intro'
      ? 'intro'
      : stagePhase === 'outro' || stagePhase === 'finishing'
        ? 'outro'
        : 'active';
  const effectivePaused = stagePhase === 'active' ? isPaused : false;

  const veilStyle: CSSProperties = {
    transitionDuration: `${activeVeilMs}ms`,
  };

  return (
    <div
      className={`player-overlay${isDimmedTarget ? ' is-dimmed' : ''}${
        showLaunchMorph ? ' is-morph-opening' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={`正在进行护眼训练：${displayMeta.name}`}
    >
      {/* Dynamic Cinema-Dimming Veil for zero brightness shock */}
      <div
        className={`player-dim-veil${isDimmedTarget ? ' is-active' : ''}`}
        style={veilStyle}
        aria-hidden="true"
      />

      <div
        ref={hudRef}
        className={`player-hud${showLaunchMorph ? ' is-hidden-opening' : ''}`}
      >
        <div className="player-hud-pill player-hud-title-pill">
          <span className="player-hud-name">{displayMeta.name}</span>
          <span className="player-hud-step tabular-nums">
            {displayIndex + 1} / {steps.length}
          </span>
        </div>

        <div className="player-hud-pill" role="toolbar" aria-label="训练控制">
          <button
            type="button"
            className="player-hud-btn"
            onClick={cycleAudioMode}
            title={`切换提示音（当前：${AUDIO_LABELS[audioMode]}）`}
            aria-label={`切换提示音，当前${AUDIO_LABELS[audioMode]}`}
          >
            {audioMode === 'chime' && <Volume2 size={15} />}
            {audioMode === 'voice' && <MessageSquare size={15} />}
            {audioMode === 'mute' && <VolumeX size={15} />}
            <span className="player-hud-btn-label">
              {AUDIO_LABELS[audioMode]}
            </span>
          </button>

          <span className="player-hud-sep" aria-hidden="true" />

          <button
            type="button"
            className="player-hud-btn"
            disabled={stagePhase !== 'active'}
            onClick={() => {
              void soundEngine.unlock();
              wakeHud();
              setIsPaused((prev) => !prev);
            }}
            aria-label={isPaused ? '继续训练' : '暂停训练'}
          >
            {isPaused ? <Play size={15} /> : <Pause size={15} />}
            <span className="player-hud-btn-label">
              {isPaused ? '继续' : '暂停'}
            </span>
          </button>

          <button
            type="button"
            className="player-hud-btn"
            disabled={isStageBusy}
            onClick={handleSkipCurrent}
            aria-label={currentIndex + 1 < steps.length ? '跳过当前项' : '跳过并结束'}
          >
            <SkipForward size={15} />
            <span className="player-hud-btn-label">跳过</span>
          </button>

          <span className="player-hud-sep" aria-hidden="true" />

          <button
            type="button"
            className="player-hud-btn is-icon"
            onClick={toggleFullscreen}
            title={isFullscreen ? '退出全屏' : '进入全屏'}
            aria-label={isFullscreen ? '退出全屏' : '进入全屏'}
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>

          <button
            type="button"
            className="player-hud-btn is-icon"
            onClick={handleExit}
            title="退出训练 (ESC)"
            aria-label="退出训练"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {isPaused && stagePhase === 'active' && (
        <div className="player-paused-pill" role="status">
          <Pause size={12} aria-hidden="true" />
          已暂停 · 按空格继续
        </div>
      )}

      {/* Shared-element launch morph: reminder card -> fullscreen + Start button -> Center Focal Dot */}
      {showLaunchMorph && launchOrigin && (
        <LaunchMorphOverlay
          origin={launchOrigin}
          durationMs={activeMorphMs}
          toDimmed={bridgeToDimmed}
          onFirstFramePainted={onStagePainted}
        />
      )}

      {/* Universal Canonical Center Focal Dot (fallback opening / focusing / bridging / closing) */}
      {showBridgeLayer && (
        <CenterFocalBridge
          key={`${stagePhase}-${currentIndex}-${pendingNextIndex ?? 'end'}`}
          mode={stagePhase}
          durationMs={activeMorphMs}
          fromDimmed={bridgeFromDimmed}
          toDimmed={bridgeToDimmed}
          nextLabel={
            stagePhase === 'focusing'
              ? displayMeta.name
              : stagePhase === 'bridging'
                ? nextMeta?.name
                : undefined
          }
        />
      )}

      <main className="player-stage-full">
        {showExerciseStage && (
          <div key={currentStep.id} className="player-stage-motion">
            <CurrentExercise
              key={currentStep.id}
              durationSec={currentStep.durationSec}
              isPaused={effectivePaused}
              theme={theme}
              stageMode={exerciseStageMode}
              morphDurationMs={
                exerciseStageMode === 'active' ? undefined : activeMorphMs
              }
              onCue={handleCue}
              onBreathBeat={handleBreathBeat}
              onComplete={handleStepComplete}
            />
          </div>
        )}
      </main>
    </div>
  );
}
