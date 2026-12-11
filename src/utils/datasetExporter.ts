import {
  BATTERY_MODE_ORDER,
  MODE_DEFINITIONS,
  ParticipantProfile,
  SessionReport,
  StudyBatteryDataset,
} from '../types';

const STUDY_DATASETS_KEY = 'aimlab3d_study_datasets_v1';

export function buildStudyBatteryDataset(
  participant: ParticipantProfile,
  startedAt: string,
  reports: SessionReport[]
): StudyBatteryDataset {
  const totalHits = reports.reduce((a, r) => a + r.hits, 0);
  const totalMisses = reports.reduce((a, r) => a + r.misses, 0);
  const totalShots = totalHits + totalMisses;
  const avg = (arr: number[]) =>
    arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

  return {
    schemaVersion: '2.0',
    datasetId: `study-${participant.participantId}-${Date.now()}`,
    startedAt,
    completedAt: new Date().toISOString(),
    participant,
    modeOrder: reports.map((r) => r.mode),
    reports,
    overallSummary: {
      totalHits,
      totalMisses,
      overallAccuracy:
        totalShots > 0 ? Number(((totalHits / totalShots) * 100).toFixed(2)) : 0,
      avgKps: Number(avg(reports.map((r) => r.killsPerSec)).toFixed(2)),
      avgFittsThroughputBitsPerSec: Number(
        avg(reports.map((r) => r.fittsThroughputBitsPerSec)).toFixed(2)
      ),
      avgReactionLatencyMs: Number(
        avg(reports.map((r) => r.avgReactionLatencyMs)).toFixed(1)
      ),
      avgPathEfficiency: Number(avg(reports.map((r) => r.avgPathEfficiency)).toFixed(1)),
      avgOvershootRate: Number(avg(reports.map((r) => r.overshootRate)).toFixed(1)),
      avgUndershootRate: Number(avg(reports.map((r) => r.undershootRate)).toFixed(1)),
      totalMouseDistanceCm: Number(
        reports.reduce((a, r) => a + r.totalMouseDistanceCm, 0).toFixed(1)
      ),
    },
  };
}

export function loadSavedDatasets(): StudyBatteryDataset[] {
  try {
    const raw = localStorage.getItem(STUDY_DATASETS_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as StudyBatteryDataset[];
  } catch {
    return [];
  }
}

export function saveStudyDataset(dataset: StudyBatteryDataset): StudyBatteryDataset[] {
  const existing = loadSavedDatasets();
  const next = [dataset, ...existing].slice(0, 25);
  try {
    localStorage.setItem(STUDY_DATASETS_KEY, JSON.stringify(next));
  } catch {
    // If localStorage quota is tight due to high-res pathSamples, trim older pathSamples while keeping all shots & KPIs
    const compacted = next.map((d, idx) =>
      idx === 0
        ? d
        : {
            ...d,
            reports: d.reports.map((r) => ({
              ...r,
              pathSamples: r.pathSamples.slice(0, 200),
            })),
          }
    );
    try {
      localStorage.setItem(STUDY_DATASETS_KEY, JSON.stringify(compacted));
    } catch {
      // Ignore quota failure
    }
  }
  return next;
}

function csvEscape(val: unknown): string {
  const s = val === undefined || val === null ? '' : String(val);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function triggerDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportDatasetJson(dataset: StudyBatteryDataset): void {
  triggerDownload(
    `${dataset.datasetId}.json`,
    JSON.stringify(dataset, null, 2),
    'application/json'
  );
}

export function exportAllDatasetsJson(datasets: StudyBatteryDataset[]): void {
  const payload = {
    schemaVersion: '2.0',
    exportedAt: new Date().toISOString(),
    totalParticipants: datasets.length,
    modeCatalog: BATTERY_MODE_ORDER.map((id) => MODE_DEFINITIONS[id]),
    datasets,
  };
  triggerDownload(
    `aim-study-consolidated-${datasets.length}p-${Date.now()}.json`,
    JSON.stringify(payload, null, 2),
    'application/json'
  );
}

/** Tidy CSV: 1 row per (participant x mode) with demographics + all KPIs — ready for Excel/Pandas */
export function exportModesSummaryCsv(
  datasets: StudyBatteryDataset[],
  filenamePrefix = 'aim-study-modes'
): void {
  const headers = [
    'dataset_id',
    'participant_id',
    'nickname',
    'age',
    'is_gamer',
    'years_playing',
    'hours_per_week',
    'game_genres',
    'aim_trainer_exp',
    'dominant_hand',
    'mouse_grip',
    'aim_style',
    'mouse_type',
    'mousepad_type',
    'windows_accel',
    'monitor_hz',
    'fatigue_1_5',
    'caffeine_4h',
    'mode_id',
    'mode_name',
    'duration_sec',
    'dpi',
    'sens_game',
    'sensitivity',
    'cm_per_360',
    'hits',
    'misses',
    'total_shots',
    'accuracy_pct',
    'kps',
    'peak_kps',
    'max_streak',
    'avg_ttk_ms',
    'median_ttk_ms',
    'p90_ttk_ms',
    'avg_reaction_latency_ms',
    'avg_ballistic_time_ms',
    'avg_micro_correction_ms',
    'avg_target_lifetime_ms',
    'avg_fitts_id_bits',
    'fitts_throughput_bps',
    'avg_click_hold_ms',
    'avg_inter_click_ms',
    'avg_pre_click_speed_dps',
    'bullseye_rate_pct',
    'avg_center_offset_norm',
    'avg_switch_speed_dps',
    'peak_angular_vel_dps',
    'peak_accel_dps2',
    'avg_path_efficiency_pct',
    'avg_lateral_dev_deg',
    'avg_dir_reversals',
    'idle_time_pct',
    'overshoot_rate_pct',
    'undershoot_rate_pct',
    'smoothness_score',
    'est_polling_hz',
    'mouse_distance_cm',
    'hv_ratio',
    'speed_left_dps',
    'speed_right_dps',
    'speed_up_dps',
    'speed_down_dps',
    'miss_left',
    'miss_right',
    'miss_up',
    'miss_down',
    'quad_tl_acc',
    'quad_tr_acc',
    'quad_bl_acc',
    'quad_br_acc',
    'avg_fps',
    'screen_res',
  ];

  const rows: string[] = [headers.join(',')];
  for (const ds of datasets) {
    const p = ds.participant;
    for (const r of ds.reports) {
      rows.push(
        [
          ds.datasetId,
          p.participantId,
          p.nickname,
          p.age,
          p.isGamer,
          p.yearsPlaying,
          p.hoursPerWeek,
          p.gameGenres.join(';'),
          p.aimTrainerExp,
          p.dominantHand,
          p.mouseGrip,
          p.aimStyle,
          p.mouseType,
          p.mousepadType,
          p.windowsAccel,
          p.monitorHz,
          p.fatigueLevel,
          p.caffeineLast4h ? 1 : 0,
          r.mode,
          MODE_DEFINITIONS[r.mode]?.shortName || r.mode,
          r.settings.duration,
          r.settings.dpi,
          r.settings.sensGame,
          r.settings.sensitivity,
          r.cmPer360,
          r.hits,
          r.misses,
          r.totalShots,
          r.accuracy,
          r.killsPerSec,
          r.peakKillsPerSec,
          r.maxStreak,
          r.avgTtkMs,
          r.medianTtkMs,
          r.p90TtkMs,
          r.avgReactionLatencyMs,
          r.avgBallisticTimeMs,
          r.avgMicroCorrectionMs,
          r.avgTargetLifetimeMs,
          r.avgFittsIdBits,
          r.fittsThroughputBitsPerSec,
          r.avgClickHoldMs,
          r.avgInterClickMs,
          r.avgPreClickSpeedDegPerSec,
          r.bullseyeRate,
          r.avgCenterOffsetNorm,
          r.avgSwitchSpeedDegPerSec,
          r.peakAngularVelocityDegPerSec,
          r.peakAccelerationDegPerSec2,
          r.avgPathEfficiency,
          r.avgLateralDeviationDeg,
          r.avgDirectionReversals,
          r.idleTimePercent,
          r.overshootRate,
          r.undershootRate,
          r.smoothnessScore,
          r.estimatedPollingRateHz,
          r.totalMouseDistanceCm,
          r.horizontalVsVerticalRatio,
          r.directionalSpeed.left,
          r.directionalSpeed.right,
          r.directionalSpeed.up,
          r.directionalSpeed.down,
          r.missBias.left,
          r.missBias.right,
          r.missBias.up,
          r.missBias.down,
          r.quadrants['top-left'].accuracy,
          r.quadrants['top-right'].accuracy,
          r.quadrants['bottom-left'].accuracy,
          r.quadrants['bottom-right'].accuracy,
          r.environment.avgFps,
          `${r.environment.screenWidth}x${r.environment.screenHeight}`,
        ]
          .map(csvEscape)
          .join(',')
      );
    }
  }

  triggerDownload(
    `${filenamePrefix}-${Date.now()}.csv`,
    rows.join('\n'),
    'text/csv;charset=utf-8;'
  );
}

/** Granular CSV: 1 row per individual shot across all modes — ready for Pandas / ML */
export function exportAllShotsCsv(
  datasets: StudyBatteryDataset[],
  filenamePrefix = 'aim-study-shots'
): void {
  const headers = [
    'participant_id',
    'age',
    'is_gamer',
    'years_playing',
    'mode_id',
    'cm_per_360',
    'shot_id',
    't_ms',
    'hit',
    'quadrant',
    'wall_x',
    'wall_y',
    'offset_x',
    'offset_y',
    'dist_center_norm',
    'click_hold_ms',
    'inter_click_ms',
    'pre_click_speed_dps',
    'target_lifetime_ms',
    'ttk_ms',
    'reaction_latency_ms',
    'ballistic_time_ms',
    'micro_correction_ms',
    'switch_dist_deg',
    'target_width_deg',
    'fitts_id_bits',
    'switch_speed_dps',
    'path_len_deg',
    'path_efficiency',
    'max_lateral_dev_deg',
    'dir_reversals',
    'overshot',
    'undershot',
    'flick_direction',
  ];

  const rows: string[] = [headers.join(',')];
  for (const ds of datasets) {
    const p = ds.participant;
    for (const r of ds.reports) {
      for (const s of r.shots) {
        rows.push(
          [
            p.participantId,
            p.age,
            p.isGamer,
            p.yearsPlaying,
            r.mode,
            r.cmPer360,
            s.id,
            s.t,
            s.hit ? 1 : 0,
            s.quadrant,
            s.wallX,
            s.wallY,
            s.offsetX,
            s.offsetY,
            s.distanceFromCenterNorm,
            s.clickHoldMs ?? '',
            s.interClickMs ?? '',
            s.preClickSpeedDegPerSec ?? '',
            s.targetLifetimeMs ?? '',
            s.ttkMs ?? '',
            s.reactionLatencyMs ?? '',
            s.ballisticTimeMs ?? '',
            s.microCorrectionMs ?? '',
            s.switchDistanceDeg ?? '',
            s.targetWidthDeg ?? '',
            s.fittsIdBits ?? '',
            s.switchSpeedDegPerSec ?? '',
            s.pathLengthDeg ?? '',
            s.pathEfficiency ?? '',
            s.maxLateralDeviationDeg ?? '',
            s.directionReversals ?? '',
            s.overshot ? 1 : 0,
            s.undershot ? 1 : 0,
            s.flickDirection ?? '',
          ]
            .map(csvEscape)
            .join(',')
        );
      }
    }
  }

  triggerDownload(
    `${filenamePrefix}-${Date.now()}.csv`,
    rows.join('\n'),
    'text/csv;charset=utf-8;'
  );
}
