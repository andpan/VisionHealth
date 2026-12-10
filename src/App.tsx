import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellOff,
  Clock,
  Layers,
  Moon,
  SlidersHorizontal,
  Sun,
  TimerReset,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { DesktopSettingsModal } from './components/DesktopSettingsModal';
import { ExercisePlayer } from './components/ExercisePlayer';
import { FeedbackModal } from './components/FeedbackModal';
import { MedicalNotice } from './components/MedicalNotice';
import { PlanStudio } from './components/PlanStudio';
import { ReminderModal } from './components/ReminderModal';
import { StatsPanel } from './components/StatsPanel';
import {
  TimerDashboard,
  formatCountdown,
  formatIntervalText,
  type TimerStatus,
} from './components/TimerDashboard';
import {
  platformAdapter,
  type NotificationPermissionState,
  type PlatformInfo,
} from './platform';
import {
  clearSessions,
  clampTransitionDurationSec,
  computeIntervalSec,
  computeStats,
  createNewPlan,
  createPlanStep,
  getActivePlan,
  loadSessions,
  loadSettings,
  resetPresetPlans,
  saveSettings,
  updateSessionRating,
} from './store/storage';
import type {
  AppSettings,
  AudioMode,
  DesktopSettings,
  ExerciseId,
  FeedbackRating,
  PlanStep,
  ReminderWindowPayload,
  SessionRecord,
  ThemeMode,
  TrainingLaunchOrigin,
  VisionPlan,
} from './types/vision';
import './components/components.css';

type NavTab = 'timer' | 'plans' | 'stats';

interface ActiveTrainingRun {
  steps: PlanStep[];
  planId?: string;
  planName?: string;
  launchOrigin?: TrainingLaunchOrigin;
}

const SNOOZE_DURATION_SEC = 5 * 60;
const IDLE_POLL_INTERVAL_MS = 5000;
const IDLE_RESUME_THRESHOLD_SEC = 3;
const TOAST_FADE_START_MS = 3100;
const TOAST_TOTAL_MS = 3500;

function isStandaloneReminderMode(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return new URLSearchParams(window.location.search).get('window') === 'reminder';
}

function normalizeLaunchOriginForFullscreen(
  origin?: TrainingLaunchOrigin,
): TrainingLaunchOrigin | undefined {
  if (!origin || origin.source !== 'button' || platformAdapter.kind !== 'tauri') {
    return origin;
  }
  if (typeof window === 'undefined') {
    return origin;
  }
  const isAlreadyFullscreen =
    window.innerWidth >= window.screen.width - 24 &&
    window.innerHeight >= window.screen.height - 24;
  if (isAlreadyFullscreen) {
    return origin;
  }
  const offsetX = Math.max(0, window.screenX || 0);
  const offsetY = Math.max(0, window.screenY || 0);
  return {
    ...origin,
    buttonRect: {
      ...origin.buttonRect,
      x: origin.buttonRect.x + offsetX,
      y: origin.buttonRect.y + offsetY,
    },
  };
}

function waitForNextFrame(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
}

function waitForWindowReady(): Promise<void> {
  return new Promise((resolve) => {
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => resolve());
    });
  });
}

function buildFallbackReminderPayload(): ReminderWindowPayload {
  const saved = loadSettings();
  const active = getActivePlan(saved);
  return {
    plans: saved.plans,
    activePlanId: active.id,
    theme: saved.theme,
    revision: 0,
    isPreview: false,
  };
}

function StandaloneReminderApp() {
  const [payload, setPayload] = useState<ReminderWindowPayload>(() =>
    buildFallbackReminderPayload(),
  );

  useEffect(() => {
    document.documentElement.classList.add('is-reminder-window');
    document.body.classList.add('is-reminder-window');
    return () => {
      document.documentElement.classList.remove('is-reminder-window');
      document.body.classList.remove('is-reminder-window');
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = payload.theme;
  }, [payload.theme]);

  useEffect(() => {
    let mounted = true;
    void platformAdapter.getPendingReminderPayload().then((pending) => {
      if (mounted && pending && pending.plans.length > 0) {
        setPayload(pending);
      }
    });
    const unsubscribe = platformAdapter.onReminderPayload((incoming) => {
      if (incoming && incoming.plans.length > 0) {
        setPayload(incoming);
      }
    });
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  const activePlan = useMemo(
    () =>
      payload.plans.find((plan) => plan.id === payload.activePlanId) ??
      payload.plans[0],
    [payload],
  );

  if (!activePlan) {
    return null;
  }

  return (
    <ReminderModal
      isOpen
      standalone
      plans={payload.plans}
      activePlan={activePlan}
      revision={payload.revision ?? 0}
      isPreview={payload.isPreview === true}
      onStartPlan={(plan, launchOrigin) => {
        void platformAdapter.emitReminderAction({
          type: 'start',
          planId: plan.id,
          launchOrigin,
        });
      }}
      onSnooze={() => {
        void platformAdapter.emitReminderAction({ type: 'snooze' });
      }}
      onSkip={() => {
        void platformAdapter.emitReminderAction({ type: 'skip' });
      }}
      onDismiss={() => {
        void platformAdapter.emitReminderAction({ type: 'dismiss' });
      }}
    />
  );
}

function MainApp() {
  const initialSettingsRef = useRef<AppSettings | null>(null);
  if (initialSettingsRef.current === null) {
    initialSettingsRef.current = loadSettings();
  }

  const [activeTab, setActiveTab] = useState<NavTab>('timer');
  const [settings, setSettings] = useState<AppSettings>(
    () => initialSettingsRef.current as AppSettings,
  );
  const [editingPlanId, setEditingPlanId] = useState<string>(() =>
    getActivePlan(initialSettingsRef.current as AppSettings).id,
  );
  const [sessions, setSessions] = useState<SessionRecord[]>(() => loadSessions());
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() =>
      platformAdapter.getNotificationPermission(),
    );
  const [autoStartEnabled, setAutoStartEnabled] = useState<boolean>(false);
  const [autoStartBusy, setAutoStartBusy] = useState<boolean>(false);
  const [platformInfo, setPlatformInfo] = useState<PlatformInfo | null>(null);
  const [showDesktopSettings, setShowDesktopSettings] = useState<boolean>(false);

  const activePlan = useMemo(() => getActivePlan(settings), [settings]);
  const intervalTotalSec = useMemo(
    () => computeIntervalSec(activePlan.intervalValue, activePlan.intervalUnit),
    [activePlan.intervalValue, activePlan.intervalUnit],
  );

  // Wall-clock anchored single-track timer state (driven by activePlan)
  const [timerStatus, setTimerStatus] = useState<TimerStatus>('idle');
  const [timerTotalSec, setTimerTotalSec] = useState<number>(intervalTotalSec);
  const [remainingMs, setRemainingMs] = useState<number>(intervalTotalSec * 1000);
  const [isSnoozed, setIsSnoozed] = useState<boolean>(false);
  const [isIdleAway, setIsIdleAway] = useState<boolean>(false);
  const [dndDeferReason, setDndDeferReason] = useState<string | null>(null);
  const targetEndTimeRef = useRef<number | null>(null);
  const resumeTimerAfterEarlyExitRef = useRef<boolean>(false);
  const checkingDueRef = useRef<boolean>(false);
  const lastSyncedPlanKeyRef = useRef<string>(
    `${activePlan.id}:${intervalTotalSec}`,
  );

  // Gentle non-blocking toast (e.g. idle auto-reset)
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastFading, setToastFading] = useState<boolean>(false);
  const toastFadeTimerRef = useRef<number | null>(null);
  const toastClearTimerRef = useRef<number | null>(null);

  // Active overlays
  const [showReminder, setShowReminder] = useState<boolean>(false);
  const [reminderRevision, setReminderRevision] = useState<number>(0);
  const [isReminderPreview, setIsReminderPreview] = useState<boolean>(false);
  const [launchShieldMode, setLaunchShieldMode] = useState<
    'none' | 'normal' | 'dimmed'
  >('none');
  const [activeRun, setActiveRun] = useState<ActiveTrainingRun | null>(null);
  const [pendingFeedback, setPendingFeedback] = useState<SessionRecord | null>(
    null,
  );

  const reminderRevisionRef = useRef<number>(0);
  const isReminderPreviewRef = useRef<boolean>(false);
  const reminderHideFallbackTimerRef = useRef<number | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const activePlanRef = useRef(activePlan);
  activePlanRef.current = activePlan;

  const intervalTotalSecRef = useRef(intervalTotalSec);
  intervalTotalSecRef.current = intervalTotalSec;

  const timerStatusRef = useRef(timerStatus);
  timerStatusRef.current = timerStatus;

  const isIdleAwayRef = useRef(isIdleAway);
  isIdleAwayRef.current = isIdleAway;

  const activeRunRef = useRef(activeRun);
  activeRunRef.current = activeRun;

  const showReminderRef = useRef(showReminder);
  showReminderRef.current = showReminder;

  const remainingMsRef = useRef(remainingMs);
  remainingMsRef.current = remainingMs;

  const stats = useMemo(() => computeStats(sessions), [sessions]);

  const showGentleToast = useCallback((message: string) => {
    if (toastFadeTimerRef.current !== null) {
      window.clearTimeout(toastFadeTimerRef.current);
      toastFadeTimerRef.current = null;
    }
    if (toastClearTimerRef.current !== null) {
      window.clearTimeout(toastClearTimerRef.current);
      toastClearTimerRef.current = null;
    }
    setToastFading(false);
    setToastMessage(message);
    toastFadeTimerRef.current = window.setTimeout(() => {
      setToastFading(true);
      toastFadeTimerRef.current = null;
    }, TOAST_FADE_START_MS);
    toastClearTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      setToastFading(false);
      toastClearTimerRef.current = null;
    }, TOAST_TOTAL_MS);
  }, []);

  // Sync theme to document root & persist settings
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    saveSettings(settings);
  }, [settings]);

  // Startup native desktop capability sync
  useEffect(() => {
    let active = true;
    void platformAdapter.syncNotificationPermission().then((perm) => {
      if (active) {
        setNotificationPermission(perm);
      }
    });
    void platformAdapter.getPlatformInfo().then((info) => {
      if (active) {
        setPlatformInfo(info);
      }
    });
    if (platformAdapter.supportsAutoStart) {
      void platformAdapter.getAutoStart().then((enabled) => {
        if (active) {
          setAutoStartEnabled(enabled);
        }
      });
    }
    return () => {
      active = false;
    };
  }, []);

  // Sync close-to-tray preference with native window handler
  useEffect(() => {
    void platformAdapter.setCloseToTray(settings.desktop.closeToTray);
  }, [settings.desktop.closeToTray]);

  // Whenever active plan or its interval changes, immediately resync countdown
  useEffect(() => {
    const nextKey = `${activePlan.id}:${intervalTotalSec}`;
    if (nextKey === lastSyncedPlanKeyRef.current) {
      return;
    }
    lastSyncedPlanKeyRef.current = nextKey;
    const nextMs = intervalTotalSec * 1000;
    setIsSnoozed(false);
    setIsIdleAway(false);
    setDndDeferReason(null);
    setTimerTotalSec(intervalTotalSec);
    setRemainingMs(nextMs);
    if (timerStatus === 'running') {
      targetEndTimeRef.current = Date.now() + nextMs;
    } else {
      targetEndTimeRef.current = null;
      setTimerStatus('idle');
    }
  }, [activePlan.id, intervalTotalSec, timerStatus]);

  // Clean up window attention & toast timers on unmount
  useEffect(() => {
    return () => {
      platformAdapter.setWindowAttention(false);
      if (toastFadeTimerRef.current !== null) {
        window.clearTimeout(toastFadeTimerRef.current);
      }
      if (toastClearTimerRef.current !== null) {
        window.clearTimeout(toastClearTimerRef.current);
      }
      if (reminderHideFallbackTimerRef.current !== null) {
        window.clearTimeout(reminderHideFallbackTimerRef.current);
      }
    };
  }, []);

  const startFreshWorkBlock = useCallback(
    (durationSec: number, snoozed = false, deferReason: string | null = null) => {
      const ms = Math.max(1000, durationSec * 1000);
      setTimerTotalSec(durationSec);
      setRemainingMs(ms);
      setIsSnoozed(snoozed);
      setIsIdleAway(false);
      setDndDeferReason(deferReason);
      targetEndTimeRef.current = Date.now() + ms;
      setTimerStatus('running');
    },
    [],
  );

  const presentReminder = useCallback(
    async (isPreview = false) => {
      if (activeRunRef.current) {
        return;
      }
      const currentSettings = settingsRef.current;
      const plan = activePlanRef.current;
      const nextRevision = reminderRevisionRef.current + 1;
      reminderRevisionRef.current = nextRevision;
      isReminderPreviewRef.current = isPreview;
      setReminderRevision(nextRevision);
      setIsReminderPreview(isPreview);

      soundEngine.playReminderChime(currentSettings.audioMode);
      void platformAdapter.sendNotification(
        `舒目 · ${plan.name}`,
        `已连续用眼 ${formatIntervalText(plan.intervalValue, plan.intervalUnit)}，请放松双眼或从托盘开始训练。`,
        {
          tag: 'vision-health-reminder',
          silent: true,
        },
      );
      platformAdapter.setWindowAttention(true, '该放松眼睛啦');

      // When standalone popup card is disabled on desktop (for real due reminders),
      // notify softly via OS notification + chime + taskbar/tray without popping a hidden modal.
      if (
        platformAdapter.supportsStandaloneReminder &&
        !isPreview &&
        !currentSettings.desktop.gentlePopupOnReminder
      ) {
        startFreshWorkBlock(intervalTotalSecRef.current, false, null);
        return;
      }

      if (
        platformAdapter.supportsStandaloneReminder &&
        (currentSettings.desktop.gentlePopupOnReminder || isPreview)
      ) {
        const shown = await platformAdapter.showStandaloneReminder({
          plans: currentSettings.plans,
          activePlanId: plan.id,
          theme: currentSettings.theme,
          revision: nextRevision,
          isPreview,
        });
        if (shown) {
          return;
        }
      }

      if (currentSettings.desktop.gentlePopupOnReminder && !isPreview) {
        void platformAdapter.presentReminderWindow(false);
      }
      setShowReminder(true);
    },
    [startFreshWorkBlock],
  );

  const handleTimerDue = useCallback(async () => {
    if (activeRunRef.current || checkingDueRef.current) {
      return;
    }
    checkingDueRef.current = true;
    try {
      const desktop = settingsRef.current.desktop;
      let deferReason: string | null = null;

      if (desktop.manualDnd) {
        deferReason = '手动勿扰';
      } else if (
        platformAdapter.supportsDndDetection &&
        desktop.dndAutoDeferEnabled
      ) {
        const dnd = await platformAdapter.getDndStatus();
        if (dnd.isBusy) {
          deferReason = dnd.reason.trim() || '全屏或演示中';
        }
      }

      if (activeRunRef.current) {
        return;
      }

      if (deferReason) {
        // DND hit: no modal, no sound, no popup — gently defer 5 minutes
        startFreshWorkBlock(SNOOZE_DURATION_SEC, true, deferReason);
        return;
      }

      setDndDeferReason(null);
      await presentReminder(false);
    } finally {
      checkingDueRef.current = false;
    }
  }, [presentReminder, startFreshWorkBlock]);

  // Wall-clock drift-free countdown loop (pauses consumption when idle-away)
  useEffect(() => {
    if (timerStatus !== 'running' || isIdleAway) {
      return;
    }
    if (targetEndTimeRef.current === null) {
      targetEndTimeRef.current = Date.now() + remainingMs;
    }

    const syncClock = () => {
      const target = targetEndTimeRef.current;
      if (target === null) {
        return;
      }
      const left = Math.max(0, target - Date.now());
      setRemainingMs(left);
      if (left <= 0) {
        targetEndTimeRef.current = null;
        setTimerStatus('idle');
        setIsSnoozed(false);
        void handleTimerDue();
      }
    };

    syncClock();
    const timerId = window.setInterval(syncClock, 250);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [timerStatus, isIdleAway, handleTimerDue]);

  // Global keyboard/mouse idle auto-reset (desktop only, polled every 5s)
  useEffect(() => {
    const { idleResetEnabled, idleThresholdMinutes } = settings.desktop;
    if (!platformAdapter.supportsIdleDetection || !idleResetEnabled) {
      if (isIdleAwayRef.current) {
        setIsIdleAway(false);
      }
      return;
    }

    let cancelled = false;
    const thresholdSec = idleThresholdMinutes * 60;

    const pollIdle = async () => {
      if (cancelled || activeRunRef.current) {
        return;
      }
      const idleSec = await platformAdapter.getSystemIdleSeconds();
      if (cancelled || activeRunRef.current) {
        return;
      }

      if (
        !isIdleAwayRef.current &&
        timerStatusRef.current === 'running' &&
        idleSec >= thresholdSec
      ) {
        if (targetEndTimeRef.current !== null) {
          setRemainingMs(Math.max(0, targetEndTimeRef.current - Date.now()));
          targetEndTimeRef.current = null;
        }
        isIdleAwayRef.current = true;
        setIsIdleAway(true);
        return;
      }

      if (isIdleAwayRef.current && idleSec < IDLE_RESUME_THRESHOLD_SEC) {
        isIdleAwayRef.current = false;
        setIsIdleAway(false);
        startFreshWorkBlock(intervalTotalSecRef.current, false, null);
        showGentleToast('检测到离席休息，护眼计时已自动重置');
      }
    };

    const timerId = window.setInterval(() => {
      void pollIdle();
    }, IDLE_POLL_INTERVAL_MS);

    return () => {
      cancelled = true;
      window.clearInterval(timerId);
    };
  }, [
    settings.desktop.idleResetEnabled,
    settings.desktop.idleThresholdMinutes,
    showGentleToast,
    startFreshWorkBlock,
  ]);

  const handleStartTimer = useCallback(() => {
    void soundEngine.unlock();
    platformAdapter.setWindowAttention(false);
    setIsIdleAway(false);
    const nextMs = remainingMs > 0 ? remainingMs : intervalTotalSec * 1000;
    if (remainingMs <= 0) {
      setTimerTotalSec(intervalTotalSec);
      setIsSnoozed(false);
      setDndDeferReason(null);
    }
    setRemainingMs(nextMs);
    targetEndTimeRef.current = Date.now() + nextMs;
    setTimerStatus('running');
  }, [intervalTotalSec, remainingMs]);

  const handlePauseTimer = useCallback(() => {
    if (targetEndTimeRef.current !== null) {
      const left = Math.max(0, targetEndTimeRef.current - Date.now());
      setRemainingMs(left);
      targetEndTimeRef.current = null;
    }
    setIsIdleAway(false);
    setTimerStatus('paused');
  }, []);

  const handleResetTimer = useCallback(() => {
    targetEndTimeRef.current = null;
    setTimerStatus('idle');
    setIsSnoozed(false);
    setIsIdleAway(false);
    setDndDeferReason(null);
    setTimerTotalSec(intervalTotalSec);
    setRemainingMs(intervalTotalSec * 1000);
    platformAdapter.setWindowAttention(false);
  }, [intervalTotalSec]);

  const handleTestReminder = useCallback(() => {
    void soundEngine.unlock();
    // Manual preview intentionally bypasses DND deferral and never mutates the active countdown on dismiss
    void presentReminder(true);
  }, [presentReminder]);

  const handleThemeToggle = () => {
    void soundEngine.unlock();
    const nextTheme: ThemeMode = settings.theme === 'day' ? 'night' : 'day';
    setSettings((prev) => ({ ...prev, theme: nextTheme }));
  };

  const handleAudioModeChange = useCallback((nextMode: AudioMode) => {
    void soundEngine.unlock();
    if (nextMode !== 'voice') {
      soundEngine.stopSpeech();
    }
    setSettings((prev) => ({ ...prev, audioMode: nextMode }));
  }, []);

  const handleRequestNotifications = async () => {
    void soundEngine.unlock();
    const next = await platformAdapter.requestNotificationPermission();
    setNotificationPermission(next);
  };

  const handleTransitionDurationChange = useCallback((sec: number) => {
    const safeSec = clampTransitionDurationSec(sec);
    setSettings((prev) => ({
      ...prev,
      transitionDurationSec: safeSec,
    }));
  }, []);

  const handleUpdateDesktopSettings = useCallback(
    (patch: Partial<DesktopSettings>) => {
      setSettings((prev) => ({
        ...prev,
        desktop: {
          ...prev.desktop,
          ...patch,
        },
      }));
      if (patch.manualDnd === false) {
        setDndDeferReason((curr) => (curr === '手动勿扰' ? null : curr));
      }
      if (patch.idleResetEnabled === false) {
        setIsIdleAway(false);
      }
    },
    [],
  );

  const handleToggleAutoStart = useCallback(async (enabled: boolean) => {
    if (!platformAdapter.supportsAutoStart) {
      return;
    }
    setAutoStartBusy(true);
    try {
      const actual = await platformAdapter.setAutoStart(enabled);
      setAutoStartEnabled(actual);
    } finally {
      setAutoStartBusy(false);
    }
  }, []);

  // Multi-Plan CRUD handlers
  const handleSetActivePlan = useCallback((planId: string) => {
    setSettings((prev) => {
      if (prev.activePlanId === planId) {
        return prev;
      }
      return { ...prev, activePlanId: planId };
    });
  }, []);

  const handleCreatePlan = useCallback(() => {
    const nextIndex = settingsRef.current.plans.length + 1;
    const created = createNewPlan(`自定义方案 ${nextIndex}`, 30, 'minutes', [
      createPlanStep('blink', 40),
    ]);
    setSettings((prev) => ({
      ...prev,
      plans: [...prev.plans, created],
    }));
    setEditingPlanId(created.id);
  }, []);

  const handleResetPresetPlans = useCallback(() => {
    setSettings((prev) => {
      const nextPlans = resetPresetPlans(prev.plans);
      const activeStillExists = nextPlans.some((p) => p.id === prev.activePlanId);
      return {
        ...prev,
        plans: nextPlans,
        activePlanId: activeStillExists ? prev.activePlanId : nextPlans[0].id,
      };
    });
    showGentleToast('已恢复内置科学默认方案');
  }, [showGentleToast]);

  const handleDuplicatePlan = useCallback((plan: VisionPlan) => {
    const copiedSteps = plan.steps.map((step) =>
      createPlanStep(step.exerciseId, step.durationSec),
    );
    const copy = createNewPlan(
      `${plan.name} 副本`,
      plan.intervalValue,
      plan.intervalUnit,
      copiedSteps,
    );
    setSettings((prev) => ({
      ...prev,
      plans: [...prev.plans, copy],
    }));
    setEditingPlanId(copy.id);
  }, []);

  const handleDeletePlan = useCallback((planId: string) => {
    const current = settingsRef.current;
    if (current.plans.length <= 1) {
      return;
    }
    const nextPlans = current.plans.filter((p) => p.id !== planId);
    const nextActiveId =
      current.activePlanId === planId ? nextPlans[0].id : current.activePlanId;
    setSettings((prev) => {
      if (prev.plans.length <= 1) {
        return prev;
      }
      const filtered = prev.plans.filter((p) => p.id !== planId);
      return {
        ...prev,
        plans: filtered,
        activePlanId:
          prev.activePlanId === planId ? filtered[0].id : prev.activePlanId,
      };
    });
    setEditingPlanId((curr) => (curr === planId ? nextActiveId : curr));
  }, []);

  const handleUpdatePlan = useCallback((updatedPlan: VisionPlan) => {
    setSettings((prev) => ({
      ...prev,
      plans: prev.plans.map((p) => (p.id === updatedPlan.id ? updatedPlan : p)),
    }));
  }, []);

  const handleStagePainted = useCallback(() => {
    if (reminderHideFallbackTimerRef.current !== null) {
      window.clearTimeout(reminderHideFallbackTimerRef.current);
      reminderHideFallbackTimerRef.current = null;
    }
    setLaunchShieldMode('none');
    if (platformAdapter.supportsStandaloneReminder) {
      void platformAdapter.hideStandaloneReminder();
    }
  }, []);

  // Launching full-screen training (plan or single exercise trial)
  const launchTrainingRun = useCallback(
    (
      run: ActiveTrainingRun,
      options?: { skipFullscreen?: boolean; keepReminderUntilPainted?: boolean },
    ) => {
      if (run.steps.length === 0) {
        return;
      }
      void soundEngine.unlock();
      if (
        platformAdapter.supportsStandaloneReminder &&
        !options?.keepReminderUntilPainted
      ) {
        void platformAdapter.hideStandaloneReminder();
      }
      if (!options?.skipFullscreen) {
        // Request native desktop fullscreen (Tauri) or browser Fullscreen API synchronously inside user gesture
        void platformAdapter.setFullscreen(true);
      }

      platformAdapter.setWindowAttention(false);
      isReminderPreviewRef.current = false;
      setIsReminderPreview(false);
      setShowReminder(false);
      setPendingFeedback(null);
      setIsIdleAway(false);
      setDndDeferReason(null);

      if (timerStatusRef.current === 'running') {
        resumeTimerAfterEarlyExitRef.current = true;
        if (targetEndTimeRef.current !== null) {
          setRemainingMs(Math.max(0, targetEndTimeRef.current - Date.now()));
          targetEndTimeRef.current = null;
        }
        setTimerStatus('paused');
      } else {
        resumeTimerAfterEarlyExitRef.current = false;
      }

      setActiveRun(run);
      setLaunchShieldMode('none');
    },
    [],
  );

  const launchPlan = useCallback(
    (
      plan: VisionPlan,
      launchOrigin?: TrainingLaunchOrigin,
      options?: { skipFullscreen?: boolean; keepReminderUntilPainted?: boolean },
    ) => {
      if (plan.steps.length === 0) {
        return;
      }
      launchTrainingRun(
        {
          steps: plan.steps.map((step) => ({ ...step })),
          planId: plan.id,
          planName: plan.name,
          launchOrigin: normalizeLaunchOriginForFullscreen(launchOrigin),
        },
        options,
      );
    },
    [launchTrainingRun],
  );

  const launchSingleExercise = useCallback(
    (exerciseId: ExerciseId, launchOrigin?: TrainingLaunchOrigin) => {
      const durationSec = settingsRef.current.exerciseDurations[exerciseId];
      launchTrainingRun({
        steps: [createPlanStep(exerciseId, durationSec)],
        launchOrigin: normalizeLaunchOriginForFullscreen(launchOrigin),
      });
    },
    [launchTrainingRun],
  );

  const handleSnoozeReminder = useCallback(() => {
    void soundEngine.unlock();
    const wasPreview = isReminderPreviewRef.current;
    isReminderPreviewRef.current = false;
    setIsReminderPreview(false);
    setShowReminder(false);
    if (platformAdapter.supportsStandaloneReminder) {
      void platformAdapter.hideStandaloneReminder();
    }
    platformAdapter.setWindowAttention(false);
    if (wasPreview) {
      return;
    }
    startFreshWorkBlock(SNOOZE_DURATION_SEC, true, null);
  }, [startFreshWorkBlock]);

  const handleSkipReminder = useCallback(() => {
    void soundEngine.unlock();
    const wasPreview = isReminderPreviewRef.current;
    isReminderPreviewRef.current = false;
    setIsReminderPreview(false);
    setShowReminder(false);
    if (platformAdapter.supportsStandaloneReminder) {
      void platformAdapter.hideStandaloneReminder();
    }
    platformAdapter.setWindowAttention(false);
    if (wasPreview) {
      return;
    }
    startFreshWorkBlock(intervalTotalSecRef.current, false, null);
  }, [startFreshWorkBlock]);

  const handleDismissReminder = useCallback(() => {
    const wasPreview = isReminderPreviewRef.current;
    isReminderPreviewRef.current = false;
    setIsReminderPreview(false);
    setShowReminder(false);
    if (platformAdapter.supportsStandaloneReminder) {
      void platformAdapter.hideStandaloneReminder();
    }
    platformAdapter.setWindowAttention(false);
    if (wasPreview) {
      return;
    }
    if (remainingMsRef.current <= 0) {
      startFreshWorkBlock(intervalTotalSecRef.current, false, null);
    }
  }, [startFreshWorkBlock]);

  const handleQueueComplete = useCallback((session: SessionRecord) => {
    resumeTimerAfterEarlyExitRef.current = false;
    setLaunchShieldMode('none');
    setActiveRun(null);
    setSessions(loadSessions());
    setPendingFeedback(session);
  }, []);

  const handleExitPlayerEarly = useCallback(() => {
    setLaunchShieldMode('none');
    setActiveRun(null);
    if (resumeTimerAfterEarlyExitRef.current && remainingMsRef.current > 0) {
      targetEndTimeRef.current = Date.now() + remainingMsRef.current;
      setTimerStatus('running');
    } else if (remainingMsRef.current <= 0) {
      // Due reminder -> entered training -> exited early with 0 completed steps:
      // automatically start a fresh protection cycle so the timer never stalls at 00:00.
      startFreshWorkBlock(intervalTotalSecRef.current, false, null);
    }
    resumeTimerAfterEarlyExitRef.current = false;
  }, [startFreshWorkBlock]);

  const handleSubmitFeedback = useCallback(
    (sessionId: string, rating: FeedbackRating) => {
      const updated = updateSessionRating(sessionId, rating);
      setSessions(updated);
      setPendingFeedback(null);
      startFreshWorkBlock(intervalTotalSec, false, null);
    },
    [intervalTotalSec, startFreshWorkBlock],
  );

  const handleSkipFeedback = useCallback(() => {
    setPendingFeedback(null);
    startFreshWorkBlock(intervalTotalSec, false, null);
  }, [intervalTotalSec, startFreshWorkBlock]);

  const handleClearHistory = useCallback(() => {
    clearSessions();
    setSessions([]);
  }, []);

  // Stable action refs for system tray & standalone reminder subscriptions
  const trayHandlersRef = useRef({
    launchPlan,
    handleSnoozeReminder,
    handleSkipReminder,
    handleDismissReminder,
    handlePauseTimer,
    handleStartTimer,
  });
  trayHandlersRef.current = {
    launchPlan,
    handleSnoozeReminder,
    handleSkipReminder,
    handleDismissReminder,
    handlePauseTimer,
    handleStartTimer,
  };

  // Subscribe to actions from standalone frameless reminder window (Tauri 2)
  useEffect(() => {
    if (!platformAdapter.supportsStandaloneReminder) {
      return;
    }
    return platformAdapter.onReminderAction((action) => {
      if (action.type === 'start') {
        const chosen =
          settingsRef.current.plans.find((p) => p.id === action.planId) ??
          activePlanRef.current;
        const firstDimmed = chosen.steps[0]?.exerciseId === 'closed-rest';

        // Paint opaque stage shield BEFORE un-hiding/fullscreening main window
        // so the timer dashboard ring NEVER bleeds through during handoff.
        setLaunchShieldMode(firstDimmed ? 'dimmed' : 'normal');

        // Safety fallback so reminder window & launch shield always clear
        if (reminderHideFallbackTimerRef.current !== null) {
          window.clearTimeout(reminderHideFallbackTimerRef.current);
        }
        reminderHideFallbackTimerRef.current = window.setTimeout(() => {
          reminderHideFallbackTimerRef.current = null;
          setLaunchShieldMode('none');
          void platformAdapter.hideStandaloneReminder();
        }, 480);

        void waitForNextFrame()
          .then(() => platformAdapter.showMainForTraining(false))
          .then(() => waitForWindowReady())
          .finally(() => {
            if (!activeRunRef.current) {
              trayHandlersRef.current.launchPlan(chosen, action.launchOrigin, {
                skipFullscreen: true,
                keepReminderUntilPainted: true,
              });
            } else {
              setLaunchShieldMode('none');
              void platformAdapter.hideStandaloneReminder();
            }
          });
        return;
      }
      if (action.type === 'snooze') {
        trayHandlersRef.current.handleSnoozeReminder();
        return;
      }
      if (action.type === 'skip') {
        trayHandlersRef.current.handleSkipReminder();
        return;
      }
      if (action.type === 'dismiss') {
        trayHandlersRef.current.handleDismissReminder();
      }
    });
  }, []);

  // Subscribe to native system tray menu actions
  useEffect(() => {
    if (!platformAdapter.supportsTray) {
      return;
    }
    return platformAdapter.onTrayAction((action) => {
      if (action === 'start_now') {
        if (!activeRunRef.current && activePlanRef.current.steps.length > 0) {
          const firstDimmed =
            activePlanRef.current.steps[0]?.exerciseId === 'closed-rest';
          setLaunchShieldMode(firstDimmed ? 'dimmed' : 'normal');
          void waitForNextFrame()
            .then(() => platformAdapter.showMainForTraining())
            .then(() => waitForWindowReady())
            .finally(() => {
              if (!activeRunRef.current) {
                trayHandlersRef.current.launchPlan(
                  activePlanRef.current,
                  undefined,
                  {
                    skipFullscreen: true,
                  },
                );
              } else {
                setLaunchShieldMode('none');
              }
            });
        }
        return;
      }
      if (action === 'snooze') {
        if (!activeRunRef.current) {
          isReminderPreviewRef.current = false;
          setIsReminderPreview(false);
          trayHandlersRef.current.handleSnoozeReminder();
        }
        return;
      }
      if (action === 'toggle_pause') {
        if (activeRunRef.current) {
          return;
        }
        if (timerStatusRef.current === 'running' && !isIdleAwayRef.current) {
          trayHandlersRef.current.handlePauseTimer();
        } else {
          trayHandlersRef.current.handleStartTimer();
        }
        return;
      }
      if (action === 'show') {
        if (!showReminderRef.current) {
          platformAdapter.setWindowAttention(false);
        }
      }
    });
  }, []);

  // Throttled tray state sync (only fires on whole-second tick or state/plan change)
  const remainingDisplaySec = Math.max(0, Math.ceil(remainingMs / 1000));
  const activeRunName = activeRun?.planName ?? null;
  const isTrainingActive = activeRun !== null;

  useEffect(() => {
    if (!platformAdapter.supportsTray) {
      return;
    }
    const clockText = formatCountdown(remainingDisplaySec * 1000).text;
    let statusText: string;
    let tooltip: string;

    if (isTrainingActive) {
      const label = activeRunName ?? '护眼训练';
      statusText = `训练中 · ${label}`;
      tooltip = `舒目 VisionHealth · 正在进行「${label}」`;
    } else if (isIdleAway) {
      statusText = '离席暂挂 · 返回后重置';
      tooltip = `舒目 VisionHealth · 已离席，返回工位后自动重置「${activePlan.name}」`;
    } else if (dndDeferReason) {
      statusText = `勿扰延后中 · ${clockText}`;
      tooltip = `舒目 VisionHealth · 勿扰延后中（${dndDeferReason}）· ${activePlan.name} 剩余 ${clockText}`;
    } else if (timerStatus === 'running') {
      statusText = isSnoozed
        ? `推迟缓冲 · 剩余 ${clockText}`
        : `计时中 · 剩余 ${clockText}`;
      tooltip = `舒目 VisionHealth · ${activePlan.name} · 剩余 ${clockText}${
        settings.desktop.manualDnd ? '（手动勿扰）' : ''
      }`;
    } else if (timerStatus === 'paused') {
      statusText = `已暂停 · 剩余 ${clockText}`;
      tooltip = `舒目 VisionHealth · ${activePlan.name} · 已暂停（剩余 ${clockText}）`;
    } else {
      statusText = `准备就绪 · ${activePlan.name}`;
      tooltip = `舒目 VisionHealth · ${activePlan.name}（每 ${formatIntervalText(
        activePlan.intervalValue,
        activePlan.intervalUnit,
      )}）`;
    }

    void platformAdapter.syncTrayState({
      statusText,
      tooltip,
      isPaused: timerStatus === 'paused' || isIdleAway,
      isRunning: timerStatus === 'running' && !isIdleAway,
      canStartNow: !isTrainingActive && activePlan.steps.length > 0,
      canSnooze: !isTrainingActive,
    });
  }, [
    remainingDisplaySec,
    timerStatus,
    activePlan.name,
    activePlan.intervalValue,
    activePlan.intervalUnit,
    activePlan.steps.length,
    isSnoozed,
    dndDeferReason,
    isIdleAway,
    settings.desktop.manualDnd,
    isTrainingActive,
    activeRunName,
  ]);

  const notifLabel =
    notificationPermission === 'granted'
      ? '通知已开'
      : notificationPermission === 'denied'
        ? '通知已禁'
        : notificationPermission === 'unsupported'
          ? '不支持通知'
          : '开启通知';

  const isDndActive = settings.desktop.manualDnd || Boolean(dndDeferReason);
  const showMiniTimer =
    activeTab !== 'timer' &&
    (timerStatus === 'running' || timerStatus === 'paused');
  const miniClock = formatCountdown(remainingMs).text;
  const miniStateLabel = isIdleAway
    ? '离席'
    : dndDeferReason
      ? '勿扰延后'
      : timerStatus === 'paused'
        ? '已暂停'
        : '计时中';

  const isTrainingLocked = Boolean(activeRun) || launchShieldMode !== 'none';

  return (
    <div
      className={`vh-app-shell${isTrainingLocked ? ' is-training-locked' : ''}`}
    >
      <aside className="vh-sidebar" aria-label="侧边导航与偏好">
        <div className="vh-sidebar-top">
          <div className="vh-brand">
            <div className="vh-brand-mark" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 64 64" fill="none">
                <path
                  d="M10 32c6-10 13.8-15 22-15s16 5 22 15c-6 10-13.8 15-22 15S16 42 10 32Z"
                  stroke="currentColor"
                  strokeWidth="4.4"
                  strokeLinejoin="round"
                />
                <circle cx="32" cy="32" r="7.5" fill="currentColor" />
              </svg>
            </div>
            <h1 className="vh-brand-title">舒目</h1>
          </div>

          <nav className="vh-nav" aria-label="主导航">
            <button
              type="button"
              className={`vh-nav-item${activeTab === 'timer' ? ' is-active' : ''}`}
              aria-current={activeTab === 'timer' ? 'page' : undefined}
              onClick={() => setActiveTab('timer')}
            >
              <Clock size={16} />
              护眼计时
            </button>

            <button
              type="button"
              className={`vh-nav-item${activeTab === 'plans' ? ' is-active' : ''}`}
              aria-current={activeTab === 'plans' ? 'page' : undefined}
              onClick={() => setActiveTab('plans')}
            >
              <Layers size={16} />
              训练方案
            </button>

            <button
              type="button"
              className={`vh-nav-item${activeTab === 'stats' ? ' is-active' : ''}`}
              aria-current={activeTab === 'stats' ? 'page' : undefined}
              onClick={() => setActiveTab('stats')}
            >
              <BarChart3 size={16} />
              效果统计
            </button>
          </nav>

          {showMiniTimer && (
            <button
              type="button"
              className="vh-mini-timer-pill"
              onClick={() => setActiveTab('timer')}
              title="返回护眼计时"
            >
              <span className="vh-mini-timer-left">
                <span
                  className={`vh-mini-dot${
                    timerStatus === 'paused' || isIdleAway || Boolean(dndDeferReason)
                      ? ' is-paused'
                      : ''
                  }`}
                  aria-hidden="true"
                />
                <span className="vh-mini-clock tabular-nums">{miniClock}</span>
              </span>
              <span className="vh-mini-state">{miniStateLabel}</span>
            </button>
          )}

          {notificationPermission === 'default' ? (
            <button
              type="button"
              className="vh-notif-status is-actionable"
              onClick={handleRequestNotifications}
              title="点击授权开启系统通知"
            >
              <span className="vh-util-btn-left">
                <BellOff size={13} />
                开启系统通知
              </span>
            </button>
          ) : (
            <div
              className={`vh-notif-status${
                notificationPermission === 'granted'
                  ? ' is-granted'
                  : notificationPermission === 'denied'
                    ? ' is-denied'
                    : ''
              }`}
              title={
                notificationPermission === 'denied'
                  ? '请在系统或浏览器权限设置中重新允许通知'
                  : notifLabel
              }
            >
              <span className="vh-util-btn-left">
                {notificationPermission === 'granted' ? (
                  <Bell size={13} />
                ) : (
                  <BellOff size={13} />
                )}
                {notifLabel}
              </span>
              {notificationPermission === 'granted' && (
                <span className="vh-util-dot" aria-hidden="true" />
              )}
            </div>
          )}
        </div>

        <div className="vh-sidebar-utils">
          <div
            className="vh-audio-segmented"
            role="group"
            aria-label="提示音模式"
          >
            <button
              type="button"
              className="segmented-item"
              aria-pressed={settings.audioMode === 'chime'}
              onClick={() => handleAudioModeChange('chime')}
            >
              柔音
            </button>
            <button
              type="button"
              className="segmented-item"
              aria-pressed={settings.audioMode === 'voice'}
              onClick={() => handleAudioModeChange('voice')}
            >
              语音
            </button>
            <button
              type="button"
              className="segmented-item"
              aria-pressed={settings.audioMode === 'mute'}
              onClick={() => handleAudioModeChange('mute')}
            >
              静音
            </button>
          </div>

          <button
            type="button"
            className="vh-util-btn"
            onClick={handleThemeToggle}
            aria-label={
              settings.theme === 'day'
                ? '切换至夜间低照度'
                : '切换至日间护眼'
            }
          >
            <span className="vh-util-btn-left">
              {settings.theme === 'day' ? (
                <Sun size={14} />
              ) : (
                <Moon size={14} />
              )}
              {settings.theme === 'day' ? '日间护眼' : '夜间低照度'}
            </span>
          </button>

          <button
            type="button"
            className={`vh-util-btn${isDndActive ? ' is-dnd' : ''}`}
            onClick={() => setShowDesktopSettings(true)}
            title={
              dndDeferReason
                ? `勿扰延后中（${dndDeferReason}）`
                : settings.desktop.manualDnd
                  ? '手动勿扰已开启'
                  : '打开偏好设置'
            }
          >
            <span className="vh-util-btn-left">
              <SlidersHorizontal size={14} />
              偏好设置
            </span>
            {isDndActive && (
              <span className="vh-util-badge-amber">勿扰</span>
            )}
          </button>
        </div>
      </aside>

      <main className={`vh-workspace${activeTab === 'plans' ? ' is-studio' : ''}`}>
        {activeTab === 'plans' ? (
          <PlanStudio
            plans={settings.plans}
            activePlanId={activePlan.id}
            selectedPlanId={editingPlanId}
            onSelectEditPlan={setEditingPlanId}
            onSetActivePlan={handleSetActivePlan}
            onCreatePlan={handleCreatePlan}
            onDuplicatePlan={handleDuplicatePlan}
            onDeletePlan={handleDeletePlan}
            onUpdatePlan={handleUpdatePlan}
            onResetPresets={handleResetPresetPlans}
            onStartPlan={launchPlan}
            onStartSingleExercise={launchSingleExercise}
          />
        ) : (
          <div
            className={`vh-workspace-inner${
              activeTab === 'timer' ? ' is-centered' : ''
            }`}
          >
            {activeTab === 'timer' && (
              <TimerDashboard
                plans={settings.plans}
                activePlan={activePlan}
                timerStatus={timerStatus}
                remainingMs={remainingMs}
                totalDurationSec={timerTotalSec}
                isSnoozed={isSnoozed}
                todaySessions={stats.todaySessions}
                dndDeferReason={dndDeferReason}
                manualDnd={settings.desktop.manualDnd}
                isIdleAway={isIdleAway}
                idleThresholdMinutes={settings.desktop.idleThresholdMinutes}
                onSelectActivePlan={handleSetActivePlan}
                onStart={handleStartTimer}
                onPause={handlePauseTimer}
                onReset={handleResetTimer}
                onStartPlanNow={(launchOrigin) =>
                  launchPlan(activePlan, launchOrigin)
                }
                onTestReminder={handleTestReminder}
                onEditActivePlan={() => {
                  setEditingPlanId(activePlan.id);
                  setActiveTab('plans');
                }}
              />
            )}

            {activeTab === 'stats' && (
              <div className="stats-view vh-view-enter">
                <StatsPanel stats={stats} onClearHistory={handleClearHistory} />
                <MedicalNotice />
              </div>
            )}
          </div>
        )}
      </main>

      <ReminderModal
        isOpen={showReminder}
        plans={settings.plans}
        activePlan={activePlan}
        revision={reminderRevision}
        isPreview={isReminderPreview}
        onStartPlan={launchPlan}
        onSnooze={handleSnoozeReminder}
        onSkip={handleSkipReminder}
        onDismiss={handleDismissReminder}
      />

      <DesktopSettingsModal
        isOpen={showDesktopSettings}
        transitionDurationSec={settings.transitionDurationSec}
        desktopSettings={settings.desktop}
        autoStartEnabled={autoStartEnabled}
        autoStartBusy={autoStartBusy}
        platformInfo={platformInfo}
        dndDeferReason={dndDeferReason}
        onClose={() => setShowDesktopSettings(false)}
        onTransitionDurationChange={handleTransitionDurationChange}
        onUpdateDesktopSettings={handleUpdateDesktopSettings}
        onToggleAutoStart={handleToggleAutoStart}
      />

      {launchShieldMode !== 'none' && !activeRun && (
        <div
          className={`vh-launch-shield${
            launchShieldMode === 'dimmed' ? ' is-dimmed' : ''
          }`}
          aria-hidden="true"
        />
      )}

      {activeRun && (
        <ExercisePlayer
          steps={activeRun.steps}
          planId={activeRun.planId}
          planName={activeRun.planName}
          theme={settings.theme}
          audioMode={settings.audioMode}
          transitionDurationSec={settings.transitionDurationSec}
          launchOrigin={activeRun.launchOrigin}
          onStagePainted={handleStagePainted}
          onAudioModeChange={handleAudioModeChange}
          onCompleteQueue={handleQueueComplete}
          onExitEarly={handleExitPlayerEarly}
        />
      )}

      <FeedbackModal
        session={pendingFeedback}
        onRate={handleSubmitFeedback}
        onSkip={handleSkipFeedback}
      />

      {toastMessage && (
        <div
          className={`vh-toast${toastFading ? ' is-fading' : ''}`}
          role="status"
          aria-live="polite"
        >
          <TimerReset size={15} className="vh-toast-icon" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
}

export function App() {
  if (isStandaloneReminderMode()) {
    return <StandaloneReminderApp />;
  }
  return <MainApp />;
}

export default App;
