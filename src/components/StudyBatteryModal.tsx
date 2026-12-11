import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  FileSpreadsheet,
  Loader2,
  Play,
  RefreshCw,
  Target,
  X,
} from 'lucide-react';
import {
  BATTERY_MODE_ORDER,
  GameModeId,
  getCmPer360,
  MODE_DEFINITIONS,
  ParticipantProfile,
  SessionReport,
  StudyBatteryDataset,
  TrainerSettings,
} from '../types';
import {
  exportAllDatasetsJson,
  exportAllShotsCsv,
  exportDatasetJson,
  exportModesSummaryCsv,
} from '../utils/datasetExporter';
import { CloudUploadStatus } from '../utils/cloudSync';

interface StudyBatteryModalProps {
  stage: 'between-modes' | 'completed';
  participant: ParticipantProfile;
  completedReports: SessionReport[];
  nextModeId?: GameModeId;
  completedDataset?: StudyBatteryDataset | null;
  allSavedDatasets: StudyBatteryDataset[];
  currentSettings: TrainerSettings;
  cloudStatus?: CloudUploadStatus;
  cloudMessage?: string;
  onRetryCloudUpload?: () => void;
  onStartNextMode: () => void;
  onInspectReport: (report: SessionReport) => void;
  onFinishAndClose: () => void;
}

export const StudyBatteryModal: React.FC<StudyBatteryModalProps> = ({
  stage,
  participant,
  completedReports,
  nextModeId,
  completedDataset,
  allSavedDatasets,
  currentSettings,
  cloudStatus = 'idle',
  cloudMessage = '',
  onRetryCloudUpload,
  onStartNextMode,
  onInspectReport,
  onFinishAndClose,
}) => {
  const [clickGuard, setClickGuard] = useState(true);

  useEffect(() => {
    setClickGuard(true);
    const timer = window.setTimeout(() => setClickGuard(false), 1100);
    return () => window.clearTimeout(timer);
  }, [completedReports.length, stage]);

  const lastReport = completedReports[completedReports.length - 1] || null;
  const nextDef = nextModeId ? MODE_DEFINITIONS[nextModeId] : null;
  const totalModes = BATTERY_MODE_ORDER.length;

  if (stage === 'between-modes' && nextDef) {
    return (
      <div className="overlay-backdrop" style={{ zIndex: 55 }}>
        <div
          className="start-card"
          style={{
            maxWidth: 620,
            pointerEvents: clickGuard ? 'none' : 'auto',
            opacity: clickGuard ? 0.92 : 1,
          }}
        >
          <div className="brand-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="mode-badge">
                <Target size={13} />
                Sequência de Coleta — Modo {completedReports.length + 1} de {totalModes}
              </span>
              {clickGuard && (
                <span className="guard-pill">Liberando cliques...</span>
              )}
            </div>
            <button
              className="btn-secondary"
              style={{ padding: '6px 10px' }}
              onClick={onFinishAndClose}
              title="Cancelar sequência"
            >
              <X size={15} />
            </button>
          </div>

          <div className="bar-track" style={{ height: 8 }}>
            <div
              className="bar-fill"
              style={{ width: `${(completedReports.length / totalModes) * 100}%` }}
            />
          </div>

          {lastReport && (
            <div className="panel" style={{ padding: 14, gap: 10 }}>
              <div className="panel-title" style={{ color: '#22ff88' }}>
                <span>
                  Concluído: {MODE_DEFINITIONS[lastReport.mode].name}
                </span>
                <span>{lastReport.hits} acertos</span>
              </div>
              <div className="dir-grid">
                <div className="dir-card">
                  <div className="dir-name">Precisão</div>
                  <div className="dir-val" style={{ color: '#22ff88' }}>
                    {lastReport.accuracy}%
                  </div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">Fitts</div>
                  <div className="dir-val">{lastReport.fittsThroughputBitsPerSec} b/s</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">Reação</div>
                  <div className="dir-val">{lastReport.avgReactionLatencyMs}ms</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">Trajeto</div>
                  <div className="dir-val">{lastReport.avgPathEfficiency}%</div>
                </div>
              </div>
            </div>
          )}

          <div className="panel" style={{ padding: 16, gap: 8, borderColor: 'rgba(255,148,36,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="kpi-label" style={{ color: '#ffb066' }}>
                Próximo Modo (30s)
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#8c9cb8' }}>
                Sens: {currentSettings.sensitivity.toFixed(2)} ({getCmPer360(currentSettings).toFixed(1)} cm/360°)
              </span>
            </div>
            <h2 style={{ fontSize: 22, fontWeight: 800 }}>{nextDef.name}</h2>
            <p className="start-subtitle">{nextDef.description}</p>
            <div className="insight-item" style={{ marginTop: 4 }}>
              <strong>O que mede:</strong> {nextDef.whatItMeasures}
            </div>
          </div>

          <button className="btn-primary" onClick={onStartNextMode}>
            <Play size={16} />
            Iniciar {nextDef.shortName} ({completedReports.length + 1}/{totalModes})
          </button>
        </div>
      </div>
    );
  }

  // Final Consolidated Study Summary & Dataset Export Screen
  if (!completedDataset) return null;
  const sum = completedDataset.overallSummary;

  return (
    <div
      className="dashboard-overlay"
      style={{ zIndex: 55, pointerEvents: clickGuard ? 'none' : 'auto' }}
    >
      <div className="dashboard-container">
        <div className="dash-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="mode-badge" style={{ color: '#22ff88', borderColor: 'rgba(34,255,136,0.4)' }}>
                <CheckCircle2 size={13} />
                Bateria Completa Salva ({completedDataset.reports.length} Modos)
              </span>
              {clickGuard && <span className="guard-pill">Liberando cliques...</span>}
            </div>
            <h1 className="start-title" style={{ marginTop: 6 }}>
              Dataset Coletado — {participant.nickname} ({participant.participantId})
            </h1>
            <p className="start-subtitle">
              Todos os dados foram salvos localmente. Exporte em JSON ou CSV pronto para
              Excel, Google Sheets, Python (Pandas) ou Machine Learning.
            </p>
          </div>

          <div className="dash-actions">
            <button
              className="btn-primary"
              style={{ width: 'auto', padding: '10px 16px', fontSize: 13 }}
              onClick={() => exportDatasetJson(completedDataset)}
            >
              <Download size={15} />
              JSON Completo
            </button>
            <button
              className="btn-secondary"
              onClick={() =>
                exportModesSummaryCsv(
                  [completedDataset],
                  `modes-${participant.participantId}`
                )
              }
            >
              <FileSpreadsheet size={15} />
              CSV por Modo
            </button>
            <button
              className="btn-secondary"
              onClick={() =>
                exportAllShotsCsv(
                  [completedDataset],
                  `shots-${participant.participantId}`
                )
              }
            >
              <FileSpreadsheet size={15} />
              CSV Todos os Tiros
            </button>
            {allSavedDatasets.length > 1 && (
              <button
                className="btn-secondary"
                onClick={() => exportModesSummaryCsv(allSavedDatasets, 'dataset-consolidado-modos')}
              >
                <Database size={15} />
                CSV Todos ({allSavedDatasets.length} participantes)
              </button>
            )}
            {allSavedDatasets.length > 1 && (
              <button
                className="btn-secondary"
                onClick={() => exportAllDatasetsJson(allSavedDatasets)}
              >
                <Database size={15} />
                JSON Consolidado ({allSavedDatasets.length})
              </button>
            )}
            <button className="btn-secondary" onClick={onFinishAndClose}>
              <X size={15} />
              Fechar
            </button>
          </div>
        </div>

        {/* Cloud Auto-Sync Status Banner */}
        {cloudStatus !== 'idle' && (
          <div
            className="insight-item"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              borderLeftColor:
                cloudStatus === 'sent'
                  ? '#22ff88'
                  : cloudStatus === 'error'
                    ? '#ff4d6a'
                    : '#ffb066',
              background:
                cloudStatus === 'sent'
                  ? 'rgba(34, 255, 136, 0.1)'
                  : cloudStatus === 'error'
                    ? 'rgba(255, 77, 106, 0.1)'
                    : 'rgba(255, 176, 102, 0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {cloudStatus === 'uploading' && <Loader2 size={16} />}
              {cloudStatus === 'sent' && <Cloud size={16} color="#22ff88" />}
              {(cloudStatus === 'error' || cloudStatus === 'unconfigured') && (
                <CloudOff size={16} color="#ffb066" />
              )}
              <span>
                {cloudStatus === 'uploading'
                  ? 'Enviando automaticamente seus dados para a pesquisa...'
                  : cloudMessage}
              </span>
            </div>
            {cloudStatus === 'error' && onRetryCloudUpload && (
              <button
                className="btn-secondary"
                style={{ padding: '6px 10px', fontSize: 12 }}
                onClick={onRetryCloudUpload}
              >
                <RefreshCw size={13} />
                Reenviar
              </button>
            )}
          </div>
        )}

        {/* Overall KPIs */}
        <div className="kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">Total de Acertos</span>
            <span className="kpi-value" style={{ color: '#ffb066' }}>
              {sum.totalHits}
            </span>
            <span className="kpi-sub">
              {sum.totalMisses} erros • Acc geral {sum.overallAccuracy}%
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Fitts Throughput Médio</span>
            <span className="kpi-value" style={{ color: '#22ff88' }}>
              {sum.avgFittsThroughputBitsPerSec}
            </span>
            <span className="kpi-sub">bits / segundo (Lei de Fitts)</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Latência de Reação</span>
            <span className="kpi-value">{sum.avgReactionLatencyMs}ms</span>
            <span className="kpi-sub">Tempo até iniciar movimento</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Eficiência de Trajeto</span>
            <span className="kpi-value" style={{ color: '#7ea8ff' }}>
              {sum.avgPathEfficiency}%
            </span>
            <span className="kpi-sub">
              Over {sum.avgOvershootRate}% • Under {sum.avgUndershootRate}%
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Mouse Percorrido</span>
            <span className="kpi-value">{sum.totalMouseDistanceCm} cm</span>
            <span className="kpi-sub">Distância total nos {completedDataset.reports.length} modos</span>
          </div>
        </div>

        {/* Per-Mode Comparison Table */}
        <div className="panel">
          <div className="panel-title">
            <span>Comparativo Completo por Modo (clique em um modo para abrir o mapa de trajetória)</span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="buckets-table">
              <thead>
                <tr>
                  <th>Modo</th>
                  <th>Acertos</th>
                  <th>Acc %</th>
                  <th>KPS</th>
                  <th>Fitts (b/s)</th>
                  <th>Reação</th>
                  <th>Micro-corr.</th>
                  <th>Click Hold</th>
                  <th>Pré-clique</th>
                  <th>Trajeto</th>
                  <th>Over / Under</th>
                </tr>
              </thead>
              <tbody>
                {completedDataset.reports.map((r) => (
                  <tr
                    key={r.id}
                    style={{ cursor: 'pointer' }}
                    onClick={() => onInspectReport(r)}
                  >
                    <td style={{ color: '#ffb066', fontWeight: 700 }}>
                      {MODE_DEFINITIONS[r.mode]?.shortName || r.mode}
                    </td>
                    <td>{r.hits}</td>
                    <td>{r.accuracy.toFixed(1)}%</td>
                    <td>{r.killsPerSec.toFixed(2)}</td>
                    <td style={{ color: '#22ff88' }}>{r.fittsThroughputBitsPerSec}</td>
                    <td>{r.avgReactionLatencyMs}ms</td>
                    <td>{r.avgMicroCorrectionMs}ms</td>
                    <td>{r.avgClickHoldMs}ms</td>
                    <td>{r.avgPreClickSpeedDegPerSec}°/s</td>
                    <td>{r.avgPathEfficiency}%</td>
                    <td>
                      {r.overshootRate}% / {r.undershootRate}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
