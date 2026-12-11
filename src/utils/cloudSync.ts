import { getCloudEndpointUrl } from '../config';
import { MODE_DEFINITIONS, StudyBatteryDataset } from '../types';

export type CloudUploadStatus = 'idle' | 'unconfigured' | 'uploading' | 'sent' | 'error';

export interface CloudUploadResult {
  status: CloudUploadStatus;
  message: string;
}

/**
 * Sends a completed 8-mode StudyBatteryDataset to the configured Google Apps Script Web App.
 * Uses text/plain to avoid CORS preflight OPTIONS rejections on Google Apps Script endpoints.
 */
export async function uploadStudyDatasetToCloud(
  dataset: StudyBatteryDataset
): Promise<CloudUploadResult> {
  const endpoint = getCloudEndpointUrl();
  if (!endpoint) {
    return {
      status: 'unconfigured',
      message:
        'Envio automático ainda não configurado (veja GUIA_PUBLICACAO.md para colar a URL do Google Apps Script).',
    };
  }

  const p = dataset.participant;
  const modeRows = dataset.reports.map((r) => ({
    dataset_id: dataset.datasetId,
    completed_at: dataset.completedAt,
    participant_id: p.participantId,
    nickname: p.nickname,
    age: p.age,
    is_gamer: p.isGamer,
    years_playing: p.yearsPlaying,
    hours_per_week: p.hoursPerWeek,
    game_genres: p.gameGenres.join('; '),
    aim_trainer_exp: p.aimTrainerExp,
    dominant_hand: p.dominantHand,
    mouse_grip: p.mouseGrip,
    aim_style: p.aimStyle,
    mouse_type: p.mouseType,
    mousepad_type: p.mousepadType,
    windows_accel: p.windowsAccel,
    monitor_hz: p.monitorHz,
    fatigue_1_5: p.fatigueLevel,
    caffeine_4h: p.caffeineLast4h ? 1 : 0,
    notes: p.notes,
    mode_id: r.mode,
    mode_name: MODE_DEFINITIONS[r.mode]?.shortName || r.mode,
    duration_sec: r.settings.duration,
    dpi: r.settings.dpi,
    sens_game: r.settings.sensGame,
    sensitivity: r.settings.sensitivity,
    cm_per_360: r.cmPer360,
    hits: r.hits,
    misses: r.misses,
    total_shots: r.totalShots,
    accuracy_pct: r.accuracy,
    kps: r.killsPerSec,
    peak_kps: r.peakKillsPerSec,
    max_streak: r.maxStreak,
    avg_ttk_ms: r.avgTtkMs,
    median_ttk_ms: r.medianTtkMs,
    p90_ttk_ms: r.p90TtkMs,
    avg_reaction_latency_ms: r.avgReactionLatencyMs,
    avg_ballistic_time_ms: r.avgBallisticTimeMs,
    avg_micro_correction_ms: r.avgMicroCorrectionMs,
    avg_target_lifetime_ms: r.avgTargetLifetimeMs,
    avg_fitts_id_bits: r.avgFittsIdBits,
    fitts_throughput_bps: r.fittsThroughputBitsPerSec,
    avg_click_hold_ms: r.avgClickHoldMs,
    avg_inter_click_ms: r.avgInterClickMs,
    avg_pre_click_speed_dps: r.avgPreClickSpeedDegPerSec,
    bullseye_rate_pct: r.bullseyeRate,
    avg_center_offset_norm: r.avgCenterOffsetNorm,
    avg_switch_speed_dps: r.avgSwitchSpeedDegPerSec,
    peak_angular_vel_dps: r.peakAngularVelocityDegPerSec,
    peak_accel_dps2: r.peakAccelerationDegPerSec2,
    avg_path_efficiency_pct: r.avgPathEfficiency,
    avg_lateral_dev_deg: r.avgLateralDeviationDeg,
    avg_dir_reversals: r.avgDirectionReversals,
    idle_time_pct: r.idleTimePercent,
    overshoot_rate_pct: r.overshootRate,
    undershoot_rate_pct: r.undershootRate,
    smoothness_score: r.smoothnessScore,
    est_polling_hz: r.estimatedPollingRateHz,
    mouse_distance_cm: r.totalMouseDistanceCm,
    hv_ratio: r.horizontalVsVerticalRatio,
    speed_left_dps: r.directionalSpeed.left,
    speed_right_dps: r.directionalSpeed.right,
    speed_up_dps: r.directionalSpeed.up,
    speed_down_dps: r.directionalSpeed.down,
    miss_left: r.missBias.left,
    miss_right: r.missBias.right,
    miss_up: r.missBias.up,
    miss_down: r.missBias.down,
    quad_tl_acc: r.quadrants['top-left'].accuracy,
    quad_tr_acc: r.quadrants['top-right'].accuracy,
    quad_bl_acc: r.quadrants['bottom-left'].accuracy,
    quad_br_acc: r.quadrants['bottom-right'].accuracy,
    avg_fps: r.environment.avgFps,
    screen_res: `${r.environment.screenWidth}x${r.environment.screenHeight}`,
  }));

  const payload = {
    schemaVersion: dataset.schemaVersion,
    datasetId: dataset.datasetId,
    completedAt: dataset.completedAt,
    participant: p,
    overallSummary: dataset.overallSummary,
    modeRows,
    rawDataset: dataset,
  };

  try {
    // Google Apps Script Web Apps redirect POST responses; text/plain + no-cors guarantees delivery
    await fetch(endpoint, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
    });

    return {
      status: 'sent',
      message:
        'Dados enviados automaticamente para a pesquisa (Google Sheets + Drive)! Obrigado por participar.',
    };
  } catch (err) {
    console.error('Erro ao enviar dataset para nuvem:', err);
    return {
      status: 'error',
      message:
        'Não foi possível enviar automaticamente (verifique sua conexão). Você pode tentar novamente ou baixar o JSON.',
    };
  }
}
