import { SENS_YAW_BY_GAME, SensGamePreset, SessionReport } from '../types';

/** Classic 7-iteration PSA (Perfect Sensitivity Approximation) narrowing step multipliers */
export const PSA_STEP_MULTIPLIERS = [0.5, 0.35, 0.25, 0.16, 0.1, 0.06, 0.03];

export interface PsaBracket {
  iteration: number; // 1..7
  totalIterations: number;
  baseSens: number;
  lowSens: number;
  highSens: number;
  lowCm360: number;
  highCm360: number;
  stepPercent: number;
}

export interface CrossGameSens {
  cm360: number;
  edpiCs2: number;
  cs2: number;
  valorant: number;
  overwatch: number;
}

export interface TelemetrySensRecommendation {
  status: 'too-high' | 'too-low' | 'optimal' | 'insufficient-data';
  currentSens: number;
  recommendedSens: number;
  deltaPercent: number;
  currentCm360: number;
  recommendedCm360: number;
  reason: string;
  crossGame: CrossGameSens;
}

export function sensFromCm360(
  cm360: number,
  dpi: number,
  game: SensGamePreset
): number {
  const safeCm = Math.max(5, cm360);
  const safeDpi = Math.max(100, dpi);
  const countsPer360 = (safeCm / 2.54) * safeDpi;
  const yaw = SENS_YAW_BY_GAME[game];
  return Number((360 / (countsPer360 * yaw)).toFixed(3));
}

export function cm360FromSens(
  sens: number,
  dpi: number,
  game: SensGamePreset
): number {
  const safeSens = Math.max(0.01, sens);
  const safeDpi = Math.max(100, dpi);
  const yaw = SENS_YAW_BY_GAME[game];
  const countsPer360 = 360 / (yaw * safeSens);
  return Number(((countsPer360 / safeDpi) * 2.54).toFixed(1));
}

export function convertAcrossGames(
  sens: number,
  dpi: number,
  sourceGame: SensGamePreset
): CrossGameSens {
  const cm360 = cm360FromSens(sens, dpi, sourceGame);
  const cs2 = sensFromCm360(cm360, dpi, 'cs2');
  const valorant = sensFromCm360(cm360, dpi, 'valorant');
  const overwatch = sensFromCm360(cm360, dpi, 'overwatch');
  return {
    cm360,
    edpiCs2: Math.round(cs2 * dpi),
    cs2: Number(cs2.toFixed(2)),
    valorant: Number(valorant.toFixed(3)),
    overwatch: Number(overwatch.toFixed(2)),
  };
}

/** Baseline PSA sensitivity where 1 full swipe across the mousepad = 360° */
export function baselineSensFromMousepad(
  mousepadWidthCm: number,
  dpi: number,
  game: SensGamePreset
): number {
  // Practical usable swipe width is ~85% of total mousepad width
  const usableSwipeCm = Math.max(15, mousepadWidthCm * 0.85);
  return sensFromCm360(usableSwipeCm, dpi, game);
}

export function computePsaBracket(
  baseSens: number,
  iterationIndex: number, // 0..6
  dpi: number,
  game: SensGamePreset
): PsaBracket {
  const idx = Math.max(0, Math.min(PSA_STEP_MULTIPLIERS.length - 1, iterationIndex));
  const mult = PSA_STEP_MULTIPLIERS[idx];
  const lowSens = Number(Math.max(0.02, baseSens * (1 - mult)).toFixed(3));
  const highSens = Number((baseSens * (1 + mult)).toFixed(3));

  return {
    iteration: idx + 1,
    totalIterations: PSA_STEP_MULTIPLIERS.length,
    baseSens: Number(baseSens.toFixed(3)),
    lowSens,
    highSens,
    lowCm360: cm360FromSens(lowSens, dpi, game),
    highCm360: cm360FromSens(highSens, dpi, game),
    stepPercent: Math.round(mult * 100),
  };
}

export function nextPsaBase(baseSens: number, chosenSens: number): number {
  return Number(((baseSens + chosenSens) / 2).toFixed(3));
}

/**
 * Aimlabs-style data-driven sensitivity recommendation based on overshoot vs undershoot,
 * path efficiency, and safe cm/360 ergonomic guardrails (18cm - 65cm/360°).
 */
export function recommendSensFromTelemetry(
  report: SessionReport | null,
  fallbackSens: number,
  dpi: number,
  game: SensGamePreset
): TelemetrySensRecommendation {
  const currentSens = report ? report.settings.sensitivity : fallbackSens;
  const currentGame = report ? report.settings.sensGame : game;
  const currentDpi = report ? report.settings.dpi : dpi;
  const currentCm360 = cm360FromSens(currentSens, currentDpi, currentGame);

  if (!report || report.hits < 8) {
    return {
      status: 'insufficient-data',
      currentSens,
      recommendedSens: currentSens,
      deltaPercent: 0,
      currentCm360,
      recommendedCm360: currentCm360,
      reason:
        'Jogue pelo menos uma rodada com 8+ acertos para calcular a recomendação automática baseada em overshoot/undershoot.',
      crossGame: convertAcrossGames(currentSens, currentDpi, currentGame),
    };
  }

  const diff = report.overshootRate - report.undershootRate; // positive => sens too high
  let deltaPercent = 0;
  let status: TelemetrySensRecommendation['status'] = 'optimal';
  let reason = '';

  if (diff >= 10 || (report.overshootRate >= 28 && report.avgPathEfficiency < 82)) {
    // Overshooting dominates -> lower sensitivity by 5% to 15%
    deltaPercent = -Math.min(15, Math.max(5, Math.round(diff * 0.45 + 4)));
    status = 'too-high';
    reason = `Você teve ${report.overshootRate}% de overshoot contra ${report.undershootRate}% de undershoot (eficiência ${report.avgPathEfficiency}%). Reduzir a sensibilidade ajuda sua mira a parar exatamente no alvo.`;
  } else if (diff <= -10 || (report.undershootRate >= 28 && report.overshootRate < 15)) {
    // Undershooting dominates -> raise sensitivity by 5% to 15%
    deltaPercent = Math.min(15, Math.max(5, Math.round(Math.abs(diff) * 0.45 + 4)));
    status = 'too-low';
    reason = `Você teve ${report.undershootRate}% de undershoot contra ${report.overshootRate}% de overshoot. Aumentar levemente a sensibilidade reduz a necessidade de micro-correção após o flick.`;
  } else {
    status = 'optimal';
    reason = `Excelente equilíbrio! Overshoot (${report.overshootRate}%) e undershoot (${report.undershootRate}%) estão equilibrados em ${currentCm360} cm/360° — você está na sua zona ideal.`;
  }

  // Clamp recommended cm/360 within ergonomic range [18, 65] cm/360 to prevent Aimlabs "infinite lowering" pitfall
  const rawRecSens = currentSens * (1 + deltaPercent / 100);
  const rawRecCm = cm360FromSens(rawRecSens, currentDpi, currentGame);
  const clampedCm = Math.max(18, Math.min(65, rawRecCm));
  const recommendedSens = Number(
    sensFromCm360(clampedCm, currentDpi, currentGame).toFixed(3)
  );
  const actualDelta = Math.round(((recommendedSens - currentSens) / currentSens) * 100);

  return {
    status,
    currentSens,
    recommendedSens,
    deltaPercent: actualDelta,
    currentCm360,
    recommendedCm360: clampedCm,
    reason,
    crossGame: convertAcrossGames(recommendedSens, currentDpi, currentGame),
  };
}
