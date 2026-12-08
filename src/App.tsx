import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bell,
  BellOff,
  Clock,
  Layers,
  Moon,
  Sun,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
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
import type { NotificationPermissionState } from './platform/adapter';
import { webPlatformAdapter } from './platform/webAdapter';
import {
  clearSessions,
  computeIntervalSec,
  computeStats,
  createNewPlan,
  createPlanStep,
  getActivePlan,
  loadSessions,
  loadSettings,
  saveSettings,
  updateSessionRating,
} from './store/storage';
import type {
  AppSettings,
  AudioMode,
  ExerciseId,
  FeedbackRating,
  PlanStep,
  SessionRecord,
  ThemeMode,
  VisionPlan,
} from './types/vision';
import './components/components.css';

type NavTab = 'timer' | 'plans' | 'stats';

interface ActiveTrainingRun {
  steps: PlanStep[];
  planId?: string;
  planName?: string;
}

const SNOOZE_DURATION_SEC = 5 * 60;

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('timer');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [editingPlanId, setEditingPlanId] = useState<string>(() =>
    getActivePlan(loadSettings()).id,
  );
  const [sessions, setSessions] = useState<SessionRecord[]>(() => loadSessions());
  const [notificationPermission, setNotificationPermission] =
    useState<NotificationPermissionState>(() =>
      webPlatformAdapter.getNotificationPermission(),
    );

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
  const targetEndTimeRef = useRef<number | null>(null);
  const resumeTimerAfterEarlyExitRef = useRef<boolean>(false);
  const lastSyncedPlanKeyRef = useRef<string>(
    `${activePlan.id}:${intervalTotalSec}`,
  );

  // Active overlays
  const [showReminder, setShowReminder] = useState<boolean>(false);
  const [activeRun, setActiveRun] = useState<ActiveTrainingRun | null>(null);
  const [pendingFeedback, setPendingFeedback] = useState<SessionRecord | null>(
    null,
  );

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const activePlanRef = useRef(activePlan);
  activePlanRef.current = activePlan;

  const activeRunRef = useRef(activeRun);
  activeRunRef.current = activeRun;

  const stats = useMemo(() => computeStats(sessions), [sessions]);

  // Sync theme to document root & persist settings
  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    saveSettings(settings);
  }, [settings]);

  // Whenever active plan or its interval changes, immediately resync countdown
  useEffect(() => {
    const nextKey = `${activePlan.id}:${intervalTotalSec}`;
    if (nextKey === lastSyncedPlanKeyRef.current) {
      return;
    }
    lastSyncedPlanKeyRef.current = nextKey;
    const nextMs = intervalTotalSec * 1000;
    setIsSnoozed(false);
    setTimerTotalSec(intervalTotalSec);
    setRemainingMs(nextMs);
    if (timerStatus === 'running') {
      targetEndTimeRef.current = Date.now() + nextMs;
    } else {
      targetEndTimeRef.current = null;
      setTimerStatus('idle');
    }
  }, [activePlan.id, intervalTotalSec, timerStatus]);

  // Clean up window attention on unmount
  useEffect(() => {
    return () => {
      webPlatformAdapter.setWindowAttention(false);
    };
  }, []);

  const triggerReminder = useCallback(() => {
    if (activeRunRef.current) {
      return;
    }
    const currentSettings = settingsRef.current;
    const plan = activePlanRef.current;
    soundEngine.playReminderChime(currentSettings.audioMode);
    void webPlatformAdapter.sendNotification(
      `舒目 · ${plan.name}`,
      `已连续用眼 ${formatIntervalText(plan.intervalValue, plan.intervalUnit)}，点击开始护眼方案。`,
      {
        tag: 'vision-health-reminder',
        silent: true,
      },
    );
    webPlatformAdapter.setWindowAttention(true, '该放松眼睛啦');
    setShowReminder(true);
  }, []);

  // Wall-clock drift-free countdown loop
  useEffect(() => {
    if (timerStatus !== 'running') {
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
        triggerReminder();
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
  }, [timerStatus, triggerReminder]);

  const startFreshWorkBlock = useCallback(
    (durationSec: number, snoozed = false) => {
      const ms = Math.max(1000, durationSec * 1000);
      setTimerTotalSec(durationSec);
      setRemainingMs(ms);
      setIsSnoozed(snoozed);
      targetEndTimeRef.current = Date.now() + ms;
      setTimerStatus('running');
    },
    [],
  );

  const handleStartTimer = useCallback(() => {
    void soundEngine.unlock();
    webPlatformAdapter.setWindowAttention(false);
    const nextMs = remainingMs > 0 ? remainingMs : intervalTotalSec * 1000;
    if (remainingMs <= 0) {
      setTimerTotalSec(intervalTotalSec);
      setIsSnoozed(false);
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
    setTimerStatus('paused');
  }, []);

  const handleResetTimer = useCallback(() => {
    targetEndTimeRef.current = null;
    setTimerStatus('idle');
    setIsSnoozed(false);
    setTimerTotalSec(intervalTotalSec);
    setRemainingMs(intervalTotalSec * 1000);
    webPlatformAdapter.setWindowAttention(false);
  }, [intervalTotalSec]);

  const handleTestReminder = useCallback(() => {
    void soundEngine.unlock();
    triggerReminder();
  }, [triggerReminder]);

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
    const next = await webPlatformAdapter.requestNotificationPermission();
    setNotificationPermission(next);
  };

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
      createPlanStep('blink', 30),
    ]);
    setSettings((prev) => ({
      ...prev,
      plans: [...prev.plans, created],
    }));
    setEditingPlanId(created.id);
  }, []);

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

  // Launching full-screen training (plan or single exercise trial)
  const launchTrainingRun = useCallback(
    (run: ActiveTrainingRun) => {
      if (run.steps.length === 0) {
        return;
      }
      void soundEngine.unlock();
      // Request native browser Fullscreen directly inside user gesture
      if (
        typeof document !== 'undefined' &&
        !document.fullscreenElement &&
        document.documentElement.requestFullscreen
      ) {
        document.documentElement.requestFullscreen().catch(() => {});
      }

      webPlatformAdapter.setWindowAttention(false);
      setShowReminder(false);
      setPendingFeedback(null);

      if (timerStatus === 'running') {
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
    },
    [timerStatus],
  );

  const launchPlan = useCallback(
    (plan: VisionPlan) => {
      if (plan.steps.length === 0) {
        return;
      }
      launchTrainingRun({
        steps: plan.steps.map((step) => ({ ...step })),
        planId: plan.id,
        planName: plan.name,
      });
    },
    [launchTrainingRun],
  );

  const launchSingleExercise = useCallback(
    (exerciseId: ExerciseId) => {
      const durationSec = settingsRef.current.exerciseDurations[exerciseId];
      launchTrainingRun({
        steps: [createPlanStep(exerciseId, durationSec)],
      });
    },
    [launchTrainingRun],
  );

  const handleSnoozeReminder = useCallback(() => {
    void soundEngine.unlock();
    setShowReminder(false);
    webPlatformAdapter.setWindowAttention(false);
    startFreshWorkBlock(SNOOZE_DURATION_SEC, true);
  }, [startFreshWorkBlock]);

  const handleSkipReminder = useCallback(() => {
    void soundEngine.unlock();
    setShowReminder(false);
    webPlatformAdapter.setWindowAttention(false);
    startFreshWorkBlock(intervalTotalSec, false);
  }, [intervalTotalSec, startFreshWorkBlock]);

  const handleQueueComplete = useCallback((session: SessionRecord) => {
    resumeTimerAfterEarlyExitRef.current = false;
    setActiveRun(null);
    setSessions(loadSessions());
    setPendingFeedback(session);
  }, []);

  const handleExitPlayerEarly = useCallback(() => {
    setActiveRun(null);
    if (resumeTimerAfterEarlyExitRef.current && remainingMs > 0) {
      targetEndTimeRef.current = Date.now() + remainingMs;
      setTimerStatus('running');
    }
    resumeTimerAfterEarlyExitRef.current = false;
  }, [remainingMs]);

  const handleSubmitFeedback = useCallback(
    (sessionId: string, rating: FeedbackRating) => {
      const updated = updateSessionRating(sessionId, rating);
      setSessions(updated);
      setPendingFeedback(null);
      startFreshWorkBlock(intervalTotalSec, false);
    },
    [intervalTotalSec, startFreshWorkBlock],
  );

  const handleSkipFeedback = useCallback(() => {
    setPendingFeedback(null);
    startFreshWorkBlock(intervalTotalSec, false);
  }, [intervalTotalSec, startFreshWorkBlock]);

  const handleClearHistory = useCallback(() => {
    clearSessions();
    setSessions([]);
  }, []);

  const notifLabel =
    notificationPermission === 'granted'
      ? '通知已开'
      : notificationPermission === 'denied'
        ? '通知已禁'
        : notificationPermission === 'unsupported'
          ? '不支持通知'
          : '开启通知';

  const showMiniTimer =
    activeTab !== 'timer' &&
    (timerStatus === 'running' || timerStatus === 'paused');
  const miniClock = formatCountdown(remainingMs).text;

  return (
    <div className="vh-app-shell">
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
                    timerStatus === 'paused' ? ' is-paused' : ''
                  }`}
                  aria-hidden="true"
                />
                <span className="vh-mini-clock tabular-nums">{miniClock}</span>
              </span>
              <span className="vh-mini-state">
                {timerStatus === 'paused' ? '已暂停' : '计时中'}
              </span>
            </button>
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
            className={`vh-util-btn${
              notificationPermission === 'granted'
                ? ' is-granted'
                : notificationPermission === 'denied'
                  ? ' is-denied'
                  : ''
            }`}
            disabled={notificationPermission !== 'default'}
            onClick={handleRequestNotifications}
            title={
              notificationPermission === 'denied'
                ? '请在浏览器地址栏权限设置中重新允许通知'
                : notifLabel
            }
          >
            <span className="vh-util-btn-left">
              {notificationPermission === 'granted' ? (
                <Bell size={14} />
              ) : (
                <BellOff size={14} />
              )}
              {notifLabel}
            </span>
            {notificationPermission === 'granted' && (
              <span className="vh-util-dot" aria-hidden="true" />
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
                onSelectActivePlan={handleSetActivePlan}
                onStart={handleStartTimer}
                onPause={handlePauseTimer}
                onReset={handleResetTimer}
                onStartPlanNow={() => launchPlan(activePlan)}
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
        onStartPlan={launchPlan}
        onSnooze={handleSnoozeReminder}
        onSkip={handleSkipReminder}
      />

      {activeRun && (
        <ExercisePlayer
          steps={activeRun.steps}
          planId={activeRun.planId}
          planName={activeRun.planName}
          theme={settings.theme}
          audioMode={settings.audioMode}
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
    </div>
  );
}

export default App;
