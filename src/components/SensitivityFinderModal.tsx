import React, { useEffect, useState } from 'react';
import {
  Check,
  Compass,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { SessionReport, TrainerSettings } from '../types';
import {
  baselineSensFromMousepad,
  computePsaBracket,
  convertAcrossGames,
  nextPsaBase,
  PSA_STEP_MULTIPLIERS,
  recommendSensFromTelemetry,
} from '../utils/sensitivityFinder';

export interface PsaSessionState {
  active: boolean;
  iterationIdx: number; // 0..6
  baseSens: number;
  mousepadCm: number;
  lowReport: SessionReport | null;
  highReport: SessionReport | null;
  finalSens: number | null;
}

interface SensitivityFinderModalProps {
  settings: TrainerSettings;
  latestReport: SessionReport | null;
  psa: PsaSessionState;
  onUpdatePsa: (next: PsaSessionState) => void;
  onLaunchPsaTest: (side: 'low' | 'high', sens: number) => void;
  onApplySensitivity: (sens: number) => void;
  onClose: () => void;
  clickGuardMs?: number;
}

export const SensitivityFinderModal: React.FC<SensitivityFinderModalProps> = ({
  settings,
  latestReport,
  psa,
  onUpdatePsa,
  onLaunchPsaTest,
  onApplySensitivity,
  onClose,
  clickGuardMs = 0,
}) => {
  const [tab, setTab] = useState<'psa' | 'aimlabs'>('psa');
  const [appliedFlash, setAppliedFlash] = useState(false);
  const [inputLocked, setInputLocked] = useState(clickGuardMs > 0);

  // Brief post-round click guard so stray end-of-round shots never accidentally click a button
  useEffect(() => {
    if (clickGuardMs <= 0) {
      setInputLocked(false);
      return;
    }
    setInputLocked(true);
    const timer = window.setTimeout(() => setInputLocked(false), clickGuardMs);
    return () => window.clearTimeout(timer);
  }, [clickGuardMs, psa.lowReport, psa.highReport]);

  const bracket = computePsaBracket(
    psa.baseSens,
    psa.iterationIdx,
    settings.dpi,
    settings.sensGame
  );

  const telemetryRec = recommendSensFromTelemetry(
    latestReport,
    settings.sensitivity,
    settings.dpi,
    settings.sensGame
  );

  const handleApplyFromMousepad = () => {
    const base = baselineSensFromMousepad(
      psa.mousepadCm,
      settings.dpi,
      settings.sensGame
    );
    onUpdatePsa({
      ...psa,
      active: true,
      iterationIdx: 0,
      baseSens: base,
      lowReport: null,
      highReport: null,
      finalSens: null,
    });
  };

  const handleStartFromCurrent = () => {
    onUpdatePsa({
      ...psa,
      active: true,
      iterationIdx: 0,
      baseSens: settings.sensitivity,
      lowReport: null,
      highReport: null,
      finalSens: null,
    });
  };

  const handlePickSide = (side: 'low' | 'high') => {
    const chosen = side === 'low' ? bracket.lowSens : bracket.highSens;
    const nextBase = nextPsaBase(psa.baseSens, chosen);
    const isLast = psa.iterationIdx >= PSA_STEP_MULTIPLIERS.length - 1;

    if (isLast) {
      onUpdatePsa({
        ...psa,
        baseSens: nextBase,
        finalSens: nextBase,
        lowReport: null,
        highReport: null,
      });
    } else {
      onUpdatePsa({
        ...psa,
        iterationIdx: psa.iterationIdx + 1,
        baseSens: nextBase,
        lowReport: null,
        highReport: null,
      });
    }
  };

  const applyAndNotify = (sens: number) => {
    onApplySensitivity(sens);
    setAppliedFlash(true);
    window.setTimeout(() => setAppliedFlash(false), 1600);
  };

  const finalCrossGame = psa.finalSens
    ? convertAcrossGames(psa.finalSens, settings.dpi, settings.sensGame)
    : null;

  return (
    <div className="overlay-backdrop" style={{ zIndex: 50 }}>
      <div
        className="start-card"
        style={{
          maxWidth: 680,
          maxHeight: '90vh',
          overflowY: 'auto',
          pointerEvents: inputLocked ? 'none' : 'auto',
          opacity: inputLocked ? 0.92 : 1,
          transition: 'opacity 0.2s',
        }}
      >
        <div className="brand-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="mode-badge">
              <Compass size={13} />
              Finder de Sensibilidade (PSA + Aimlabs)
            </span>
            {inputLocked && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#ffbe66',
                  background: 'rgba(255, 148, 36, 0.16)',
                  border: '1px solid rgba(255, 148, 36, 0.4)',
                  borderRadius: 999,
                  padding: '3px 9px',
                }}
              >
                Liberando cliques...
              </span>
            )}
          </div>
          <button
            className="btn-secondary"
            style={{ padding: '6px 10px' }}
            onClick={onClose}
            aria-label="Fechar"
          >
            <X size={15} />
          </button>
        </div>

        <div className="segmented">
          <button
            className={tab === 'psa' ? 'active' : ''}
            onClick={() => setTab('psa')}
          >
            <Sliders size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            Método PSA (7 Rodadas)
          </button>
          <button
            className={tab === 'aimlabs' ? 'active' : ''}
            onClick={() => setTab('aimlabs')}
          >
            <Sparkles size={13} style={{ marginRight: 6, verticalAlign: -2 }} />
            Recomendação por Telemetria
          </button>
        </div>

        {tab === 'psa' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p className="start-subtitle">
              O <strong>Método PSA (Perfect Sensitivity Approximation)</strong> usa busca
              binária em 7 etapas: você testa uma sensibilidade <strong>Baixa</strong> e
              uma <strong>Alta</strong> direto na arena (15s cada) e escolhe qual pareceu
              mais natural e controlada até convergir no seu ponto exato.
            </p>

            {/* Baseline setup */}
            <div className="panel" style={{ padding: 14, gap: 10 }}>
              <div className="settings-grid">
                <div className="field">
                  <label>
                    Largura do Mousepad <span>{psa.mousepadCm} cm</span>
                  </label>
                  <input
                    type="number"
                    min={20}
                    max={100}
                    step={1}
                    value={psa.mousepadCm}
                    onChange={(e) =>
                      onUpdatePsa({
                        ...psa,
                        mousepadCm: Math.max(20, parseInt(e.target.value || '45', 10)),
                      })
                    }
                  />
                </div>
                <div className="field" style={{ justifyContent: 'flex-end' }}>
                  <label>
                    Base Inicial (DPI {settings.dpi} • {settings.sensGame.toUpperCase()})
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn-secondary"
                      style={{ flex: 1, padding: '7px 10px', fontSize: 12 }}
                      onClick={handleApplyFromMousepad}
                    >
                      1 Passada = 360°
                    </button>
                    <button
                      className="btn-secondary"
                      style={{ flex: 1, padding: '7px 10px', fontSize: 12 }}
                      onClick={handleStartFromCurrent}
                    >
                      Usar Sens Atual
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {psa.finalSens && finalCrossGame ? (
              <div className="panel" style={{ borderColor: 'rgba(34,255,136,0.45)' }}>
                <div className="panel-title" style={{ color: '#22ff88' }}>
                  <span>Sensibilidade Ideal Encontrada (PSA Concluído)</span>
                </div>
                <div className="dir-grid">
                  <div className="dir-card">
                    <div className="dir-name">cm / 360°</div>
                    <div className="dir-val" style={{ color: '#22ff88' }}>
                      {finalCrossGame.cm360} cm
                    </div>
                  </div>
                  <div className="dir-card">
                    <div className="dir-name">CS2 / Apex</div>
                    <div className="dir-val">{finalCrossGame.cs2}</div>
                  </div>
                  <div className="dir-card">
                    <div className="dir-name">Valorant</div>
                    <div className="dir-val">{finalCrossGame.valorant}</div>
                  </div>
                  <div className="dir-card">
                    <div className="dir-name">OW2</div>
                    <div className="dir-val">{finalCrossGame.overwatch}</div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button
                    className="btn-primary"
                    onClick={() => applyAndNotify(psa.finalSens!)}
                  >
                    {appliedFlash ? <Check size={16} /> : <Check size={16} />}
                    {appliedFlash
                      ? 'Sensibilidade Aplicada!'
                      : `Aplicar ${psa.finalSens} (${finalCrossGame.cm360} cm/360°)`}
                  </button>
                  <button className="btn-secondary" onClick={handleStartFromCurrent}>
                    <RotateCcw size={14} />
                    Refazer
                  </button>
                </div>
              </div>
            ) : (
              <div className="panel" style={{ gap: 12 }}>
                <div className="panel-title">
                  <span>
                    Iteração {bracket.iteration} de {bracket.totalIterations} (±
                    {bracket.stepPercent}%)
                  </span>
                  <span style={{ fontSize: 12, color: '#8c9cb8', fontWeight: 500 }}>
                    Base atual: {bracket.baseSens}
                  </span>
                </div>

                <div className="bar-track" style={{ height: 7 }}>
                  <div
                    className="bar-fill"
                    style={{
                      width: `${(bracket.iteration / bracket.totalIterations) * 100}%`,
                    }}
                  />
                </div>

                <div className="settings-grid">
                  {/* Low Option */}
                  <div className="metric-row" style={{ gap: 8, padding: 14 }}>
                    <span className="label">OPÇÃO A — MAIS BAIXA (-{bracket.stepPercent}%)</span>
                    <span className="val" style={{ fontSize: 22, color: '#7ea8ff' }}>
                      {bracket.lowSens}
                    </span>
                    <span className="label">{bracket.lowCm360} cm/360°</span>
                    {psa.lowReport && (
                      <div className="label" style={{ color: '#dbe8ff', lineHeight: 1.5 }}>
                        Acc: <strong>{psa.lowReport.accuracy}%</strong> • Over:{' '}
                        <strong>{psa.lowReport.overshootRate}%</strong> • Under:{' '}
                        <strong>{psa.lowReport.undershootRate}%</strong>
                      </div>
                    )}
                    <button
                      className="btn-secondary"
                      onClick={() => onLaunchPsaTest('low', bracket.lowSens)}
                    >
                      <Play size={13} />
                      Testar Baixa (15s)
                    </button>
                    <button
                      className="btn-primary"
                      style={{ padding: '9px 12px', fontSize: 13 }}
                      onClick={() => handlePickSide('low')}
                    >
                      Baixa foi melhor
                    </button>
                  </div>

                  {/* High Option */}
                  <div className="metric-row" style={{ gap: 8, padding: 14 }}>
                    <span className="label">OPÇÃO B — MAIS ALTA (+{bracket.stepPercent}%)</span>
                    <span className="val" style={{ fontSize: 22, color: '#ffb066' }}>
                      {bracket.highSens}
                    </span>
                    <span className="label">{bracket.highCm360} cm/360°</span>
                    {psa.highReport && (
                      <div className="label" style={{ color: '#dbe8ff', lineHeight: 1.5 }}>
                        Acc: <strong>{psa.highReport.accuracy}%</strong> • Over:{' '}
                        <strong>{psa.highReport.overshootRate}%</strong> • Under:{' '}
                        <strong>{psa.highReport.undershootRate}%</strong>
                      </div>
                    )}
                    <button
                      className="btn-secondary"
                      onClick={() => onLaunchPsaTest('high', bracket.highSens)}
                    >
                      <Play size={13} />
                      Testar Alta (15s)
                    </button>
                    <button
                      className="btn-primary"
                      style={{ padding: '9px 12px', fontSize: 13 }}
                      onClick={() => handlePickSide('high')}
                    >
                      Alta foi melhor
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'aimlabs' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <p className="start-subtitle">
              Baseado no algoritmo do <strong>Aimlabs Sensitivity Finder</strong>: cruza
              sua taxa real de <strong>overshoot</strong> (passar do alvo) vs{' '}
              <strong>undershoot</strong> (parar antes) e eficiência de trajeto na última
              rodada, mantendo a recomendação dentro da faixa ergonômica segura (18–65
              cm/360°).
            </p>

            <div className="insight-item">{telemetryRec.reason}</div>

            <div className="metrics-list">
              <div className="metric-row">
                <span className="label">Sensibilidade Atual</span>
                <span className="val">
                  {telemetryRec.currentSens} ({telemetryRec.currentCm360} cm/360°)
                </span>
              </div>
              <div className="metric-row">
                <span className="label">Recomendação Automática</span>
                <span className="val" style={{ color: '#22ff88' }}>
                  {telemetryRec.recommendedSens} ({telemetryRec.recommendedCm360} cm/360°)
                  {telemetryRec.deltaPercent !== 0 &&
                    ` (${telemetryRec.deltaPercent > 0 ? '+' : ''}${telemetryRec.deltaPercent}%)`}
                </span>
              </div>
            </div>

            <div>
              <div className="kpi-label" style={{ marginBottom: 8 }}>
                Equivalente em Jogos Famosos ({settings.dpi} DPI)
              </div>
              <div className="dir-grid">
                <div className="dir-card">
                  <div className="dir-name">cm / 360°</div>
                  <div className="dir-val">{telemetryRec.crossGame.cm360} cm</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">CS2 / Apex</div>
                  <div className="dir-val">{telemetryRec.crossGame.cs2}</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">Valorant</div>
                  <div className="dir-val">{telemetryRec.crossGame.valorant}</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">OW2</div>
                  <div className="dir-val">{telemetryRec.crossGame.overwatch}</div>
                </div>
              </div>
            </div>

            {telemetryRec.status !== 'insufficient-data' && (
              <button
                className="btn-primary"
                onClick={() => applyAndNotify(telemetryRec.recommendedSens)}
              >
                <Check size={16} />
                {appliedFlash
                  ? 'Sensibilidade Recomendada Aplicada!'
                  : `Aplicar ${telemetryRec.recommendedSens} (${telemetryRec.recommendedCm360} cm/360°)`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
