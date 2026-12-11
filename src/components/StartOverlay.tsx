import React, { useEffect, useState } from 'react';
import {
  Crosshair,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Eye,
  EyeOff,
  BarChart3,
  Zap,
  Compass,
  ClipboardList,
  Database,
} from 'lucide-react';
import {
  BATTERY_MODE_ORDER,
  GameModeId,
  getCmPer360,
  LiveHudState,
  MODE_DEFINITIONS,
  SensGamePreset,
  TrainerSettings,
} from '../types';

interface StartOverlayProps {
  phase: LiveHudState['phase'];
  settings: TrainerSettings;
  onChangeSettings: (next: TrainerSettings) => void;
  onStart: () => void;
  onStartStudyBattery: () => void;
  onResume: () => void;
  onRestart: () => void;
  historyCount: number;
  savedDatasetsCount: number;
  onOpenLastReport: () => void;
  onOpenLastDataset: () => void;
  onOpenSensFinder: () => void;
}

const CROSSHAIR_COLORS = ['#22ff88', '#00e5ff', '#ff7a18', '#ffffff', '#ff3b6b'];
const GAME_PRESETS: Array<{ id: SensGamePreset; label: string; min: number; max: number; step: number }> = [
  { id: 'cs2', label: 'CS2 / Apex', min: 0.2, max: 4.5, step: 0.05 },
  { id: 'valorant', label: 'Valorant', min: 0.08, max: 1.5, step: 0.01 },
  { id: 'overwatch', label: 'OW2', min: 1.0, max: 15.0, step: 0.1 },
];

export const StartOverlay: React.FC<StartOverlayProps> = ({
  phase,
  settings,
  onChangeSettings,
  onStart,
  onStartStudyBattery,
  onResume,
  onRestart,
  historyCount,
  savedDatasetsCount,
  onOpenLastReport,
  onOpenLastDataset,
  onOpenSensFinder,
}) => {
  const [pauseGuard, setPauseGuard] = useState(phase === 'paused');
  const [showPausedSettings, setShowPausedSettings] = useState(false);

  useEffect(() => {
    if (phase === 'paused') {
      setShowPausedSettings(false);
      setPauseGuard(true);
      const t = window.setTimeout(() => setPauseGuard(false), 650);
      return () => window.clearTimeout(t);
    }
    setPauseGuard(false);
  }, [phase]);

  const cmPer360 = getCmPer360(settings).toFixed(1);
  const activeGame =
    GAME_PRESETS.find((g) => g.id === settings.sensGame) || GAME_PRESETS[0];

  const update = <K extends keyof TrainerSettings>(key: K, val: TrainerSettings[K]) => {
    onChangeSettings({ ...settings, [key]: val });
  };

  const handleSelectGame = (gameId: SensGamePreset) => {
    const currentCm = getCmPer360(settings);
    const yawMap: Record<SensGamePreset, number> = {
      cs2: 0.022,
      valorant: 0.07,
      overwatch: 0.0066,
    };
    const countsPer360 = (currentCm / 2.54) * Math.max(settings.dpi, 100);
    const newSens = 360 / (countsPer360 * yawMap[gameId]);
    const preset = GAME_PRESETS.find((g) => g.id === gameId)!;
    const clamped = Math.max(
      preset.min,
      Math.min(preset.max, Number(newSens.toFixed(2)))
    );
    onChangeSettings({ ...settings, sensGame: gameId, sensitivity: clamped });
  };

  if (phase === 'paused' && !showPausedSettings) {
    return (
      <div className="overlay-backdrop">
        <div
          className="start-card"
          style={{
            maxWidth: 440,
            pointerEvents: pauseGuard ? 'none' : 'auto',
            opacity: pauseGuard ? 0.92 : 1,
          }}
        >
          <div className="brand-header">
            <span className="mode-badge">
              <Crosshair size={13} />
              Treino Pausado
            </span>
            {pauseGuard && <span className="guard-pill">Aguarde...</span>}
          </div>
          <p className="start-subtitle">
            Sua sensibilidade está travada em{' '}
            <strong>
              {settings.sensitivity.toFixed(2)} ({settings.sensGame.toUpperCase()} •{' '}
              {cmPer360} cm/360°)
            </strong>
            . Clique em Continuar para travar o mouse novamente na arena.
          </p>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn-primary" onClick={onResume}>
              <Play size={16} />
              Continuar
            </button>
            <button className="btn-secondary" onClick={onRestart}>
              <RotateCcw size={16} />
              Reiniciar (R)
            </button>
          </div>
          <button
            className="btn-secondary"
            style={{ width: '100%', fontSize: 12 }}
            onClick={() => setShowPausedSettings(true)}
          >
            Ajustar Sensibilidade / Configurações
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="overlay-backdrop">
      <div className="start-card" style={{ maxWidth: 660, maxHeight: '94vh', overflowY: 'auto' }}>
        <div>
          <div className="brand-header" style={{ flexWrap: 'wrap', gap: 8 }}>
            <span className="mode-badge">
              <Crosshair size={13} />
              AimMetrics 3D
            </span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn-secondary" onClick={onOpenSensFinder}>
                <Compass size={14} />
                Calcular Sens (PSA)
              </button>
              {savedDatasetsCount > 0 && (
                <button className="btn-secondary" onClick={onOpenLastDataset}>
                  <Database size={14} />
                  Datasets ({savedDatasetsCount})
                </button>
              )}
              {historyCount > 0 && (
                <button className="btn-secondary" onClick={onOpenLastReport}>
                  <BarChart3 size={14} />
                  Relatório ({historyCount})
                </button>
              )}
            </div>
          </div>
          <h1 className="start-title">
            {phase === 'paused' ? 'Treino Pausado' : 'AimMetrics 3D — Pesquisa de Mira & Mouse'}
          </h1>
          <p className="start-subtitle">
            {phase === 'paused'
              ? 'Pressione Continuar para voltar à mira travada ou use [1–4] durante o treino para trocar de arma.'
              : 'Execute a Sequência Completa de Coleta (Questionário + 8 Modos) ou pratique qualquer modo individualmente.'}
          </p>
        </div>

        {/* Highlight CTA for the 8-mode Research Study Battery */}
        {phase !== 'paused' && (
          <button className="btn-study" onClick={onStartStudyBattery}>
            <ClipboardList size={18} />
            <div style={{ textAlign: 'left' }}>
              <div style={{ fontWeight: 800, fontSize: 14 }}>
                Iniciar Sequência Completa de Coleta (Questionário + 8 Modos)
              </div>
              <div style={{ fontSize: 11.5, opacity: 0.85, fontWeight: 500 }}>
                Padrão • Grandes • Pequenos • 6 Alvos • 1 Alvo • Espalhados • Centro-Borda • Movimento
              </div>
            </div>
          </button>
        )}

        <div className="settings-grid">
          <div className="field">
            <label>Modo (Treino Livre)</label>
            <select
              className="text-input"
              value={settings.mode}
              onChange={(e) => update('mode', e.target.value as GameModeId)}
            >
              {BATTERY_MODE_ORDER.map((mId) => (
                <option key={mId} value={mId}>
                  {MODE_DEFINITIONS[mId].name}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>
              Duração <span>{settings.duration}s</span>
            </label>
            <div className="segmented">
              {[15, 20, 30, 60].map((d) => (
                <button
                  key={d}
                  className={settings.duration === d ? 'active' : ''}
                  onClick={() => update('duration', d)}
                >
                  {d}s
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>
              Perfil de Jogo <span>{cmPer360} cm/360°</span>
            </label>
            <div className="segmented">
              {GAME_PRESETS.map((g) => (
                <button
                  key={g.id}
                  className={settings.sensGame === g.id ? 'active' : ''}
                  onClick={() => handleSelectGame(g.id)}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>
              Sensibilidade ({activeGame.label}) <span>{settings.sensitivity.toFixed(3)}</span>
            </label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                type="range"
                min={activeGame.min}
                max={activeGame.max}
                step={activeGame.step}
                value={settings.sensitivity}
                onChange={(e) => update('sensitivity', parseFloat(e.target.value))}
                style={{ flex: 1 }}
              />
              <input
                type="number"
                min={0.01}
                max={20}
                step={0.01}
                value={settings.sensitivity}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  if (!Number.isNaN(v) && v > 0) update('sensitivity', v);
                }}
                style={{ width: 76 }}
                aria-label="Sensibilidade exata"
              />
            </div>
          </div>

          <div className="field">
            <label>
              DPI do Mouse <span>{settings.dpi} DPI</span>
            </label>
            <input
              type="number"
              min={100}
              max={16000}
              step={50}
              value={settings.dpi}
              onChange={(e) =>
                update('dpi', Math.max(100, parseInt(e.target.value || '800', 10)))
              }
            />
          </div>

          <div className="field">
            <label>
              FOV Vertical <span>{settings.fov}°</span>
            </label>
            <input
              type="range"
              min={55}
              max={95}
              step={1}
              value={settings.fov}
              onChange={(e) => update('fov', parseInt(e.target.value, 10))}
            />
          </div>
        </div>

        <div className="field">
          <label>Cor da Mira</label>
          <div className="color-swatches">
            {CROSSHAIR_COLORS.map((color) => (
              <button
                key={color}
                className={`swatch ${settings.crosshairColor === color ? 'active' : ''}`}
                style={{ background: color }}
                onClick={() => update('crosshairColor', color)}
                aria-label={`Cor ${color}`}
              />
            ))}
          </div>
        </div>

        <div className="toggles-row">
          <button
            className={`toggle-chip ${settings.showWeapon ? 'on' : ''}`}
            onClick={() => update('showWeapon', !settings.showWeapon)}
          >
            {settings.showWeapon ? <Eye size={14} /> : <EyeOff size={14} />}
            Arma 3D
          </button>
          <button
            className={`toggle-chip ${settings.dynamicCrosshair ? 'on' : ''}`}
            onClick={() => update('dynamicCrosshair', !settings.dynamicCrosshair)}
          >
            <Zap size={14} />
            Mira Dinâmica
          </button>
          <button
            className={`toggle-chip ${settings.soundEnabled ? 'on' : ''}`}
            onClick={() => update('soundEnabled', !settings.soundEnabled)}
          >
            {settings.soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            Áudio FPS
          </button>
          <button
            className={`toggle-chip ${settings.crosshairDot ? 'on' : ''}`}
            onClick={() => update('crosshairDot', !settings.crosshairDot)}
          >
            <Crosshair size={14} />
            Ponto Central
          </button>
        </div>

        {phase === 'paused' ? (
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn-primary" onClick={onResume}>
              <Play size={16} />
              Continuar
            </button>
            <button className="btn-secondary" onClick={onRestart}>
              <RotateCcw size={16} />
              Reiniciar (R)
            </button>
          </div>
        ) : (
          <button className="btn-primary" onClick={onStart}>
            <Play size={16} />
            Treino Livre — {MODE_DEFINITIONS[settings.mode].shortName}
          </button>
        )}
      </div>
    </div>
  );
};
