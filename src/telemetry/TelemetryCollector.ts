import {
  DirectionalSpeedSummary,
  EnvironmentInfo,
  FlickDirection,
  getCmPer360,
  getDegPerCount,
  MissBiasSummary,
  MouseSample,
  QuadrantId,
  QuadrantStats,
  SessionReport,
  ShotEvent,
  TimeBucket,
  TrainerSettings,
} from '../types';

interface SegmentSample {
  t: number;
  dx: number;
  dy: number;
  yaw: number;
  pitch: number;
  wallX: number;
  wallY: number;
  speedDegPerSec: number;
}

export class TelemetryCollector {
  private settings: TrainerSettings;
  private startTime = 0;
  private lastMouseTime = 0;
  private lastSampleStoreTime = 0;
  private lastClickTime = -1;

  private shots: ShotEvent[] = [];
  private pathSamples: MouseSample[] = [];
  private segmentSamples: SegmentSample[] = [];
  private recentSpeedWindow: Array<{ t: number; speed: number }> = [];
  private pollingIntervalsMs: number[] = [];

  private lastKillTime = 0;
  private lastKillYaw = 0;
  private lastKillPitch = 0;
  private lastKillWallX = 0;
  private lastKillWallY = 0;
  private hasFirstKill = false;

  private currentStreak = 0;
  private maxStreak = 0;
  private totalMouseCounts = 0;
  private totalAbsDx = 0;
  private totalAbsDy = 0;
  private peakAngularVelocity = 0;
  private peakAcceleration = 0;
  private velocitySamples: number[] = [];
  private jerkSamples: number[] = [];
  private prevSpeed = 0;
  private activeMoveTimeMs = 0;

  // Pending click hold tracking
  private activeShotForRelease: ShotEvent | null = null;
  private activeShotDownMs = 0;

  // Frame rate telemetry
  private fpsSamples: number[] = [];
  private shotCounter = 0;

  constructor(settings: TrainerSettings) {
    this.settings = { ...settings };
  }

  public reset(settings: TrainerSettings, startTimeMs: number): void {
    this.settings = { ...settings };
    this.startTime = startTimeMs;
    this.lastMouseTime = startTimeMs;
    this.lastSampleStoreTime = -100;
    this.lastClickTime = -1;
    this.shots = [];
    this.pathSamples = [];
    this.segmentSamples = [];
    this.recentSpeedWindow = [];
    this.pollingIntervalsMs = [];
    this.lastKillTime = 0;
    this.lastKillYaw = 0;
    this.lastKillPitch = 0;
    this.lastKillWallX = 0;
    this.lastKillWallY = 0;
    this.hasFirstKill = false;
    this.currentStreak = 0;
    this.maxStreak = 0;
    this.totalMouseCounts = 0;
    this.totalAbsDx = 0;
    this.totalAbsDy = 0;
    this.peakAngularVelocity = 0;
    this.peakAcceleration = 0;
    this.velocitySamples = [];
    this.jerkSamples = [];
    this.prevSpeed = 0;
    this.activeMoveTimeMs = 0;
    this.activeShotForRelease = null;
    this.activeShotDownMs = 0;
    this.fpsSamples = [];
    this.shotCounter = 0;
  }

  public recordFrameDt(dtSec: number): void {
    if (dtSec > 0.001 && dtSec < 0.25) {
      this.fpsSamples.push(1 / dtSec);
    }
  }

  public recordPointerUp(nowMs: number): void {
    if (this.activeShotForRelease && this.activeShotDownMs > 0) {
      const holdMs = Math.max(1, Math.min(800, nowMs - this.activeShotDownMs));
      this.activeShotForRelease.clickHoldMs = Number(holdMs.toFixed(1));
      this.activeShotForRelease = null;
      this.activeShotDownMs = 0;
    }
  }

  public recordMouseMove(
    nowMs: number,
    dx: number,
    dy: number,
    yawDeg: number,
    pitchDeg: number,
    wallX: number,
    wallY: number
  ): void {
    const t = Math.max(0, nowMs - this.startTime);
    const dtMs = nowMs - this.lastMouseTime;

    if (dtMs > 0.15 && dtMs < 50) {
      this.pollingIntervalsMs.push(dtMs);
    }

    const counts = Math.hypot(dx, dy);
    this.totalMouseCounts += counts;
    this.totalAbsDx += Math.abs(dx);
    this.totalAbsDy += Math.abs(dy);

    const degPerCount = getDegPerCount(this.settings);
    const stepDeg = counts * degPerCount;

    const dtSec = Math.max(dtMs / 1000, 0.0005);
    const speedDegPerSec = dtMs < 150 ? stepDeg / dtSec : 0;

    if (speedDegPerSec > 5 && dtMs < 60) {
      this.activeMoveTimeMs += dtMs;
    }

    if (speedDegPerSec > 0 && speedDegPerSec < 3500) {
      if (speedDegPerSec > this.peakAngularVelocity) {
        this.peakAngularVelocity = speedDegPerSec;
      }
      this.velocitySamples.push(speedDegPerSec);
      if (this.prevSpeed > 0 && dtMs < 50) {
        const accel = Math.abs(speedDegPerSec - this.prevSpeed) / dtSec;
        if (accel < 90000) {
          if (accel > this.peakAcceleration) {
            this.peakAcceleration = accel;
          }
          this.jerkSamples.push(accel);
        }
      }
      this.prevSpeed = speedDegPerSec;
    }

    // Keep short 45ms rolling window for pre-click stability measurement
    this.recentSpeedWindow.push({ t, speed: speedDegPerSec });
    while (this.recentSpeedWindow.length > 0 && t - this.recentSpeedWindow[0].t > 45) {
      this.recentSpeedWindow.shift();
    }

    this.segmentSamples.push({
      t,
      dx,
      dy,
      yaw: yawDeg,
      pitch: pitchDeg,
      wallX,
      wallY,
      speedDegPerSec,
    });

    if (t - this.lastSampleStoreTime >= 8) {
      this.pathSamples.push({
        t: Number(t.toFixed(1)),
        dx,
        dy,
        yaw: Number(yawDeg.toFixed(3)),
        pitch: Number(pitchDeg.toFixed(3)),
        wallX: Number(wallX.toFixed(4)),
        wallY: Number(wallY.toFixed(4)),
        speedDegPerSec: Number(speedDegPerSec.toFixed(1)),
      });
      this.lastSampleStoreTime = t;
    }

    this.lastMouseTime = nowMs;
  }

  public recordShot(params: {
    nowMs: number;
    hit: boolean;
    targetId?: number;
    gridRow?: number;
    gridCol?: number;
    targetSpawnTimeMs?: number;
    wallX: number;
    wallY: number;
    nearestTargetX: number;
    nearestTargetY: number;
    tileHalfSizeNorm: number;
    targetWidthDeg: number;
    yawDeg: number;
    pitchDeg: number;
  }): ShotEvent {
    const t = Math.max(0, params.nowMs - this.startTime);
    const offsetX =
      (params.wallX - params.nearestTargetX) / Math.max(params.tileHalfSizeNorm, 0.001);
    const offsetY =
      (params.wallY - params.nearestTargetY) / Math.max(params.tileHalfSizeNorm, 0.001);
    const distanceFromCenterNorm = Math.hypot(offsetX, offsetY);

    const quadrant: QuadrantId =
      params.nearestTargetY >= 0
        ? params.nearestTargetX < 0
          ? 'top-left'
          : 'top-right'
        : params.nearestTargetX < 0
          ? 'bottom-left'
          : 'bottom-right';

    const interClickMs =
      this.lastClickTime >= 0 ? Number((t - this.lastClickTime).toFixed(1)) : undefined;
    this.lastClickTime = t;

    // Pre-click stability (average angular speed during the last ~35ms before clicking)
    const preClickSpeedDegPerSec =
      this.recentSpeedWindow.length > 0
        ? Number(
            (
              this.recentSpeedWindow.reduce((a, b) => a + b.speed, 0) /
              this.recentSpeedWindow.length
            ).toFixed(1)
          )
        : 0;

    const shot: ShotEvent = {
      id: ++this.shotCounter,
      t: Number(t.toFixed(1)),
      hit: params.hit,
      targetId: params.targetId,
      gridRow: params.gridRow,
      gridCol: params.gridCol,
      quadrant,
      wallX: Number(params.wallX.toFixed(4)),
      wallY: Number(params.wallY.toFixed(4)),
      nearestTargetX: Number(params.nearestTargetX.toFixed(4)),
      nearestTargetY: Number(params.nearestTargetY.toFixed(4)),
      offsetX: Number(offsetX.toFixed(3)),
      offsetY: Number(offsetY.toFixed(3)),
      distanceFromCenterNorm: Number(distanceFromCenterNorm.toFixed(3)),
      interClickMs,
      preClickSpeedDegPerSec,
      targetWidthDeg: Number(params.targetWidthDeg.toFixed(2)),
    };

    if (params.targetSpawnTimeMs !== undefined) {
      shot.targetLifetimeMs = Number(
        Math.max(1, params.nowMs - params.targetSpawnTimeMs).toFixed(1)
      );
    }

    // Attach for click-hold duration when pointerup arrives
    this.activeShotForRelease = shot;
    this.activeShotDownMs = params.nowMs;

    if (params.hit) {
      this.currentStreak++;
      if (this.currentStreak > this.maxStreak) {
        this.maxStreak = this.currentStreak;
      }

      const ttkMs = this.hasFirstKill ? t - this.lastKillTime : t;
      shot.ttkMs = Number(Math.max(1, ttkMs).toFixed(1));

      if (this.hasFirstKill) {
        const dYaw = params.yawDeg - this.lastKillYaw;
        const dPitch = params.pitchDeg - this.lastKillPitch;
        const switchDistanceDeg = Math.hypot(dYaw, dPitch);
        shot.switchDistanceDeg = Number(switchDistanceDeg.toFixed(2));
        shot.switchSpeedDegPerSec = Number(
          (switchDistanceDeg / Math.max(ttkMs / 1000, 0.01)).toFixed(1)
        );

        // Fitts's Law Index of Difficulty: ID = log2(D / W + 1)
        const fittsIdBits = Math.log2(
          switchDistanceDeg / Math.max(params.targetWidthDeg, 0.5) + 1
        );
        shot.fittsIdBits = Number(fittsIdBits.toFixed(3));

        const wx = params.nearestTargetX - this.lastKillWallX;
        const wy = params.nearestTargetY - this.lastKillWallY;
        shot.flickDirection = this.classifyDirection(wx, wy);

        const kinematics = this.analyzeFlickSegment(
          this.lastKillTime,
          this.lastKillYaw,
          this.lastKillPitch,
          params.yawDeg,
          params.pitchDeg,
          this.lastKillWallX,
          this.lastKillWallY,
          params.nearestTargetX,
          params.nearestTargetY,
          params.tileHalfSizeNorm,
          switchDistanceDeg
        );
        shot.pathLengthDeg = Number(kinematics.pathLengthDeg.toFixed(2));
        shot.pathEfficiency = Number(kinematics.pathEfficiency.toFixed(3));
        shot.overshot = kinematics.overshot;
        shot.undershot = kinematics.undershot;
        shot.reactionLatencyMs = Number(kinematics.reactionLatencyMs.toFixed(1));
        shot.ballisticTimeMs = Number(kinematics.ballisticTimeMs.toFixed(1));
        shot.microCorrectionMs = Number(kinematics.microCorrectionMs.toFixed(1));
        shot.maxLateralDeviationDeg = Number(
          kinematics.maxLateralDeviationDeg.toFixed(2)
        );
        shot.directionReversals = kinematics.directionReversals;
      }

      this.hasFirstKill = true;
      this.lastKillTime = t;
      this.lastKillYaw = params.yawDeg;
      this.lastKillPitch = params.pitchDeg;
      this.lastKillWallX = params.nearestTargetX;
      this.lastKillWallY = params.nearestTargetY;
      this.segmentSamples = [];
    } else {
      this.currentStreak = 0;
    }

    this.shots.push(shot);
    return shot;
  }

  private classifyDirection(dx: number, dy: number): FlickDirection {
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle >= -22.5 && angle < 22.5) return 'right';
    if (angle >= 22.5 && angle < 67.5) return 'up-right';
    if (angle >= 67.5 && angle < 112.5) return 'up';
    if (angle >= 112.5 && angle < 157.5) return 'up-left';
    if (angle >= 157.5 || angle < -157.5) return 'left';
    if (angle >= -157.5 && angle < -112.5) return 'down-left';
    if (angle >= -112.5 && angle < -67.5) return 'down';
    return 'down-right';
  }

  private analyzeFlickSegment(
    segStartT: number,
    startYaw: number,
    startPitch: number,
    endYaw: number,
    endPitch: number,
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    tileHalfSizeNorm: number,
    idealDistDeg: number
  ): {
    pathLengthDeg: number;
    pathEfficiency: number;
    overshot: boolean;
    undershot: boolean;
    reactionLatencyMs: number;
    ballisticTimeMs: number;
    microCorrectionMs: number;
    maxLateralDeviationDeg: number;
    directionReversals: number;
  } {
    const samples = this.segmentSamples;
    if (samples.length < 2) {
      return {
        pathLengthDeg: idealDistDeg,
        pathEfficiency: 1,
        overshot: false,
        undershot: false,
        reactionLatencyMs: 0,
        ballisticTimeMs: 0,
        microCorrectionMs: 0,
        maxLateralDeviationDeg: 0,
        directionReversals: 0,
      };
    }

    let pathLengthDeg = 0;
    let directionReversals = 0;
    let prevSignX = 0;
    let prevSignY = 0;
    let maxLateralDeviationDeg = 0;
    let firstMoveT = -1;

    const dYawTotal = endYaw - startYaw;
    const dPitchTotal = endPitch - startPitch;
    const angSegLen = Math.hypot(dYawTotal, dPitchTotal);

    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (firstMoveT < 0 && s.speedDegPerSec >= 18) {
        firstMoveT = s.t;
      }

      if (i > 0) {
        const prev = samples[i - 1];
        pathLengthDeg += Math.hypot(s.yaw - prev.yaw, s.pitch - prev.pitch);

        const sx = Math.abs(s.dx) >= 2 ? Math.sign(s.dx) : 0;
        const sy = Math.abs(s.dy) >= 2 ? Math.sign(s.dy) : 0;
        if (sx !== 0 && prevSignX !== 0 && sx !== prevSignX) directionReversals++;
        if (sy !== 0 && prevSignY !== 0 && sy !== prevSignY) directionReversals++;
        if (sx !== 0) prevSignX = sx;
        if (sy !== 0) prevSignY = sy;
      }

      // Perpendicular deviation from ideal straight line in degrees
      if (angSegLen > 0.5) {
        const cross = Math.abs(
          (s.yaw - startYaw) * dPitchTotal - (s.pitch - startPitch) * dYawTotal
        );
        const latDev = cross / angSegLen;
        if (latDev > maxLateralDeviationDeg) maxLateralDeviationDeg = latDev;
      }
    }

    const effectivePath = Math.max(pathLengthDeg, idealDistDeg, 0.001);
    const pathEfficiency = Math.min(1, idealDistDeg / effectivePath);

    const vx = targetX - startX;
    const vy = targetY - startY;
    const segLen = Math.hypot(vx, vy);

    let maxProj = 0;
    let firstEnterNearTime = -1;
    let slowedBeforeTarget = false;
    let peakSpeedSeen = 0;

    if (segLen > tileHalfSizeNorm * 0.6) {
      const ux = vx / segLen;
      const uy = vy / segLen;
      const overshootThreshold = segLen + tileHalfSizeNorm * 0.45;
      const nearZoneRadius = tileHalfSizeNorm * 1.15;

      for (const s of samples) {
        const px = s.wallX - startX;
        const py = s.wallY - startY;
        const proj = px * ux + py * uy;
        if (proj > maxProj) maxProj = proj;

        const distToTarget = Math.hypot(s.wallX - targetX, s.wallY - targetY);
        if (firstEnterNearTime < 0 && distToTarget <= nearZoneRadius) {
          firstEnterNearTime = s.t;
        }

        if (s.speedDegPerSec > peakSpeedSeen) {
          peakSpeedSeen = s.speedDegPerSec;
        }

        if (
          peakSpeedSeen > 45 &&
          proj > segLen * 0.45 &&
          proj < segLen - tileHalfSizeNorm * 0.85 &&
          s.speedDegPerSec < peakSpeedSeen * 0.22
        ) {
          slowedBeforeTarget = true;
        }
      }

      const overshot = maxProj > overshootThreshold;
      const undershot = !overshot && slowedBeforeTarget;
      const lastT = samples[samples.length - 1].t;
      const reactionLatencyMs =
        firstMoveT >= 0 ? Math.max(0, firstMoveT - segStartT) : 0;
      const microCorrectionMs =
        firstEnterNearTime >= 0 ? Math.max(0, lastT - firstEnterNearTime) : 0;
      const ballisticTimeMs = Math.max(
        0,
        lastT - segStartT - reactionLatencyMs - microCorrectionMs
      );

      return {
        pathLengthDeg,
        pathEfficiency,
        overshot,
        undershot,
        reactionLatencyMs,
        ballisticTimeMs,
        microCorrectionMs,
        maxLateralDeviationDeg,
        directionReversals,
      };
    }

    return {
      pathLengthDeg,
      pathEfficiency,
      overshot: false,
      undershot: false,
      reactionLatencyMs: 0,
      ballisticTimeMs: 0,
      microCorrectionMs: 0,
      maxLateralDeviationDeg,
      directionReversals,
    };
  }

  public getLiveSwitchSpeed(): number {
    const recentKills = this.shots
      .filter((s) => s.hit && typeof s.switchSpeedDegPerSec === 'number')
      .slice(-5);
    if (recentKills.length === 0) return 0;
    const sum = recentKills.reduce((acc, s) => acc + (s.switchSpeedDegPerSec || 0), 0);
    return sum / recentKills.length;
  }

  public buildReport(elapsedSeconds: number): SessionReport {
    const durationSec = Math.max(elapsedSeconds, 0.1);
    const hits = this.shots.filter((s) => s.hit);
    const misses = this.shots.filter((s) => !s.hit);
    const totalShots = this.shots.length;
    const accuracy = totalShots > 0 ? (hits.length / totalShots) * 100 : 0;
    const killsPerSec = hits.length / durationSec;

    // TTK stats
    const ttks = hits
      .map((s) => s.ttkMs)
      .filter((v): v is number => typeof v === 'number' && v > 0)
      .sort((a, b) => a - b);

    const avg = (arr: number[]) =>
      arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

    const avgTtkMs = avg(ttks);
    const medianTtkMs = ttks.length > 0 ? this.percentile(ttks, 50) : 0;
    const minTtkMs = ttks.length > 0 ? ttks[0] : 0;
    const maxTtkMs = ttks.length > 0 ? ttks[ttks.length - 1] : 0;
    const p90TtkMs = ttks.length > 0 ? this.percentile(ttks, 90) : 0;

    const switchShots = hits.filter((s) => typeof s.switchSpeedDegPerSec === 'number');
    const avgReactionLatencyMs = avg(
      switchShots.map((s) => s.reactionLatencyMs || 0)
    );
    const avgBallisticTimeMs = avg(switchShots.map((s) => s.ballisticTimeMs || 0));
    const avgTargetLifetimeMs = avg(
      hits
        .map((s) => s.targetLifetimeMs)
        .filter((v): v is number => typeof v === 'number')
    );

    // Fitts's Law Throughput (bits/sec) = avg(ID) / avg(MT_sec)
    const fittsIds = switchShots
      .map((s) => s.fittsIdBits)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const avgFittsIdBits = avg(fittsIds);
    const fittsThroughputBitsPerSec =
      avgTtkMs > 0 && avgFittsIdBits > 0 ? avgFittsIdBits / (avgTtkMs / 1000) : 0;

    // Click mechanics
    const holdValues = this.shots
      .map((s) => s.clickHoldMs)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const interClickValues = this.shots
      .map((s) => s.interClickMs)
      .filter((v): v is number => typeof v === 'number' && v > 0);
    const preClickValues = this.shots
      .map((s) => s.preClickSpeedDegPerSec)
      .filter((v): v is number => typeof v === 'number');

    const avgClickHoldMs = avg(holdValues);
    const avgInterClickMs = avg(interClickValues);
    const avgPreClickSpeedDegPerSec = avg(preClickValues);

    // Precision & Bullseye
    const avgCenterOffsetNorm = avg(hits.map((s) => s.distanceFromCenterNorm));
    const bullseyes = hits.filter((s) => s.distanceFromCenterNorm <= 0.38).length;
    const bullseyeRate = hits.length > 0 ? (bullseyes / hits.length) * 100 : 0;

    const missBias = this.computeMissBias(misses);
    const quadrants = this.computeQuadrants();

    // Switch speed & trajectory
    const avgSwitchSpeedDegPerSec = avg(
      switchShots.map((s) => s.switchSpeedDegPerSec || 0)
    );
    const avgPathEfficiency =
      switchShots.length > 0
        ? avg(switchShots.map((s) => s.pathEfficiency || 0)) * 100
        : 100;
    const avgLateralDeviationDeg = avg(
      switchShots.map((s) => s.maxLateralDeviationDeg || 0)
    );
    const avgDirectionReversals = avg(
      switchShots.map((s) => s.directionReversals || 0)
    );

    const overshootCount = switchShots.filter((s) => s.overshot).length;
    const undershootCount = switchShots.filter((s) => s.undershot).length;
    const overshootRate =
      switchShots.length > 0 ? (overshootCount / switchShots.length) * 100 : 0;
    const undershootRate =
      switchShots.length > 0 ? (undershootCount / switchShots.length) * 100 : 0;
    const avgMicroCorrectionMs = avg(
      switchShots.map((s) => s.microCorrectionMs || 0)
    );

    // Velocity, smoothness & idle time
    const avgAngularVelocityDegPerSec = avg(this.velocitySamples);
    const avgJerk = avg(this.jerkSamples);
    const normalizedJitter = avgJerk / Math.max(avgAngularVelocityDegPerSec * 40, 2000);
    const smoothnessScore = Math.max(
      10,
      Math.min(100, Math.round(100 - normalizedJitter * 38))
    );
    const idleTimePercent = Math.max(
      0,
      Math.min(100, 100 - (this.activeMoveTimeMs / (durationSec * 1000)) * 100)
    );

    // Polling rate estimate
    let estimatedPollingRateHz = 0;
    if (this.pollingIntervalsMs.length > 5) {
      const sorted = [...this.pollingIntervalsMs].sort((a, b) => a - b);
      const p25 = this.percentile(sorted, 25);
      estimatedPollingRateHz = Math.min(8000, Math.round(1000 / Math.max(p25, 0.125)));
    }

    const dpi = Math.max(this.settings.dpi, 100);
    const totalMouseDistanceCm = (this.totalMouseCounts / dpi) * 2.54;
    const cmPer360 = getCmPer360(this.settings);
    const horizontalVsVerticalRatio =
      this.totalAbsDy > 0 ? this.totalAbsDx / this.totalAbsDy : 1;

    const directionalSpeed = this.computeDirectionalSpeed(switchShots);
    const buckets = this.computeBuckets(durationSec);
    const peakKillsPerSec =
      buckets.length > 0 ? Math.max(...buckets.map((b) => b.kps)) : killsPerSec;

    // Environment & FPS
    const sortedFps = [...this.fpsSamples].sort((a, b) => a - b);
    const environment: EnvironmentInfo = {
      screenWidth: window.screen.width,
      screenHeight: window.screen.height,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      devicePixelRatio: Number((window.devicePixelRatio || 1).toFixed(2)),
      avgFps: Math.round(avg(this.fpsSamples)),
      minFps: sortedFps.length > 5 ? Math.round(this.percentile(sortedFps, 5)) : 0,
      userAgent: navigator.userAgent,
    };

    const report: SessionReport = {
      id: `${this.settings.mode}-${Date.now()}`,
      timestamp: new Date().toISOString(),
      mode: this.settings.mode,
      settings: { ...this.settings },
      environment,
      score: hits.length,
      hits: hits.length,
      misses: misses.length,
      totalShots,
      accuracy: Number(accuracy.toFixed(2)),
      killsPerSec: Number(killsPerSec.toFixed(2)),
      peakKillsPerSec: Number(peakKillsPerSec.toFixed(2)),
      maxStreak: this.maxStreak,
      avgTtkMs: Number(avgTtkMs.toFixed(1)),
      medianTtkMs: Number(medianTtkMs.toFixed(1)),
      minTtkMs: Number(minTtkMs.toFixed(1)),
      maxTtkMs: Number(maxTtkMs.toFixed(1)),
      p90TtkMs: Number(p90TtkMs.toFixed(1)),
      avgReactionLatencyMs: Number(avgReactionLatencyMs.toFixed(1)),
      avgBallisticTimeMs: Number(avgBallisticTimeMs.toFixed(1)),
      avgTargetLifetimeMs: Number(avgTargetLifetimeMs.toFixed(1)),
      avgFittsIdBits: Number(avgFittsIdBits.toFixed(2)),
      fittsThroughputBitsPerSec: Number(fittsThroughputBitsPerSec.toFixed(2)),
      avgClickHoldMs: Number(avgClickHoldMs.toFixed(1)),
      avgInterClickMs: Number(avgInterClickMs.toFixed(1)),
      avgPreClickSpeedDegPerSec: Number(avgPreClickSpeedDegPerSec.toFixed(1)),
      avgCenterOffsetNorm: Number(avgCenterOffsetNorm.toFixed(3)),
      bullseyeRate: Number(bullseyeRate.toFixed(1)),
      missBias,
      quadrants,
      avgSwitchSpeedDegPerSec: Number(avgSwitchSpeedDegPerSec.toFixed(1)),
      avgAngularVelocityDegPerSec: Number(avgAngularVelocityDegPerSec.toFixed(1)),
      peakAngularVelocityDegPerSec: Number(this.peakAngularVelocity.toFixed(1)),
      peakAccelerationDegPerSec2: Math.round(this.peakAcceleration),
      avgPathEfficiency: Number(avgPathEfficiency.toFixed(1)),
      avgLateralDeviationDeg: Number(avgLateralDeviationDeg.toFixed(2)),
      avgDirectionReversals: Number(avgDirectionReversals.toFixed(2)),
      idleTimePercent: Number(idleTimePercent.toFixed(1)),
      overshootCount,
      overshootRate: Number(overshootRate.toFixed(1)),
      undershootCount,
      undershootRate: Number(undershootRate.toFixed(1)),
      avgMicroCorrectionMs: Number(avgMicroCorrectionMs.toFixed(1)),
      smoothnessScore,
      estimatedPollingRateHz,
      totalMouseCounts: Math.round(this.totalMouseCounts),
      totalMouseDistanceCm: Number(totalMouseDistanceCm.toFixed(1)),
      cmPer360: Number(cmPer360.toFixed(1)),
      horizontalVsVerticalRatio: Number(horizontalVsVerticalRatio.toFixed(2)),
      directionalSpeed,
      buckets,
      shots: this.shots,
      pathSamples: this.pathSamples,
      insights: [],
    };

    report.insights = this.generateInsights(report);
    return report;
  }

  private computeQuadrants(): Record<QuadrantId, QuadrantStats> {
    const keys: QuadrantId[] = ['top-left', 'top-right', 'bottom-left', 'bottom-right'];
    const result = {} as Record<QuadrantId, QuadrantStats>;
    for (const q of keys) {
      const qs = this.shots.filter((s) => s.quadrant === q);
      const qHits = qs.filter((s) => s.hit);
      const qMisses = qs.length - qHits.length;
      const ttks = qHits
        .map((s) => s.ttkMs)
        .filter((v): v is number => typeof v === 'number');
      result[q] = {
        hits: qHits.length,
        misses: qMisses,
        accuracy: qs.length > 0 ? Number(((qHits.length / qs.length) * 100).toFixed(1)) : 0,
        avgTtkMs:
          ttks.length > 0
            ? Number((ttks.reduce((a, b) => a + b, 0) / ttks.length).toFixed(0))
            : 0,
      };
    }
    return result;
  }

  private computeMissBias(misses: ShotEvent[]): MissBiasSummary {
    let left = 0;
    let right = 0;
    let up = 0;
    let down = 0;
    let sumX = 0;
    let sumY = 0;

    for (const m of misses) {
      sumX += m.offsetX;
      sumY += m.offsetY;
      if (Math.abs(m.offsetX) >= Math.abs(m.offsetY)) {
        if (m.offsetX < 0) left++;
        else right++;
      } else {
        if (m.offsetY > 0) up++;
        else down++;
      }
    }

    const n = misses.length;
    const avgOffsetX = n > 0 ? sumX / n : 0;
    const avgOffsetY = n > 0 ? sumY / n : 0;

    let dominantTendency = 'Equilibrado (sem viés claro)';
    if (n >= 3) {
      const entries = [
        { label: 'à esquerda do alvo', val: left },
        { label: 'à direita do alvo', val: right },
        { label: 'acima do alvo', val: up },
        { label: 'abaixo do alvo', val: down },
      ].sort((a, b) => b.val - a.val);

      if (entries[0].val >= n * 0.4) {
        dominantTendency = `Tendência a errar ${entries[0].label} (${Math.round(
          (entries[0].val / n) * 100
        )}%)`;
      }
    } else if (n === 0) {
      dominantTendency = 'Zero erros na rodada!';
    }

    return {
      left,
      right,
      up,
      down,
      avgOffsetX: Number(avgOffsetX.toFixed(2)),
      avgOffsetY: Number(avgOffsetY.toFixed(2)),
      dominantTendency,
    };
  }

  private computeDirectionalSpeed(switchShots: ShotEvent[]): DirectionalSpeedSummary {
    const sums = { left: 0, right: 0, up: 0, down: 0 };
    const counts = { left: 0, right: 0, up: 0, down: 0 };

    for (const s of switchShots) {
      const spd = s.switchSpeedDegPerSec || 0;
      const dir = s.flickDirection;
      if (!dir || spd <= 0) continue;
      if (dir.includes('left')) {
        sums.left += spd;
        counts.left++;
      }
      if (dir.includes('right')) {
        sums.right += spd;
        counts.right++;
      }
      if (dir.includes('up')) {
        sums.up += spd;
        counts.up++;
      }
      if (dir.includes('down')) {
        sums.down += spd;
        counts.down++;
      }
    }

    return {
      left: counts.left > 0 ? Number((sums.left / counts.left).toFixed(1)) : 0,
      right: counts.right > 0 ? Number((sums.right / counts.right).toFixed(1)) : 0,
      up: counts.up > 0 ? Number((sums.up / counts.up).toFixed(1)) : 0,
      down: counts.down > 0 ? Number((sums.down / counts.down).toFixed(1)) : 0,
      counts,
    };
  }

  private computeBuckets(durationSec: number): TimeBucket[] {
    const step = 5;
    const numBuckets = Math.max(1, Math.ceil(durationSec / step));
    const buckets: TimeBucket[] = [];

    for (let i = 0; i < numBuckets; i++) {
      const startSec = i * step;
      const endSec = Math.min(durationSec, (i + 1) * step);
      const bucketLen = Math.max(endSec - startSec, 0.1);
      const inBucket = this.shots.filter(
        (s) => s.t >= startSec * 1000 && s.t < endSec * 1000
      );
      const hits = inBucket.filter((s) => s.hit);
      const misses = inBucket.filter((s) => !s.hit);
      const accuracy = inBucket.length > 0 ? (hits.length / inBucket.length) * 100 : 0;
      const ttks = hits
        .map((s) => s.ttkMs)
        .filter((v): v is number => typeof v === 'number');
      const avgTtkMs = ttks.length > 0 ? ttks.reduce((a, b) => a + b, 0) / ttks.length : 0;
      const effs = hits
        .map((s) => s.pathEfficiency)
        .filter((v): v is number => typeof v === 'number');
      const avgPathEfficiency =
        effs.length > 0 ? (effs.reduce((a, b) => a + b, 0) / effs.length) * 100 : 100;

      buckets.push({
        label: `${startSec}-${Math.round(endSec)}s`,
        startSec,
        endSec,
        hits: hits.length,
        misses: misses.length,
        accuracy: Number(accuracy.toFixed(1)),
        kps: Number((hits.length / bucketLen).toFixed(2)),
        avgTtkMs: Number(avgTtkMs.toFixed(0)),
        avgPathEfficiency: Number(avgPathEfficiency.toFixed(1)),
      });
    }

    return buckets;
  }

  private generateInsights(r: SessionReport): string[] {
    const insights: string[] = [];
    if (r.hits < 3) {
      insights.push('Faça mais disparos na rodada para gerar diagnósticos detalhados de mira.');
      return insights;
    }

    insights.push(
      `Throughput pela Lei de Fitts: ${r.fittsThroughputBitsPerSec} bits/s (ID médio ${r.avgFittsIdBits} bits) • Reação: ${r.avgReactionLatencyMs}ms + Movimento: ${r.avgBallisticTimeMs}ms + Micro-correção: ${r.avgMicroCorrectionMs}ms.`
    );

    if (r.overshootRate >= 25) {
      insights.push(
        `Alto índice de overshoot (${r.overshootRate}%): sua mira frequentemente passa do alvo antes do clique.`
      );
    } else if (r.undershootRate >= 25) {
      insights.push(
        `Tendência a undershoot (${r.undershootRate}%): sua mira freia antes do alvo e exige micro-correção extra.`
      );
    } else {
      insights.push(
        `Bom controle de parada: overshoot (${r.overshootRate}%) e undershoot (${r.undershootRate}%) equilibrados.`
      );
    }

    if (r.avgPreClickSpeedDegPerSec > 45) {
      insights.push(
        `Estilo "sweep/timing click": você costuma clicar ainda em movimento (${r.avgPreClickSpeedDegPerSec}°/s nos últimos 35ms pré-clique).`
      );
    } else {
      insights.push(
        `Estilo "stop-and-click": você estabiliza bem o mouse antes de disparar (${r.avgPreClickSpeedDegPerSec}°/s pré-clique).`
      );
    }

    return insights;
  }

  private percentile(sorted: number[], p: number): number {
    if (sorted.length === 0) return 0;
    const idx = (p / 100) * (sorted.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }
}
