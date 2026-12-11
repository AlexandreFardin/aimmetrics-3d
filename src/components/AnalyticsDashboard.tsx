import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Compass,
  Copy,
  Crosshair,
  Download,
  MousePointer2,
  RotateCcw,
  Settings,
  Target,
  TrendingUp,
} from 'lucide-react';
import { MODE_DEFINITIONS, SessionReport } from '../types';

interface AnalyticsDashboardProps {
  report: SessionReport;
  history: SessionReport[];
  onSelectReport: (report: SessionReport) => void;
  onPlayAgain: () => void;
  onOpenSettings: () => void;
  onOpenSensFinder: () => void;
}

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  report,
  history,
  onSelectReport,
  onPlayAgain,
  onOpenSettings,
  onOpenSensFinder,
}) => {
  const pathCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scatterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);
  const [clickGuard, setClickGuard] = useState(true);

  useEffect(() => {
    setClickGuard(true);
    const timer = window.setTimeout(() => setClickGuard(false), 850);
    return () => window.clearTimeout(timer);
  }, [report.id]);

  // Draw Mouse Trajectory & Hit/Miss Map
  useEffect(() => {
    const canvas = pathCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Arena background
    ctx.fillStyle = '#0f1420';
    ctx.fillRect(0, 0, w, h);

    // Draw tile grid cells matching PLAY_AREA_SIZE / ARENA_SIZE (4.6 / 6.2 ≈ 0.742)
    const playRatio = 4.6 / 6.2;
    const playPx = w * playRatio;
    const margin = (w - playPx) / 2;
    const n = report.settings.gridSize;
    const cell = playPx / n;

    ctx.strokeStyle = 'rgba(138, 168, 220, 0.14)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= n; i++) {
      const pos = margin + i * cell;
      ctx.beginPath();
      ctx.moveTo(pos, margin);
      ctx.lineTo(pos, margin + playPx);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(margin, pos);
      ctx.lineTo(margin + playPx, pos);
      ctx.stroke();
    }

    const toPx = (wallX: number, wallY: number) => ({
      x: ((wallX + 1) / 2) * w,
      y: ((1 - wallY) / 2) * h,
    });

    // Draw mouse path colored by speed
    const samples = report.pathSamples;
    if (samples.length > 1) {
      ctx.lineWidth = 1.6;
      for (let i = 1; i < samples.length; i++) {
        const a = samples[i - 1];
        const b = samples[i];
        if (b.t - a.t > 250) continue;
        const p1 = toPx(a.wallX, a.wallY);
        const p2 = toPx(b.wallX, b.wallY);
        const speedNorm = Math.min(1, b.speedDegPerSec / 260);
        const r = Math.round(70 + speedNorm * 185);
        const g = Math.round(160 - speedNorm * 50);
        const bl = Math.round(255 - speedNorm * 210);
        ctx.strokeStyle = `rgba(${r}, ${g}, ${bl}, 0.52)`;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }
    }

    // Draw shots
    for (const s of report.shots) {
      const p = toPx(s.wallX, s.wallY);
      ctx.beginPath();
      ctx.arc(p.x, p.y, s.hit ? 4.2 : 4.5, 0, Math.PI * 2);
      if (s.hit) {
        const bullseye = s.distanceFromCenterNorm <= 0.38;
        ctx.fillStyle = bullseye ? '#22ff88' : '#ff9933';
        ctx.fill();
      } else {
        ctx.strokeStyle = '#ff4d6a';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }, [report]);

  // Draw Precision & Miss Offset Scatter
  useEffect(() => {
    const canvas = scatterCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = w * 0.22; // 1.0 tile half-size = 22% of canvas width

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f1420';
    ctx.fillRect(0, 0, w, h);

    // Cross axes
    ctx.strokeStyle = 'rgba(138, 168, 220, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(w, cy);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, h);
    ctx.stroke();

    // Tile boundary square (-1..1)
    ctx.fillStyle = 'rgba(255, 122, 24, 0.12)';
    ctx.strokeStyle = 'rgba(255, 154, 51, 0.7)';
    ctx.lineWidth = 2;
    ctx.fillRect(cx - scale, cy - scale, scale * 2, scale * 2);
    ctx.strokeRect(cx - scale, cy - scale, scale * 2, scale * 2);

    // Bullseye circle (0.38)
    ctx.strokeStyle = 'rgba(34, 255, 136, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(cx, cy, scale * 0.38, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Shots
    for (const s of report.shots) {
      const clampedX = Math.max(-2.1, Math.min(2.1, s.offsetX));
      const clampedY = Math.max(-2.1, Math.min(2.1, s.offsetY));
      const px = cx + clampedX * scale;
      const py = cy - clampedY * scale;

      ctx.beginPath();
      ctx.arc(px, py, 4, 0, Math.PI * 2);
      if (s.hit) {
        ctx.fillStyle =
          s.distanceFromCenterNorm <= 0.38
            ? 'rgba(34, 255, 136, 0.9)'
            : 'rgba(255, 170, 51, 0.85)';
      } else {
        ctx.fillStyle = 'rgba(255, 77, 106, 0.92)';
      }
      ctx.fill();
    }

    // Labels
    ctx.fillStyle = 'rgba(160, 180, 210, 0.55)';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillText('ALTO', cx - 15, 16);
    ctx.fillText('BAIXO', cx - 18, h - 8);
    ctx.fillText('ESQ', 8, cy - 6);
    ctx.fillText('DIR', w - 28, cy - 6);
  }, [report]);

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aim-telemetry-${report.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCsv = () => {
    const headers = [
      'id',
      't_ms',
      'hit',
      'wallX',
      'wallY',
      'offsetX',
      'offsetY',
      'distCenterNorm',
      'ttkMs',
      'switchDistDeg',
      'switchSpeedDegPerSec',
      'pathEfficiency',
      'overshot',
      'undershot',
      'microCorrectionMs',
      'flickDirection',
    ];
    const rows = report.shots.map((s) =>
      [
        s.id,
        s.t,
        s.hit ? 1 : 0,
        s.wallX,
        s.wallY,
        s.offsetX,
        s.offsetY,
        s.distanceFromCenterNorm,
        s.ttkMs ?? '',
        s.switchDistanceDeg ?? '',
        s.switchSpeedDegPerSec ?? '',
        s.pathEfficiency ?? '',
        s.overshot ? 1 : 0,
        s.undershot ? 1 : 0,
        s.microCorrectionMs ?? '',
        s.flickDirection ?? '',
      ].join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aim-shots-${report.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const copySummary = async () => {
    const { pathSamples: _omitPath, ...compact } = report;
    try {
      await navigator.clipboard.writeText(JSON.stringify(compact, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div
      className="dashboard-overlay"
      style={{ pointerEvents: clickGuard ? 'none' : 'auto' }}
    >
      <div className="dashboard-container">
        {/* Header */}
        <div className="dash-header">
          <div>
            <span className="mode-badge">
              <Target size={13} />
              Relatório — {MODE_DEFINITIONS[report.mode]?.name || report.mode} (
              {report.settings.duration}s)
            </span>
            <h1 className="start-title" style={{ marginTop: 6 }}>
              Análise de Mira &amp; Uso do Mouse
            </h1>
          </div>

          <div className="dash-actions">
            {history.length > 1 && (
              <select
                value={report.id}
                onChange={(e) => {
                  const found = history.find((h) => h.id === e.target.value);
                  if (found) onSelectReport(found);
                }}
                style={{
                  background: 'rgba(16,22,34,0.9)',
                  color: '#eef4ff',
                  border: '1px solid rgba(138,168,220,0.25)',
                  borderRadius: 10,
                  padding: '0 12px',
                  fontFamily: 'JetBrains Mono, monospace',
                  fontSize: 12,
                }}
              >
                {history.map((h, idx) => (
                  <option key={h.id} value={h.id}>
                    #{history.length - idx} — {h.hits} acertos ({h.accuracy}%)
                  </option>
                ))}
              </select>
            )}
            <button className="btn-secondary" onClick={copySummary}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? 'Copiado!' : 'Copiar JSON'}
            </button>
            <button className="btn-secondary" onClick={downloadCsv}>
              <Download size={14} />
              CSV Tiros
            </button>
            <button className="btn-secondary" onClick={downloadJson}>
              <Download size={14} />
              JSON Completo
            </button>
            <button className="btn-secondary" onClick={onOpenSensFinder}>
              <Compass size={14} />
              Calcular Sens (PSA)
            </button>
            <button className="btn-secondary" onClick={onOpenSettings}>
              <Settings size={14} />
              Configurar
            </button>
            <button
              className="btn-primary"
              style={{ width: 'auto', padding: '10px 18px' }}
              onClick={onPlayAgain}
            >
              <RotateCcw size={15} />
              Jogar Novamente
            </button>
          </div>
        </div>

        {/* Hero KPIs */}
        <div className="kpi-grid">
          <div className="kpi-card">
            <span className="kpi-label">Acertos (Pontuação)</span>
            <span className="kpi-value" style={{ color: '#ffb066' }}>
              {report.hits}
            </span>
            <span className="kpi-sub">
              {report.misses} erros • {report.totalShots} tiros • Streak {report.maxStreak}
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Precisão (Accuracy)</span>
            <span className="kpi-value" style={{ color: '#22ff88' }}>
              {report.accuracy.toFixed(1)}%
            </span>
            <span className="kpi-sub">
              Bullseye (centro): {report.bullseyeRate}%
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Kills / Seg</span>
            <span className="kpi-value">{report.killsPerSec.toFixed(2)}</span>
            <span className="kpi-sub">Pico 5s: {report.peakKillsPerSec} KPS</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">TTK Médio / Mediano</span>
            <span className="kpi-value">{report.avgTtkMs.toFixed(0)}ms</span>
            <span className="kpi-sub">
              Med {report.medianTtkMs.toFixed(0)}ms • P90 {report.p90TtkMs.toFixed(0)}ms
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Switch Speed</span>
            <span className="kpi-value" style={{ color: '#7ea8ff' }}>
              {report.avgSwitchSpeedDegPerSec.toFixed(1)}°/s
            </span>
            <span className="kpi-sub">
              Pico angular: {report.peakAngularVelocityDegPerSec.toFixed(0)}°/s
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">Eficiência de Trajeto</span>
            <span className="kpi-value">{report.avgPathEfficiency.toFixed(1)}%</span>
            <span className="kpi-sub">
              Suavidade: {report.smoothnessScore}/100
            </span>
          </div>
        </div>

        {/* Insights */}
        <div className="panel">
          <div className="panel-title">
            <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Activity size={16} />
              Diagnóstico Automático de Mira
            </span>
          </div>
          <div className="insights-list">
            {report.insights.map((text, idx) => (
              <div key={idx} className="insight-item">
                {text}
              </div>
            ))}
          </div>
        </div>

        {/* Visual Maps */}
        <div className="dash-two-col">
          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MousePointer2 size={16} />
                Trajetória do Mouse &amp; Mapa de Disparos
              </span>
              <span style={{ fontSize: 11, color: '#8c9cb8', fontWeight: 500 }}>
                {report.pathSamples.length} amostras
              </span>
            </div>
            <div className="canvas-box">
              <canvas
                ref={pathCanvasRef}
                width={440}
                height={440}
                className="viz-canvas"
              />
              <div className="legend-row">
                <span>
                  <i className="legend-dot" style={{ background: '#46a0ff' }} />
                  Movimento lento
                </span>
                <span>
                  <i className="legend-dot" style={{ background: '#ff7a18' }} />
                  Flick rápido
                </span>
                <span>
                  <i className="legend-dot" style={{ background: '#22ff88' }} />
                  Bullseye
                </span>
                <span>
                  <i className="legend-dot" style={{ background: '#ff4d6a' }} />
                  Erro
                </span>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Crosshair size={16} />
                Dispersão no Alvo &amp; Viés de Erro
              </span>
              <span style={{ fontSize: 11, color: '#8c9cb8', fontWeight: 500 }}>
                Offset médio: {report.avgCenterOffsetNorm}
              </span>
            </div>
            <div className="canvas-box">
              <canvas
                ref={scatterCanvasRef}
                width={440}
                height={440}
                className="viz-canvas"
              />
              <div className="legend-row">
                <span>{report.missBias.dominantTendency}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Kinematics & Directional Breakdown */}
        <div className="dash-two-col">
          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <MousePointer2 size={16} />
                Cinemática &amp; Controle do Mouse
              </span>
            </div>
            <div className="metrics-list">
              <div className="metric-row">
                <span className="label">Overshoot (passou do alvo)</span>
                <span className="val" style={{ color: report.overshootRate > 25 ? '#ff6b6b' : '#eef4ff' }}>
                  {report.overshootRate}% ({report.overshootCount}×)
                </span>
              </div>
              <div className="metric-row">
                <span className="label">Undershoot (parou antes)</span>
                <span className="val" style={{ color: report.undershootRate > 25 ? '#ffb066' : '#eef4ff' }}>
                  {report.undershootRate}% ({report.undershootCount}×)
                </span>
              </div>
              <div className="metric-row">
                <span className="label">Micro-correção média</span>
                <span className="val">{report.avgMicroCorrectionMs.toFixed(0)} ms</span>
              </div>
              <div className="metric-row">
                <span className="label">Suavidade (Smoothness)</span>
                <span className="val">{report.smoothnessScore} / 100</span>
              </div>
              <div className="metric-row">
                <span className="label">Distância física no mousepad</span>
                <span className="val">{report.totalMouseDistanceCm} cm</span>
              </div>
              <div className="metric-row">
                <span className="label">Sensibilidade efetiva</span>
                <span className="val">{report.cmPer360} cm/360°</span>
              </div>
              <div className="metric-row">
                <span className="label">Polling rate estimado</span>
                <span className="val">
                  {report.estimatedPollingRateHz > 0
                    ? `~${report.estimatedPollingRateHz} Hz`
                    : 'N/D'}
                </span>
              </div>
              <div className="metric-row">
                <span className="label">Proporção Horizontal / Vertical</span>
                <span className="val">{report.horizontalVsVerticalRatio}× (X/Y)</span>
              </div>
              <div className="metric-row">
                <span className="label">Lei de Fitts (Throughput / ID)</span>
                <span className="val" style={{ color: '#22ff88' }}>
                  {report.fittsThroughputBitsPerSec} bits/s ({report.avgFittsIdBits}b)
                </span>
              </div>
              <div className="metric-row">
                <span className="label">Reação / Movimento Balístico</span>
                <span className="val">
                  {report.avgReactionLatencyMs}ms / {report.avgBallisticTimeMs}ms
                </span>
              </div>
              <div className="metric-row">
                <span className="label">Duração do Clique (Hold)</span>
                <span className="val">{report.avgClickHoldMs} ms</span>
              </div>
              <div className="metric-row">
                <span className="label">Velocidade Pré-Clique (35ms)</span>
                <span className="val">{report.avgPreClickSpeedDegPerSec} °/s</span>
              </div>
              <div className="metric-row">
                <span className="label">Desvio Lateral / Reversões</span>
                <span className="val">
                  {report.avgLateralDeviationDeg}° / {report.avgDirectionReversals}×
                </span>
              </div>
              <div className="metric-row">
                <span className="label">Tempo Parado / FPS Médio</span>
                <span className="val">
                  {report.idleTimePercent}% / {report.environment?.avgFps || '—'} FPS
                </span>
              </div>
            </div>

            <div style={{ marginTop: 4 }}>
              <div className="kpi-label" style={{ marginBottom: 8 }}>
                Velocidade de Flick por Direção (°/s)
              </div>
              <div className="dir-grid">
                <div className="dir-card">
                  <div className="dir-name">Esquerda</div>
                  <div className="dir-val">{report.directionalSpeed.left}°/s</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">Direita</div>
                  <div className="dir-val">{report.directionalSpeed.right}°/s</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">Cima</div>
                  <div className="dir-val">{report.directionalSpeed.up}°/s</div>
                </div>
                <div className="dir-card">
                  <div className="dir-name">Baixo</div>
                  <div className="dir-val">{report.directionalSpeed.down}°/s</div>
                </div>
              </div>
            </div>
          </div>

          <div className="panel">
            <div className="panel-title">
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <TrendingUp size={16} />
                Evolução por Intervalo (5s)
              </span>
            </div>
            <table className="buckets-table">
              <thead>
                <tr>
                  <th>Tempo</th>
                  <th>KPS</th>
                  <th>Precisão</th>
                  <th>TTK Médio</th>
                  <th>Trajeto</th>
                </tr>
              </thead>
              <tbody>
                {report.buckets.map((b) => (
                  <tr key={b.label}>
                    <td>{b.label}</td>
                    <td>
                      {b.kps.toFixed(2)}
                      <div className="bar-track">
                        <div
                          className="bar-fill"
                          style={{
                            width: `${Math.min(
                              100,
                              (b.kps / Math.max(report.peakKillsPerSec, 1)) * 100
                            )}%`,
                          }}
                        />
                      </div>
                    </td>
                    <td>{b.accuracy.toFixed(0)}%</td>
                    <td>{b.avgTtkMs}ms</td>
                    <td>{b.avgPathEfficiency.toFixed(0)}%</td>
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
