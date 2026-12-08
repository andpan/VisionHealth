import { useCallback, useEffect, useRef, useState } from 'react';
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
import { webPlatformAdapter } from '../platform/webAdapter';
import { getExerciseMeta, recordSession } from '../store/storage';
import type {
  AudioCueType,
  AudioMode,
  ExerciseId,
  PlanStep,
  SessionRecord,
  ThemeMode,
} from '../types/vision';

export interface ExercisePlayerProps {
  steps: PlanStep[];
  planId?: string;
  planName?: string;
  theme: ThemeMode;
  audioMode: AudioMode;
  onAudioModeChange: (mode: AudioMode) => void;
  onCompleteQueue: (session: SessionRecord) => void;
  onExitEarly: () => void;
}

type StagePhase = 'entering' | 'active' | 'exiting' | 'bridging' | 'finishing';

const HUD_IDLE_TIMEOUT_MS = 2500;
const ENTER_MS = 520;
const EXIT_MS = 520;
const BRIDGE_MS = 450;
const FINISH_MS = 350;

const AUDIO_CYCLE: AudioMode[] = ['chime', 'voice', 'mute'];
const AUDIO_LABELS: Record<AudioMode, string> = {
  chime: '柔音',
  voice: '语音',
  mute: '静音',
};

function exitFullscreenSafely(): void {
  if (typeof document !== 'undefined' && document.fullscreenElement) {
    document.exitFullscreen?.().catch(() => {});
  }
}

export function ExercisePlayer({
  steps,
  planId,
  planName,
  theme,
  audioMode,
  onAudioModeChange,
  onCompleteQueue,
  onExitEarly,
}: ExercisePlayerProps) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [stagePhase, setStagePhase] = useState<StagePhase>('entering');
  const [pendingNextIndex, setPendingNextIndex] = useState<number | null>(null);
  const [veilMounted, setVeilMounted] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [hudActive, setHudActive] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );

  const audioModeRef = useRef<AudioMode>(audioMode);
  audioModeRef.current = audioMode;

  const stagePhaseRef = useRef<StagePhase>(stagePhase);
  stagePhaseRef.current = stagePhase;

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

  // Target dimming state begins early on exit toward closed-rest and lifts smoothly on exit from closed-rest or finish
  const rawDimmedTarget =
    stagePhase === 'finishing'
      ? false
      : (stagePhase === 'exiting' || stagePhase === 'bridging') &&
          pendingNextStep !== null
        ? pendingNextStep.exerciseId === 'closed-rest'
        : currentStep?.exerciseId === 'closed-rest';
  const isDimmedTarget = veilMounted && rawDimmedTarget;

  const isStageBusy =
    stagePhase === 'exiting' ||
    stagePhase === 'bridging' ||
    stagePhase === 'finishing';

  const wakeHud = useCallback(() => {
    setHudActive(true);
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setHudActive(false);
      hudTimerRef.current = null;
    }, HUD_IDLE_TIMEOUT_MS);
  }, []);

  // Enable cinema veil transitions on first painted frame (prevents abrupt dark snap if step 0 is closed-rest)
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

  // Initial entering -> active settle
  useEffect(() => {
    scheduleTransition(() => {
      setStagePhase('active');
    }, ENTER_MS);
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
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  }, [wakeHud]);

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
    webPlatformAdapter.setWindowAttention(false);
    exitFullscreenSafely();

    if (ids.length === 0) {
      soundEngine.stopSpeech();
      onExitEarly();
      return;
    }

    completedNormallyRef.current = true;
    const recentlyPlayedComplete = Date.now() - lastCompleteCueAtRef.current < 1200;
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
    (nextIndex: number) => {
      clearTransitionTimers();
      soundEngine.stopSpeech();
      setPendingNextIndex(nextIndex);
      setStagePhase('exiting');

      scheduleTransition(() => {
        setStagePhase('bridging');
        wakeHud();

        scheduleTransition(() => {
          setCurrentIndex(nextIndex);
          setPendingNextIndex(null);
          setIsPaused(false);
          setStagePhase('entering');
          isTransitioningRef.current = false;

          scheduleTransition(() => {
            setStagePhase('active');
          }, ENTER_MS);
        }, BRIDGE_MS);
      }, EXIT_MS);
    },
    [clearTransitionTimers, scheduleTransition, wakeHud],
  );

  const beginFinishSession = useCallback(() => {
    clearTransitionTimers();
    setPendingNextIndex(null);
    setStagePhase('finishing');
    scheduleTransition(() => {
      finalizeSession();
    }, FINISH_MS);
  }, [clearTransitionTimers, finalizeSession, scheduleTransition]);

  const handleCue = useCallback((cue: AudioCueType, voiceText?: string) => {
    const phase = stagePhaseRef.current;
    if (phase === 'exiting' || phase === 'bridging') {
      return;
    }
    if (cue === 'complete') {
      lastCompleteCueAtRef.current = Date.now();
    }
    soundEngine.playCue(cue, audioModeRef.current, voiceText);
  }, []);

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
      beginStepTransition(currentIndex + 1);
    } else {
      beginFinishSession();
    }
  }, [
    beginFinishSession,
    beginStepTransition,
    currentIndex,
    currentStep,
    steps.length,
  ]);

  const handleSkipCurrent = useCallback(() => {
    if (isTransitioningRef.current) {
      return;
    }
    finishedStepIndexRef.current = currentIndex;
    isTransitioningRef.current = true;
    soundEngine.stopSpeech();
    wakeHud();

    if (currentIndex + 1 < steps.length) {
      beginStepTransition(currentIndex + 1);
    } else {
      beginFinishSession();
    }
  }, [beginFinishSession, beginStepTransition, currentIndex, steps.length, wakeHud]);

  const handleExit = useCallback(() => {
    clearTransitionTimers();
    isTransitioningRef.current = false;
    soundEngine.stopSpeech();
    webPlatformAdapter.setWindowAttention(false);
    exitFullscreenSafely();
    onExitEarly();
  }, [clearTransitionTimers, onExitEarly]);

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
  const isHudFaded = !hudActive && !isPaused && stagePhase !== 'bridging';
  const freezeExercise =
    isPaused || stagePhase === 'exiting' || stagePhase === 'finishing';

  return (
    <div
      className={`player-overlay${isDimmedTarget ? ' is-dimmed' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`正在进行护眼训练：${displayMeta.name}`}
    >
      {/* Permanent 1.8s Cinema-Dimming Veil for zero brightness shock */}
      <div
        className={`player-dim-veil${isDimmedTarget ? ' is-active' : ''}`}
        aria-hidden="true"
      />

      <div className={`player-hud${isHudFaded ? ' is-faded' : ''}`}>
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
            disabled={isStageBusy}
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

      {isPaused && !isStageBusy && (
        <div className="player-paused-pill" role="status">
          <Pause size={12} aria-hidden="true" />
          已暂停 · 按空格继续
        </div>
      )}

      {/* Center-Anchored Module Transition Bridge at exact (50vw, 50vh) */}
      {stagePhase === 'bridging' && nextMeta && (
        <div className="player-bridge-layer" role="status" aria-live="polite">
          <div className="player-bridge-anchor" aria-hidden="true">
            <span className="player-bridge-halo" />
            <span className="player-bridge-ring" />
            <span className="player-bridge-dot" />
          </div>
          <p className="player-bridge-label">下一项 · {nextMeta.name}</p>
        </div>
      )}

      <main className="player-stage-full">
        {stagePhase !== 'bridging' && (
          <div
            key={currentStep.id}
            className={`player-stage-motion is-${stagePhase}`}
          >
            <CurrentExercise
              key={currentStep.id}
              durationSec={currentStep.durationSec}
              isPaused={freezeExercise}
              theme={theme}
              onCue={handleCue}
              onComplete={handleStepComplete}
            />
          </div>
        )}
      </main>
    </div>
  );
}
