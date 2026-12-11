export type GameModeId =
  | 'tile-frenzy'
  | 'large-tiles'
  | 'small-tiles'
  | 'many-targets'
  | 'single-target'
  | 'wide-spread'
  | 'center-return'
  | 'moving-tiles';

export interface ModeDefinition {
  id: GameModeId;
  order: number;
  name: string;
  shortName: string;
  description: string;
  whatItMeasures: string;
  gridSize: number;
  activeTargets: number;
  playAreaSize: number; // world units (arena is 6.2u)
  tileGapFactor: number; // 0.5..0.92 relative to cell size
  minSpawnDistanceCells?: number; // for wide-spread
  centerReturn?: boolean; // SpiderShot alternating center <-> outer
  movingSpeed?: number; // world units/sec for moving-tiles
  defaultDurationSec: number;
}

export const MODE_DEFINITIONS: Record<GameModeId, ModeDefinition> = {
  'tile-frenzy': {
    id: 'tile-frenzy',
    order: 1,
    name: '1. Tile Frenzy Padrão',
    shortName: 'Padrão',
    description: 'Modo clássico 4×4 com 3 alvos simultâneos. Baseline geral de mira.',
    whatItMeasures: 'Velocidade e precisão geral (linha de base)',
    gridSize: 4,
    activeTargets: 3,
    playAreaSize: 4.6,
    tileGapFactor: 0.86,
    defaultDurationSec: 30,
  },
  'large-tiles': {
    id: 'large-tiles',
    order: 2,
    name: '2. Alvos Grandes (Velocidade)',
    shortName: 'Grandes',
    description: 'Grade 3×3 com blocos bem maiores e fáceis de acertar para focar em cadência máxima.',
    whatItMeasures: 'Cadência motora e velocidade bruta de flick (Fitts ID baixo)',
    gridSize: 3,
    activeTargets: 3,
    playAreaSize: 5.4,
    tileGapFactor: 0.9,
    defaultDurationSec: 30,
  },
  'small-tiles': {
    id: 'small-tiles',
    order: 3,
    name: '3. Alvos Pequenos (Micro-Precisão)',
    shortName: 'Pequenos',
    description: 'Grade 6×6 com alvos bem menores exigindo controle fino de pulso e dedos.',
    whatItMeasures: 'Micro-correção, estabilidade pré-clique e controle fino (Fitts ID alto)',
    gridSize: 6,
    activeTargets: 3,
    playAreaSize: 4.6,
    tileGapFactor: 0.72,
    defaultDurationSec: 30,
  },
  'many-targets': {
    id: 'many-targets',
    order: 4,
    name: '4. Alta Densidade (6 Alvos)',
    shortName: '6 Alvos',
    description: '6 alvos simultâneos na grade 5×5 — teste de leitura rápida e encadeamento.',
    whatItMeasures: 'Planejamento de rota, visão periférica e troca em cluster',
    gridSize: 5,
    activeTargets: 6,
    playAreaSize: 4.8,
    tileGapFactor: 0.84,
    defaultDurationSec: 30,
  },
  'single-target': {
    id: 'single-target',
    order: 5,
    name: '5. Alvo Único (Reação Pura)',
    shortName: '1 Alvo',
    description: 'Apenas 1 alvo por vez — o próximo só aparece depois que você acerta o atual.',
    whatItMeasures: 'Tempo de reação visual puro (latência até iniciar movimento)',
    gridSize: 5,
    activeTargets: 1,
    playAreaSize: 4.8,
    tileGapFactor: 0.84,
    defaultDurationSec: 30,
  },
  'wide-spread': {
    id: 'wide-spread',
    order: 6,
    name: '6. Alvos Espalhados (Flicks Longos)',
    shortName: 'Espalhados',
    description: 'Área expandida por toda a parede com alvos sempre distantes entre si.',
    whatItMeasures: 'Flicks de longa amplitude angular, uso do braço e frenagem (overshoot)',
    gridSize: 5,
    activeTargets: 3,
    playAreaSize: 5.85,
    tileGapFactor: 0.78,
    minSpawnDistanceCells: 2.3,
    defaultDurationSec: 30,
  },
  'center-return': {
    id: 'center-return',
    order: 7,
    name: '7. Retorno ao Centro (SpiderShot)',
    shortName: 'Centro-Borda',
    description: 'Alterna sempre entre um alvo no centro e um alvo aleatório nas bordas.',
    whatItMeasures: 'Simetria direcional (esq/dir/cima/baixo) com origem padronizada',
    gridSize: 5,
    activeTargets: 1,
    playAreaSize: 5.4,
    tileGapFactor: 0.8,
    centerReturn: true,
    defaultDurationSec: 30,
  },
  'moving-tiles': {
    id: 'moving-tiles',
    order: 8,
    name: '8. Alvos em Movimento (Strafe)',
    shortName: 'Movimento',
    description: '3 alvos deslizando continuamente pela parede — exige previsão e timing.',
    whatItMeasures: 'Coordenação olho-mão dinâmica, tracking e timing de disparo móvel',
    gridSize: 5,
    activeTargets: 3,
    playAreaSize: 5.3,
    tileGapFactor: 0.82,
    movingSpeed: 1.85,
    defaultDurationSec: 30,
  },
};

export const BATTERY_MODE_ORDER: GameModeId[] = [
  'tile-frenzy',
  'large-tiles',
  'small-tiles',
  'many-targets',
  'single-target',
  'wide-spread',
  'center-return',
  'moving-tiles',
];

export type WeaponId = 'taurus' | 'usp-s' | 'pistol' | 'akm';

export type SensGamePreset = 'cs2' | 'valorant' | 'overwatch';

export const SENS_YAW_BY_GAME: Record<SensGamePreset, number> = {
  cs2: 0.022,
  valorant: 0.07,
  overwatch: 0.0066,
};

export interface WeaponProfile {
  id: WeaponId;
  name: string;
  subtitle: string;
  keybind: string;
  recoilZ: number;
  recoilPitch: number;
  recoilRoll: number;
  fovKick: number;
  crosshairBloomPx: number;
  tracerColor: number;
  flashScale: number;
  ejectBrass: boolean;
}

export const WEAPON_PROFILES: Record<WeaponId, WeaponProfile> = {
  taurus: {
    id: 'taurus',
    name: 'TAURUS PT',
    subtitle: 'Seu modelo 3D • Som real',
    keybind: '1',
    recoilZ: 0.06,
    recoilPitch: 0.165,
    recoilRoll: 0.05,
    fovKick: 0.9,
    crosshairBloomPx: 5,
    tracerColor: 0xffd266,
    flashScale: 1.05,
    ejectBrass: true,
  },
  'usp-s': {
    id: 'usp-s',
    name: 'USP-S / GHOST',
    subtitle: 'Silenciada • Ultra precisa',
    keybind: '2',
    recoilZ: 0.042,
    recoilPitch: 0.11,
    recoilRoll: 0.035,
    fovKick: 0.55,
    crosshairBloomPx: 3.5,
    tracerColor: 0x9be7ff,
    flashScale: 0.55,
    ejectBrass: true,
  },
  pistol: {
    id: 'pistol',
    name: 'PISTOLA TÁTICA',
    subtitle: 'Semi-auto • Estalo seco',
    keybind: '3',
    recoilZ: 0.062,
    recoilPitch: 0.17,
    recoilRoll: 0.055,
    fovKick: 0.9,
    crosshairBloomPx: 5,
    tracerColor: 0xffd266,
    flashScale: 1.0,
    ejectBrass: true,
  },
  akm: {
    id: 'akm',
    name: 'AKM / VANDAL',
    subtitle: 'Rifle FPS c/ mãos • Alto impacto',
    keybind: '4',
    recoilZ: 0.078,
    recoilPitch: 0.14,
    recoilRoll: 0.048,
    fovKick: 1.25,
    crosshairBloomPx: 6.5,
    tracerColor: 0xffaa33,
    flashScale: 1.35,
    ejectBrass: true,
  },
};

export interface ParticipantProfile {
  participantId: string;
  nickname: string;
  age: number;
  isGamer: 'sim' | 'ocasional' | 'nao';
  yearsPlaying: '0' | '<1' | '1-3' | '3-5' | '5-10' | '10+';
  hoursPerWeek: '0' | '1-5' | '5-15' | '15-30' | '30+';
  gameGenres: string[];
  aimTrainerExp: 'nunca' | 'pouco' | 'regular';
  dominantHand: 'destro' | 'canhoto' | 'ambidestro';
  mouseGrip: 'palm' | 'claw' | 'fingertip' | 'nao-sei';
  aimStyle: 'pulso' | 'braco' | 'hibrido' | 'nao-sei';
  mouseType: 'gamer-fio' | 'gamer-sem-fio' | 'escritorio' | 'trackpad';
  mousepadType: 'grande' | 'pequeno' | 'sem-mousepad';
  windowsAccel: 'desativada' | 'ativada' | 'nao-sei';
  monitorHz: '60' | '75' | '120-144' | '165-240+' | 'nao-sei';
  fatigueLevel: 1 | 2 | 3 | 4 | 5;
  caffeineLast4h: boolean;
  notes: string;
  completedAt: string;
}

export interface TrainerSettings {
  mode: GameModeId;
  weapon: WeaponId;
  sensGame: SensGamePreset;
  duration: number;
  gridSize: 4 | 5;
  activeTargets: number;
  sensitivity: number;
  dpi: number;
  fov: number;
  showWeapon: boolean;
  soundEnabled: boolean;
  dynamicCrosshair: boolean;
  crosshairColor: string;
  crosshairSize: number;
  crosshairGap: number;
  crosshairThickness: number;
  crosshairDot: boolean;
}

export const DEFAULT_SETTINGS: TrainerSettings = {
  mode: 'tile-frenzy',
  weapon: 'taurus',
  sensGame: 'cs2',
  duration: 30,
  gridSize: 4,
  activeTargets: 3,
  sensitivity: 1.4,
  dpi: 800,
  fov: 71,
  showWeapon: true,
  soundEnabled: true,
  dynamicCrosshair: true,
  crosshairColor: '#22ff88',
  crosshairSize: 6,
  crosshairGap: 3,
  crosshairThickness: 2,
  crosshairDot: false,
};

export function getDegPerCount(settings: Pick<TrainerSettings, 'sensGame' | 'sensitivity'>): number {
  const yaw = SENS_YAW_BY_GAME[settings.sensGame] ?? 0.022;
  return yaw * Math.max(settings.sensitivity, 0.01);
}

export function getCmPer360(settings: Pick<TrainerSettings, 'sensGame' | 'sensitivity' | 'dpi'>): number {
  const degPerCount = getDegPerCount(settings);
  const countsPer360 = 360 / degPerCount;
  return (countsPer360 / Math.max(settings.dpi, 100)) * 2.54;
}

export interface LiveHudState {
  phase: 'idle' | 'playing' | 'paused' | 'finished';
  mode: GameModeId;
  weapon: WeaponId;
  timeRemaining: number;
  score: number;
  hits: number;
  misses: number;
  accuracy: number;
  killsPerSec: number;
  switchSpeedDegPerSec: number;
  streak: number;
  lastHitFeedback: 'none' | 'hit' | 'bullseye' | 'miss';
  lastHitTimestamp: number;
  lastShotTimestamp: number;
}

export interface MouseSample {
  t: number;
  dx: number;
  dy: number;
  yaw: number;
  pitch: number;
  wallX: number;
  wallY: number;
  speedDegPerSec: number;
}

export type FlickDirection =
  | 'left'
  | 'right'
  | 'up'
  | 'down'
  | 'up-left'
  | 'up-right'
  | 'down-left'
  | 'down-right';

export type QuadrantId = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface ShotEvent {
  id: number;
  t: number;
  hit: boolean;
  targetId?: number;
  gridRow?: number;
  gridCol?: number;
  quadrant: QuadrantId;
  wallX: number;
  wallY: number;
  nearestTargetX: number;
  nearestTargetY: number;
  offsetX: number;
  offsetY: number;
  distanceFromCenterNorm: number;
  clickHoldMs?: number;
  interClickMs?: number;
  preClickSpeedDegPerSec?: number;
  targetLifetimeMs?: number;
  ttkMs?: number;
  reactionLatencyMs?: number;
  ballisticTimeMs?: number;
  microCorrectionMs?: number;
  switchDistanceDeg?: number;
  targetWidthDeg?: number;
  fittsIdBits?: number;
  switchSpeedDegPerSec?: number;
  pathLengthDeg?: number;
  pathEfficiency?: number;
  maxLateralDeviationDeg?: number;
  directionReversals?: number;
  overshot?: boolean;
  undershot?: boolean;
  flickDirection?: FlickDirection;
}

export interface TimeBucket {
  label: string;
  startSec: number;
  endSec: number;
  hits: number;
  misses: number;
  accuracy: number;
  kps: number;
  avgTtkMs: number;
  avgPathEfficiency: number;
}

export interface MissBiasSummary {
  left: number;
  right: number;
  up: number;
  down: number;
  avgOffsetX: number;
  avgOffsetY: number;
  dominantTendency: string;
}

export interface DirectionalSpeedSummary {
  left: number;
  right: number;
  up: number;
  down: number;
  counts: {
    left: number;
    right: number;
    up: number;
    down: number;
  };
}

export interface QuadrantStats {
  hits: number;
  misses: number;
  accuracy: number;
  avgTtkMs: number;
}

export interface EnvironmentInfo {
  screenWidth: number;
  screenHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  devicePixelRatio: number;
  avgFps: number;
  minFps: number;
  userAgent: string;
}

export interface SessionReport {
  id: string;
  timestamp: string;
  mode: GameModeId;
  settings: TrainerSettings;
  environment: EnvironmentInfo;

  // Core combat metrics
  score: number;
  hits: number;
  misses: number;
  totalShots: number;
  accuracy: number;
  killsPerSec: number;
  peakKillsPerSec: number;
  maxStreak: number;

  // Reaction / TTK & Fitts's Law metrics
  avgTtkMs: number;
  medianTtkMs: number;
  minTtkMs: number;
  maxTtkMs: number;
  p90TtkMs: number;
  avgReactionLatencyMs: number;
  avgBallisticTimeMs: number;
  avgTargetLifetimeMs: number;
  avgFittsIdBits: number;
  fittsThroughputBitsPerSec: number;

  // Click mechanics
  avgClickHoldMs: number;
  avgInterClickMs: number;
  avgPreClickSpeedDegPerSec: number;

  // Precision & Miss analysis
  avgCenterOffsetNorm: number;
  bullseyeRate: number;
  missBias: MissBiasSummary;
  quadrants: Record<QuadrantId, QuadrantStats>;

  // Mouse kinematics & control
  avgSwitchSpeedDegPerSec: number;
  avgAngularVelocityDegPerSec: number;
  peakAngularVelocityDegPerSec: number;
  peakAccelerationDegPerSec2: number;
  avgPathEfficiency: number;
  avgLateralDeviationDeg: number;
  avgDirectionReversals: number;
  idleTimePercent: number;
  overshootCount: number;
  overshootRate: number;
  undershootCount: number;
  undershootRate: number;
  avgMicroCorrectionMs: number;
  smoothnessScore: number;
  estimatedPollingRateHz: number;
  totalMouseCounts: number;
  totalMouseDistanceCm: number;
  cmPer360: number;
  horizontalVsVerticalRatio: number;
  directionalSpeed: DirectionalSpeedSummary;

  // Time breakdown & raw data
  buckets: TimeBucket[];
  shots: ShotEvent[];
  pathSamples: MouseSample[];
  insights: string[];
}

export interface StudyBatteryDataset {
  schemaVersion: '2.0';
  datasetId: string;
  startedAt: string;
  completedAt: string;
  participant: ParticipantProfile;
  modeOrder: GameModeId[];
  reports: SessionReport[];
  overallSummary: {
    totalHits: number;
    totalMisses: number;
    overallAccuracy: number;
    avgKps: number;
    avgFittsThroughputBitsPerSec: number;
    avgReactionLatencyMs: number;
    avgPathEfficiency: number;
    avgOvershootRate: number;
    avgUndershootRate: number;
    totalMouseDistanceCm: number;
  };
}
