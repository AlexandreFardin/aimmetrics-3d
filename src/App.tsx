import React, { useEffect, useRef, useState } from 'react';
import { AimEngine } from './engine/AimEngine';
import { HUD } from './components/HUD';
import { StartOverlay } from './components/StartOverlay';
import { AnalyticsDashboard } from './components/AnalyticsDashboard';
import {
  PsaSessionState,
  SensitivityFinderModal,
} from './components/SensitivityFinderModal';
import { QuestionnaireModal } from './components/QuestionnaireModal';
import { StudyBatteryModal } from './components/StudyBatteryModal';
import {
  BATTERY_MODE_ORDER,
  DEFAULT_SETTINGS,
  LiveHudState,
  ParticipantProfile,
  SessionReport,
  StudyBatteryDataset,
  TrainerSettings,
  WeaponId,
} from './types';
import {
  buildStudyBatteryDataset,
  loadSavedDatasets,
  saveStudyDataset,
} from './utils/datasetExporter';
import {
  CloudUploadStatus,
  uploadStudyDatasetToCloud,
} from './utils/cloudSync';

const SETTINGS_STORAGE_KEY = 'aimlab3d_settings_v3';
const HISTORY_STORAGE_KEY = 'aimlab3d_history_v1';

function loadSettings(): TrainerSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw), weapon: 'taurus' };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadHistory(): SessionReport[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as SessionReport[];
  } catch {
    return [];
  }
}

interface ActiveStudyBattery {
  participant: ParticipantProfile;
  startedAt: string;
  durationPerMode: number;
  currentIndex: number;
  reports: SessionReport[];
  restoreSettings: TrainerSettings;
}

export const App: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AimEngine | null>(null);

  const [settings, setSettings] = useState<TrainerSettings>(loadSettings);
  const settingsRef = useRef<TrainerSettings>(settings);
  settingsRef.current = settings;

  const [history, setHistory] = useState<SessionReport[]>(loadHistory);
  const [savedDatasets, setSavedDatasets] = useState<StudyBatteryDataset[]>(
    loadSavedDatasets
  );
  const [activeReport, setActiveReport] = useState<SessionReport | null>(null);
  const [showDashboard, setShowDashboard] = useState(false);
  const [showSensFinder, setShowSensFinder] = useState(false);
  const [sensFinderGuardMs, setSensFinderGuardMs] = useState(0);

  // Research Study Battery state
  const [showQuestionnaire, setShowQuestionnaire] = useState(false);
  const [battery, setBattery] = useState<ActiveStudyBattery | null>(null);
  const batteryRef = useRef<ActiveStudyBattery | null>(null);
  batteryRef.current = battery;
  const [batteryStage, setBatteryStage] = useState<
    'none' | 'between-modes' | 'completed'
  >('none');
  const [activeDataset, setActiveDataset] = useState<StudyBatteryDataset | null>(null);
  const [cloudStatus, setCloudStatus] = useState<CloudUploadStatus>('idle');
  const [cloudMessage, setCloudMessage] = useState('');

  const [psa, setPsa] = useState<PsaSessionState>({
    active: false,
    iterationIdx: 0,
    baseSens: settings.sensitivity,
    mousepadCm: 45,
    lowReport: null,
    highReport: null,
    finalSens: null,
  });

  const pendingPsaTestRef = useRef<{
    side: 'low' | 'high';
    restoreSettings: TrainerSettings;
  } | null>(null);

  const [hud, setHud] = useState<LiveHudState>({
    phase: 'idle',
    mode: settings.mode,
    weapon: settings.weapon,
    timeRemaining: settings.duration,
    score: 0,
    hits: 0,
    misses: 0,
    accuracy: 0,
    killsPerSec: 0,
    switchSpeedDegPerSec: 0,
    streak: 0,
    lastHitFeedback: 'none',
    lastHitTimestamp: 0,
    lastShotTimestamp: 0,
  });

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const engine = new AimEngine(container, settingsRef.current, {
      onHudUpdate: (nextHud) => setHud(nextHud),
      onWeaponChange: (weapon: WeaponId) => {
        setSettings((prev) => {
          const next = { ...prev, weapon };
          try {
            localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
          } catch {
            // Ignore storage errors
          }
          return next;
        });
      },
      onSessionComplete: (report) => {
        // 1. Check if returning from a live PSA A/B test
        const psaTest = pendingPsaTestRef.current;
        if (psaTest) {
          pendingPsaTestRef.current = null;
          engineRef.current?.updateSettings(psaTest.restoreSettings);
          setPsa((prev) => ({
            ...prev,
            lowReport: psaTest.side === 'low' ? report : prev.lowReport,
            highReport: psaTest.side === 'high' ? report : prev.highReport,
          }));
          setSensFinderGuardMs(1000);
          setShowSensFinder(true);
          return;
        }

        // 2. Check if part of an active 8-mode Study Battery
        const curBattery = batteryRef.current;
        if (curBattery) {
          const updatedReports = [...curBattery.reports, report];
          const nextIdx = curBattery.currentIndex + 1;

          if (nextIdx >= BATTERY_MODE_ORDER.length) {
            // Battery finished! Build & persist consolidated StudyBatteryDataset
            const dataset = buildStudyBatteryDataset(
              curBattery.participant,
              curBattery.startedAt,
              updatedReports
            );
            const allNext = saveStudyDataset(dataset);
            setSavedDatasets(allNext);
            setActiveDataset(dataset);
            setBattery({ ...curBattery, reports: updatedReports, currentIndex: nextIdx });
            setBatteryStage('completed');
            engineRef.current?.updateSettings({
              ...settingsRef.current,
              mode: curBattery.restoreSettings.mode,
              duration: curBattery.restoreSettings.duration,
            });

            // Automatic cloud upload to Google Sheets + Drive!
            setCloudStatus('uploading');
            setCloudMessage('');
            uploadStudyDatasetToCloud(dataset).then((res) => {
              setCloudStatus(res.status);
              setCloudMessage(res.message);
            });
          } else {
            setBattery({ ...curBattery, reports: updatedReports, currentIndex: nextIdx });
            setBatteryStage('between-modes');
          }
          return;
        }

        // 3. Normal Free-Play session completion
        setActiveReport(report);
        setShowDashboard(true);
        setHistory((prev) => {
          const next = [report, ...prev].slice(0, 15);
          try {
            localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
          } catch {
            const compact = next.map((r, i) =>
              i === 0 ? r : { ...r, pathSamples: r.pathSamples.slice(0, 400) }
            );
            try {
              localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(compact));
            } catch {
              // Ignore storage errors
            }
          }
          return next;
        });
      },
      onPointerLockChange: () => {},
    });

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleChangeSettings = (next: TrainerSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }

    // If a Study Battery is currently running, keep the active battery mode & 30s duration intact!
    const curBattery = batteryRef.current;
    if (curBattery && curBattery.currentIndex < BATTERY_MODE_ORDER.length) {
      const activeMode = BATTERY_MODE_ORDER[curBattery.currentIndex];
      engineRef.current?.updateSettings({
        ...next,
        mode: activeMode,
        duration: curBattery.durationPerMode,
      });
    } else {
      engineRef.current?.updateSettings(next);
      if (hud.phase === 'idle') {
        setHud((h) => ({
          ...h,
          timeRemaining: next.duration,
          weapon: next.weapon,
          mode: next.mode,
        }));
      }
    }
  };

  const handleStart = () => {
    pendingPsaTestRef.current = null;
    setBattery(null);
    setBatteryStage('none');
    setShowDashboard(false);
    setShowSensFinder(false);
    engineRef.current?.updateSettings(settings);
    engineRef.current?.startRound();
  };

  const handleStartStudyBattery = (
    profile: ParticipantProfile,
    durationPerMode: number
  ) => {
    const newBattery: ActiveStudyBattery = {
      participant: profile,
      startedAt: new Date().toISOString(),
      durationPerMode,
      currentIndex: 0,
      reports: [],
      restoreSettings: { ...settings },
    };
    setBattery(newBattery);
    batteryRef.current = newBattery;
    setShowQuestionnaire(false);
    setShowDashboard(false);
    setShowSensFinder(false);
    setBatteryStage('between-modes');
  };

  const handleLaunchNextBatteryMode = () => {
    const cur = batteryRef.current;
    if (!cur) return;
    const modeId = BATTERY_MODE_ORDER[cur.currentIndex];
    if (!modeId) return;

    // Always use live settingsRef.current so sensitivity/weapon/FOV never reset between modes!
    const modeSettings: TrainerSettings = {
      ...settingsRef.current,
      mode: modeId,
      duration: cur.durationPerMode,
    };
    setBatteryStage('none');
    engineRef.current?.updateSettings(modeSettings);
    engineRef.current?.startRound();
  };

  const handleResume = () => {
    engineRef.current?.resumeRound();
  };

  const handleRestart = () => {
    setShowDashboard(false);
    engineRef.current?.quickRestart();
  };

  const handleOpenLastReport = () => {
    if (history.length > 0) {
      setActiveReport(history[0]);
      setShowDashboard(true);
    }
  };

  const handleOpenLastDataset = () => {
    if (savedDatasets.length > 0) {
      setActiveDataset(savedDatasets[0]);
      setBatteryStage('completed');
    }
  };

  const handleLaunchPsaTest = (side: 'low' | 'high', sens: number) => {
    const restoreSettings = { ...settings };
    const testSettings: TrainerSettings = {
      ...settings,
      sensitivity: sens,
      duration: 15,
    };
    pendingPsaTestRef.current = { side, restoreSettings };
    setShowSensFinder(false);
    setShowDashboard(false);
    engineRef.current?.updateSettings(testSettings);
    engineRef.current?.startRound();
  };

  const handleApplySensitivity = (sens: number) => {
    handleChangeSettings({ ...settings, sensitivity: sens });
  };

  const anyModalOpen =
    showDashboard || showSensFinder || showQuestionnaire || batteryStage !== 'none';

  return (
    <div className="app-root">
      <div ref={containerRef} className="canvas-container" />

      <HUD
        hud={hud}
        settings={settings}
        batteryProgress={
          battery && batteryStage === 'none'
            ? {
                current: battery.currentIndex + 1,
                total: BATTERY_MODE_ORDER.length,
              }
            : null
        }
      />

      {(hud.phase === 'idle' || hud.phase === 'paused') && !anyModalOpen && (
        <StartOverlay
          phase={hud.phase}
          settings={settings}
          onChangeSettings={handleChangeSettings}
          onStart={handleStart}
          onStartStudyBattery={() => setShowQuestionnaire(true)}
          onResume={handleResume}
          onRestart={handleRestart}
          historyCount={history.length}
          savedDatasetsCount={savedDatasets.length}
          onOpenLastReport={handleOpenLastReport}
          onOpenLastDataset={handleOpenLastDataset}
          onOpenSensFinder={() => {
            setSensFinderGuardMs(0);
            setShowSensFinder(true);
          }}
        />
      )}

      {showQuestionnaire && (
        <QuestionnaireModal
          defaultDurationPerMode={30}
          onStartBattery={handleStartStudyBattery}
          onClose={() => setShowQuestionnaire(false)}
        />
      )}

      {batteryStage !== 'none' && (battery || activeDataset) && (
        <StudyBatteryModal
          stage={batteryStage}
          participant={
            battery?.participant || activeDataset!.participant
          }
          completedReports={battery?.reports || activeDataset?.reports || []}
          nextModeId={
            battery && battery.currentIndex < BATTERY_MODE_ORDER.length
              ? BATTERY_MODE_ORDER[battery.currentIndex]
              : undefined
          }
          completedDataset={activeDataset}
          allSavedDatasets={savedDatasets}
          currentSettings={settings}
          cloudStatus={cloudStatus}
          cloudMessage={cloudMessage}
          onRetryCloudUpload={() => {
            if (!activeDataset) return;
            setCloudStatus('uploading');
            uploadStudyDatasetToCloud(activeDataset).then((res) => {
              setCloudStatus(res.status);
              setCloudMessage(res.message);
            });
          }}
          onStartNextMode={handleLaunchNextBatteryMode}
          onInspectReport={(r) => {
            setActiveReport(r);
            setShowDashboard(true);
          }}
          onFinishAndClose={() => {
            if (battery) {
              engineRef.current?.updateSettings({
                ...settingsRef.current,
                mode: battery.restoreSettings.mode,
                duration: battery.restoreSettings.duration,
              });
            }
            setBattery(null);
            setBatteryStage('none');
            setHud((h) => ({ ...h, phase: 'idle', timeRemaining: settingsRef.current.duration }));
          }}
        />
      )}

      {showDashboard && activeReport && !showSensFinder && (
        <AnalyticsDashboard
          report={activeReport}
          history={history}
          onSelectReport={(r) => setActiveReport(r)}
          onPlayAgain={handleStart}
          onOpenSettings={() => {
            setShowDashboard(false);
            if (batteryStage === 'none') {
              setHud((h) => ({ ...h, phase: 'idle', timeRemaining: settings.duration }));
            }
          }}
          onOpenSensFinder={() => {
            setSensFinderGuardMs(0);
            setShowSensFinder(true);
          }}
        />
      )}

      {showSensFinder && (
        <SensitivityFinderModal
          settings={settings}
          latestReport={activeReport || history[0] || null}
          psa={psa}
          onUpdatePsa={setPsa}
          onLaunchPsaTest={handleLaunchPsaTest}
          onApplySensitivity={handleApplySensitivity}
          clickGuardMs={sensFinderGuardMs}
          onClose={() => {
            setSensFinderGuardMs(0);
            setShowSensFinder(false);
            if (hud.phase === 'finished' && !activeReport) {
              setHud((h) => ({ ...h, phase: 'idle', timeRemaining: settings.duration }));
            }
          }}
        />
      )}
    </div>
  );
};

export default App;
