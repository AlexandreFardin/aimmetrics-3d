import * as THREE from 'three';
import {
  getDegPerCount,
  LiveHudState,
  MODE_DEFINITIONS,
  ModeDefinition,
  SessionReport,
  TrainerSettings,
  WeaponId,
} from '../types';
import { TelemetryCollector } from '../telemetry/TelemetryCollector';
import { AudioSynth } from './AudioSynth';
import { WeaponSystem } from './WeaponSystem';

const WALL_Z = -8.4;
const ARENA_SIZE = 6.2; // square wall width & height in world units
const PLAY_AREA_SIZE = 4.6; // active tile grid area inside the arena wall

interface ActiveTile {
  id: number;
  row: number;
  col: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  wallX: number; // normalized [-1, 1] relative to ARENA_SIZE/2
  wallY: number;
  vx: number; // world units/sec (for moving-tiles mode)
  vy: number;
  spawnTime: number;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface ImpactEffect {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  growSpeed: number;
}

export interface AimEngineCallbacks {
  onHudUpdate: (hud: LiveHudState) => void;
  onSessionComplete: (report: SessionReport) => void;
  onPointerLockChange: (locked: boolean) => void;
  onWeaponChange: (weapon: WeaponId) => void;
}

export class AimEngine {
  private container: HTMLElement;
  private callbacks: AimEngineCallbacks;
  private settings: TrainerSettings;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private raycaster = new THREE.Raycaster();
  private wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -WALL_Z);

  private telemetry: TelemetryCollector;
  private audio = new AudioSynth();
  private weapons: WeaponSystem;

  // Camera orientation in degrees
  private yawDeg = 0;
  private pitchDeg = 0;
  private lastAppliedFov = 71;
  private pointerLockAcquiredAt = 0;

  // Game state
  private phase: LiveHudState['phase'] = 'idle';
  private roundStartTime = 0;
  private elapsedPausedMs = 0;
  private pauseStartTime = 0;
  private score = 0;
  private hits = 0;
  private misses = 0;
  private streak = 0;
  private lastHitFeedback: LiveHudState['lastHitFeedback'] = 'none';
  private lastHitTimestamp = 0;
  private lastShotTimestamp = 0;

  // Tiles & shared geometries/materials (zero-stutter respawn)
  private tileGroup = new THREE.Group();
  private activeTiles: ActiveTile[] = [];
  private nextTileId = 1;
  private centerReturnNextIsCenter = true;
  private tileGridTexture: THREE.CanvasTexture;
  private sharedTileBoxGeo!: THREE.BoxGeometry;
  private sharedTileEdgesGeo!: THREE.EdgesGeometry;
  private sharedTileCoreGeo!: THREE.BoxGeometry;
  private sharedTileBoxMat!: THREE.MeshStandardMaterial;
  private sharedTileCoreMat = new THREE.MeshBasicMaterial({ color: 0xffdd55 });
  private sharedTileEdgeMat = new THREE.LineBasicMaterial({ color: 0xffbb44 });

  // Impact & shatter effects (shared materials to avoid GC/shader stutters)
  private particles: BurstParticle[] = [];
  private impacts: ImpactEffect[] = [];
  private particleGeo = new THREE.BoxGeometry(0.085, 0.085, 0.085);
  private sparkGeo = new THREE.BoxGeometry(0.035, 0.035, 0.14);
  private ringGeo = new THREE.RingGeometry(0.14, 0.23, 24);
  private missDotGeo = new THREE.CircleGeometry(0.055, 14);
  private missScorchGeo = new THREE.CircleGeometry(0.11, 14);
  private hitParticleMat = new THREE.MeshBasicMaterial({ color: 0xff9b2e });
  private bullseyeParticleMat = new THREE.MeshBasicMaterial({ color: 0x44ff99 });
  private sparkMat = new THREE.MeshBasicMaterial({ color: 0xfff0b3 });
  private missScorchMat = new THREE.MeshBasicMaterial({
    color: 0x101520,
    transparent: true,
    opacity: 0.65,
  });
  private missDotMat = new THREE.MeshBasicMaterial({ color: 0xff6b82 });
  private hitRingMat = new THREE.MeshBasicMaterial({
    color: 0xffcc55,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private bullseyeRingMat = new THREE.MeshBasicMaterial({
    color: 0x22ff88,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Loop & timing
  private rafId = 0;
  private lastFrameTime = performance.now();
  private lastHudPushTime = 0;
  private disposed = false;

  constructor(
    container: HTMLElement,
    settings: TrainerSettings,
    callbacks: AimEngineCallbacks
  ) {
    this.container = container;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.telemetry = new TelemetryCollector(this.settings);
    this.audio.setEnabled(this.settings.soundEnabled);

    // Renderer (capped DPR at 1.5 for rock-solid high FPS on all GPUs)
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.48;
    container.appendChild(this.renderer.domElement);

    // Scene & Camera (bright studio-lit range)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1b2334);
    this.scene.fog = new THREE.Fog(0x1b2334, 15, 32);

    const aspect = container.clientWidth / Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, aspect, 0.03, 50);
    this.camera.rotation.order = 'YXZ';
    this.lastAppliedFov = this.settings.fov;
    this.scene.add(this.camera);

    // Dedicated GLB Weapon & Ballistics System
    this.weapons = new WeaponSystem(
      this.scene,
      this.camera,
      this.settings.weapon,
      this.settings.showWeapon
    );

    this.tileGridTexture = this.createTileGridTexture();
    this.sharedTileBoxMat = new THREE.MeshStandardMaterial({
      map: this.tileGridTexture,
      color: 0xff8224,
      emissive: 0xe65100,
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0.88,
      roughness: 0.22,
      metalness: 0.1,
    });
    this.rebuildTileGeometries();

    this.scene.add(this.tileGroup);

    this.buildArena();
    this.spawnInitialTiles();
    this.bindEvents();
    this.pushHudState();

    this.lastFrameTime = performance.now();
    this.animate();
  }

  private rebuildTileGeometries(): void {
    this.sharedTileBoxGeo?.dispose();
    this.sharedTileEdgesGeo?.dispose();
    this.sharedTileCoreGeo?.dispose();

    const tileSize = this.getTileWorldSize();
    const depth = tileSize * 0.24;
    this.sharedTileBoxGeo = new THREE.BoxGeometry(tileSize, tileSize, depth);
    this.sharedTileEdgesGeo = new THREE.EdgesGeometry(this.sharedTileBoxGeo);
    const coreSize = tileSize * 0.17;
    this.sharedTileCoreGeo = new THREE.BoxGeometry(coreSize, coreSize, depth * 0.65);
  }

  public updateSettings(next: TrainerSettings): void {
    const modeOrGridChanged =
      next.mode !== this.settings.mode ||
      next.gridSize !== this.settings.gridSize ||
      next.activeTargets !== this.settings.activeTargets;
    const weaponChanged = next.weapon !== this.settings.weapon;

    this.settings = { ...next };
    this.audio.setEnabled(next.soundEnabled);
    this.weapons.setVisible(next.showWeapon);

    if (weaponChanged) {
      this.weapons.setWeapon(next.weapon, true);
    }

    if (modeOrGridChanged) {
      this.rebuildTileGeometries();
      if (this.phase === 'idle') {
        this.clearTiles();
        this.spawnInitialTiles();
      }
    }
    this.pushHudState();
  }

  public switchWeapon(weapon: WeaponId): void {
    if (this.settings.weapon === weapon) return;
    this.settings = { ...this.settings, weapon };
    this.weapons.setWeapon(weapon, true);
    this.audio.playEquip();
    this.callbacks.onWeaponChange(weapon);
    this.pushHudState();
  }

  public startRound(): void {
    this.yawDeg = 0;
    this.pitchDeg = 0;
    this.applyCameraRotation();

    this.score = 0;
    this.hits = 0;
    this.misses = 0;
    this.streak = 0;
    this.lastHitFeedback = 'none';
    this.elapsedPausedMs = 0;
    this.centerReturnNextIsCenter = true;

    this.rebuildTileGeometries();
    this.clearTiles();
    this.spawnInitialTiles();

    const now = performance.now();
    this.roundStartTime = now;
    this.telemetry.reset(this.settings, now);
    this.phase = 'playing';

    this.weapons.triggerEquipAnimation();
    this.audio.playEquip();
    this.requestPointerLock();
    this.pushHudState();
  }

  public resumeRound(): void {
    if (this.phase === 'paused') {
      this.elapsedPausedMs += performance.now() - this.pauseStartTime;
      this.phase = 'playing';
      this.requestPointerLock();
      this.pushHudState();
    }
  }

  public quickRestart(): void {
    this.startRound();
  }

  public requestPointerLock(): void {
    const canvas = this.renderer.domElement;
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        // Call synchronously inside user gesture so Chrome/Edge never rejects lock
        const res = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Ignore browser pointer lock rejection
      }
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.unbindEvents();
    this.exitPointerLock();
    this.weapons.dispose();
    this.tileGridTexture.dispose();
    this.sharedTileBoxGeo?.dispose();
    this.sharedTileEdgesGeo?.dispose();
    this.sharedTileCoreGeo?.dispose();
    this.sharedTileBoxMat?.dispose();
    this.sharedTileCoreMat.dispose();
    this.sharedTileEdgeMat.dispose();
    this.particleGeo.dispose();
    this.sparkGeo.dispose();
    this.ringGeo.dispose();
    this.missDotGeo.dispose();
    this.missScorchGeo.dispose();
    this.hitParticleMat.dispose();
    this.bullseyeParticleMat.dispose();
    this.sparkMat.dispose();
    this.missScorchMat.dispose();
    this.missDotMat.dispose();
    this.hitRingMat.dispose();
    this.bullseyeRingMat.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }

  private buildArena(): void {
    // Bright studio-style lighting (also lights GLB weapon PBR textures cleanly!)
    const hemi = new THREE.HemisphereLight(0xf2f7ff, 0x4e6080, 1.45);
    this.scene.add(hemi);

    const ambient = new THREE.AmbientLight(0xc2d6f5, 0.8);
    this.scene.add(ambient);

    const topLight = new THREE.DirectionalLight(0xffffff, 1.4);
    topLight.position.set(1, 7, 4);
    this.scene.add(topLight);

    const viewmodelKeyLight = new THREE.DirectionalLight(0xeef5ff, 0.95);
    viewmodelKeyLight.position.set(-2.5, 2.5, 5);
    this.scene.add(viewmodelKeyLight);

    const arenaGlow = new THREE.PointLight(0xd9ecff, 3.6, 22, 1.15);
    arenaGlow.position.set(0, 0.4, WALL_Z + 3.2);
    this.scene.add(arenaGlow);

    // Back arena checkered wall with recessed emblem
    const wallTex = this.createArenaWallTexture();
    const wallMat = new THREE.MeshStandardMaterial({
      map: wallTex,
      roughness: 0.62,
      metalness: 0.18,
    });
    const backWall = new THREE.Mesh(
      new THREE.PlaneGeometry(ARENA_SIZE, ARENA_SIZE),
      wallMat
    );
    backWall.position.set(0, 0, WALL_Z);
    this.scene.add(backWall);

    // Recessed bevel frame around the square arena
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x414f69,
      roughness: 0.48,
      metalness: 0.35,
    });
    const half = ARENA_SIZE / 2;
    const frameDepth = 1.2;
    const frameThick = 0.55;

    const topBevel = new THREE.Mesh(
      new THREE.BoxGeometry(ARENA_SIZE + frameThick * 2, frameThick, frameDepth),
      frameMat
    );
    topBevel.position.set(0, half + frameThick / 2, WALL_Z + frameDepth / 2 - 0.05);
    this.scene.add(topBevel);

    const bottomBevel = topBevel.clone();
    bottomBevel.position.y = -(half + frameThick / 2);
    this.scene.add(bottomBevel);

    const leftBevel = new THREE.Mesh(
      new THREE.BoxGeometry(frameThick, ARENA_SIZE, frameDepth),
      frameMat
    );
    leftBevel.position.set(-(half + frameThick / 2), 0, WALL_Z + frameDepth / 2 - 0.05);
    this.scene.add(leftBevel);

    const rightBevel = leftBevel.clone();
    rightBevel.position.x = half + frameThick / 2;
    this.scene.add(rightBevel);

    // Glowing white/cyan corner light brackets
    const lightMat = new THREE.MeshBasicMaterial({ color: 0xf4fbff });
    const barLen = 1.25;
    const barThick = 0.095;
    const zLight = WALL_Z + 0.58;
    const offset = half + 0.06;

    const corners = [
      { sx: -1, sy: 1 },
      { sx: 1, sy: 1 },
      { sx: -1, sy: -1 },
      { sx: 1, sy: -1 },
    ];
    for (const c of corners) {
      const hBar = new THREE.Mesh(
        new THREE.BoxGeometry(barLen, barThick, 0.06),
        lightMat
      );
      hBar.position.set(c.sx * (offset - barLen / 2 + 0.04), c.sy * offset, zLight);
      this.scene.add(hBar);

      const vBar = new THREE.Mesh(
        new THREE.BoxGeometry(barThick, barLen, 0.06),
        lightMat
      );
      vBar.position.set(c.sx * offset, c.sy * (offset - barLen / 2 + 0.04), zLight);
      this.scene.add(vBar);
    }

    // Outer sci-fi metallic chamber panels
    const panelTex = this.createChamberPanelTexture();
    const chamberMat = new THREE.MeshStandardMaterial({
      map: panelTex,
      color: 0x5c6d8a,
      roughness: 0.55,
      metalness: 0.3,
      side: THREE.DoubleSide,
    });

    const roomW = 14;
    const roomH = 9.5;
    const roomD = 14;

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(roomD, roomH), chamberMat);
    leftWall.position.set(-roomW / 2, 0, WALL_Z + roomD / 2);
    leftWall.rotation.y = Math.PI / 2;
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(roomD, roomH), chamberMat);
    rightWall.position.set(roomW / 2, 0, WALL_Z + roomD / 2);
    rightWall.rotation.y = -Math.PI / 2;
    this.scene.add(rightWall);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), chamberMat);
    floor.position.set(0, -roomH / 2 + 1.0, WALL_Z + roomD / 2);
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(roomW, roomD), chamberMat);
    ceiling.position.set(0, roomH / 2 - 1.0, WALL_Z + roomD / 2);
    ceiling.rotation.x = Math.PI / 2;
    this.scene.add(ceiling);

    // Overhead studio light strips
    const ceilingStripMat = new THREE.MeshBasicMaterial({ color: 0xeef7ff });
    for (const sx of [-2.4, 2.4]) {
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.06, 7.5),
        ceilingStripMat
      );
      strip.position.set(sx, roomH / 2 - 1.05, WALL_Z + 4.5);
      this.scene.add(strip);
    }

    // Side surround walls flanking the recessed arena
    const sideBackMat = new THREE.MeshStandardMaterial({
      map: panelTex,
      color: 0x4c5b75,
      roughness: 0.52,
      metalness: 0.28,
    });
    const flankW = (roomW - ARENA_SIZE) / 2;
    const leftFlank = new THREE.Mesh(
      new THREE.PlaneGeometry(flankW, roomH),
      sideBackMat
    );
    leftFlank.position.set(-(half + flankW / 2), 0, WALL_Z + 0.55);
    this.scene.add(leftFlank);

    const rightFlank = leftFlank.clone();
    rightFlank.position.x = half + flankW / 2;
    this.scene.add(rightFlank);
  }

  private createArenaWallTexture(): THREE.CanvasTexture {
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cells = 12;
    const cellPx = size / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#374258' : '#43506a';
        ctx.fillRect(c * cellPx, r * cellPx, cellPx, cellPx);
      }
    }

    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.strokeStyle = 'rgba(26, 34, 48, 0.42)';
    ctx.lineWidth = 26;
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const grad = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.34,
      size / 2,
      size / 2,
      size * 0.76
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(12, 18, 30, 0.35)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createChamberPanelTexture(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#53627d';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#333f54';
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, size - 6, size - 6);
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(size / 2, size);
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createTileGridTexture(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = 'rgba(205, 70, 8, 0.62)';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = 'rgba(255, 165, 60, 0.8)';
    ctx.lineWidth = 3;
    const step = size / 4;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(i * step, 0);
      ctx.lineTo(i * step, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i * step);
      ctx.lineTo(size, i * step);
      ctx.stroke();
    }

    ctx.strokeStyle = '#ffbb44';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private getModeDef(): ModeDefinition {
    return MODE_DEFINITIONS[this.settings.mode] || MODE_DEFINITIONS['tile-frenzy'];
  }

  private getEffectiveGridSize(): number {
    const def = this.getModeDef();
    return def.id === 'tile-frenzy' ? this.settings.gridSize : def.gridSize;
  }

  private getEffectivePlayArea(): number {
    return this.getModeDef().playAreaSize;
  }

  private getTileWorldSize(): number {
    const def = this.getModeDef();
    const n = this.getEffectiveGridSize();
    return (def.playAreaSize / n) * def.tileGapFactor;
  }

  private getCellCenter(row: number, col: number): { x: number; y: number } {
    const n = this.getEffectiveGridSize();
    const area = this.getEffectivePlayArea();
    const cellSpan = area / n;
    const x = -area / 2 + (col + 0.5) * cellSpan;
    const y = area / 2 - (row + 0.5) * cellSpan;
    return { x, y };
  }

  private clearTiles(): void {
    for (const tile of this.activeTiles) {
      this.tileGroup.remove(tile.group);
    }
    this.activeTiles = [];
  }

  private spawnInitialTiles(): void {
    const def = this.getModeDef();
    const n = this.getEffectiveGridSize();
    const count = Math.min(def.activeTargets, n * n - 1);
    for (let i = 0; i < count; i++) {
      this.spawnOneTile();
    }
  }

  private spawnOneTile(excludeRow?: number, excludeCol?: number): void {
    const def = this.getModeDef();
    const n = this.getEffectiveGridSize();
    const occupied = new Set(this.activeTiles.map((t) => `${t.row},${t.col}`));
    if (excludeRow !== undefined && excludeCol !== undefined) {
      occupied.add(`${excludeRow},${excludeCol}`);
    }

    let pick: { row: number; col: number } | null = null;

    if (def.centerReturn) {
      const center = Math.floor(n / 2);
      if (this.centerReturnNextIsCenter) {
        pick = { row: center, col: center };
      } else {
        const ring: Array<{ row: number; col: number }> = [];
        for (let r = 0; r < n; r++) {
          for (let c = 0; c < n; c++) {
            const isEdge = r === 0 || r === n - 1 || c === 0 || c === n - 1;
            if (isEdge && !occupied.has(`${r},${c}`)) {
              ring.push({ row: r, col: c });
            }
          }
        }
        if (ring.length > 0) {
          pick = ring[Math.floor(Math.random() * ring.length)];
        }
      }
      this.centerReturnNextIsCenter = !this.centerReturnNextIsCenter;
    }

    if (!pick) {
      const candidates: Array<{ row: number; col: number }> = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (!occupied.has(`${r},${c}`)) {
            candidates.push({ row: r, col: c });
          }
        }
      }
      if (candidates.length === 0) return;

      // For wide-spread mode, enforce minimum distance from active tiles & last killed tile
      if (def.minSpawnDistanceCells && def.minSpawnDistanceCells > 0) {
        const refPoints = this.activeTiles.map((t) => ({ row: t.row, col: t.col }));
        if (excludeRow !== undefined && excludeCol !== undefined) {
          refPoints.push({ row: excludeRow, col: excludeCol });
        }
        const farCandidates = candidates.filter((cand) =>
          refPoints.every(
            (ref) =>
              Math.hypot(cand.row - ref.row, cand.col - ref.col) >=
              def.minSpawnDistanceCells!
          )
        );
        const pool = farCandidates.length > 0 ? farCandidates : candidates;
        pick = pool[Math.floor(Math.random() * pool.length)];
      } else {
        pick = candidates[Math.floor(Math.random() * candidates.length)];
      }
    }

    const { x, y } = this.getCellCenter(pick.row, pick.col);
    const depth = this.getTileWorldSize() * 0.24;

    const group = new THREE.Group();
    group.position.set(x, y, WALL_Z + depth / 2 + 0.02);

    const hitMesh = new THREE.Mesh(this.sharedTileBoxGeo, this.sharedTileBoxMat);
    const id = this.nextTileId++;
    hitMesh.userData = { tileId: id };
    group.add(hitMesh);

    const coreMesh = new THREE.Mesh(this.sharedTileCoreGeo, this.sharedTileCoreMat);
    coreMesh.position.z = depth * 0.25;
    group.add(coreMesh);

    const edges = new THREE.LineSegments(this.sharedTileEdgesGeo, this.sharedTileEdgeMat);
    group.add(edges);

    group.scale.setScalar(0.35);
    this.tileGroup.add(group);

    let vx = 0;
    let vy = 0;
    if (def.movingSpeed && def.movingSpeed > 0) {
      const dirX = Math.random() > 0.5 ? 1 : -1;
      const dirY = Math.random() > 0.5 ? 1 : -1;
      vx = dirX * def.movingSpeed * (0.75 + Math.random() * 0.45);
      vy = dirY * def.movingSpeed * (0.35 + Math.random() * 0.45);
    }

    this.activeTiles.push({
      id,
      row: pick.row,
      col: pick.col,
      group,
      hitMesh,
      wallX: x / (ARENA_SIZE / 2),
      wallY: y / (ARENA_SIZE / 2),
      vx,
      vy,
      spawnTime: performance.now(),
    });
  }

  private spawnHitShockwave(pos: THREE.Vector3, bullseye: boolean): void {
    const mat = bullseye ? this.bullseyeRingMat : this.hitRingMat;
    const mesh = new THREE.Mesh(this.ringGeo, mat);
    mesh.position.set(pos.x, pos.y, WALL_Z + 0.16);
    this.scene.add(mesh);
    this.impacts.push({
      mesh,
      mat,
      life: 0,
      maxLife: 0.14,
      growSpeed: 10.5,
    });
  }

  private spawnMissMark(pos: THREE.Vector3): void {
    const scorch = new THREE.Mesh(this.missScorchGeo, this.missScorchMat);
    scorch.position.set(pos.x, pos.y, WALL_Z + 0.03);
    this.scene.add(scorch);
    this.impacts.push({
      mesh: scorch,
      mat: this.missScorchMat,
      life: 0,
      maxLife: 1.1,
      growSpeed: 0,
    });

    const dot = new THREE.Mesh(this.missDotGeo, this.missDotMat);
    dot.position.set(pos.x, pos.y, WALL_Z + 0.045);
    this.scene.add(dot);
    this.impacts.push({
      mesh: dot,
      mat: this.missDotMat,
      life: 0,
      maxLife: 0.28,
      growSpeed: 0.5,
    });

    for (let i = 0; i < 3; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, this.sparkMat);
      mesh.position.set(pos.x, pos.y, WALL_Z + 0.06);
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 3.8,
        (Math.random() - 0.5) * 3.8,
        1.8 + Math.random() * 2.2
      );
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        velocity,
        rotVel: new THREE.Vector3(10, 10, 10),
        life: 0,
        maxLife: 0.15,
      });
    }
  }

  private spawnHitBurst(pos: THREE.Vector3, bullseye: boolean): void {
    const baseMat = bullseye ? this.bullseyeParticleMat : this.hitParticleMat;
    for (let i = 0; i < 7; i++) {
      const isSpark = i >= 5;
      const mesh = new THREE.Mesh(
        isSpark ? this.sparkGeo : this.particleGeo,
        isSpark ? this.sparkMat : baseMat
      );
      mesh.position.copy(pos);
      const velocity = new THREE.Vector3(
        (Math.random() - 0.5) * 6.2,
        (Math.random() - 0.5) * 6.2,
        Math.random() * 3.2 + 0.8
      );
      const rotVel = new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 14
      );
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        velocity,
        rotVel,
        life: 0,
        maxLife: 0.19 + Math.random() * 0.09,
      });
    }
  }

  /** Zero-allocation fast trig aim point on the arena wall (used at 1000Hz in mousemove) */
  private getWallAimPointFast(): { wallX: number; wallY: number } {
    const yawRad = THREE.MathUtils.degToRad(this.yawDeg);
    const pitchRad = THREE.MathUtils.degToRad(this.pitchDeg);
    const dist = Math.abs(WALL_Z);
    const cosYaw = Math.max(Math.cos(yawRad), 0.15);
    const wx = -Math.tan(yawRad) * dist;
    const wy = (Math.tan(pitchRad) * dist) / cosYaw;
    return {
      wallX: wx / (ARENA_SIZE / 2),
      wallY: wy / (ARENA_SIZE / 2),
    };
  }

  private getWallAimPoint(): { wallX: number; wallY: number; worldPoint: THREE.Vector3 } {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const hit = new THREE.Vector3();
    const ok = this.raycaster.ray.intersectPlane(this.wallPlane, hit);
    if (!ok) return { wallX: 0, wallY: 0, worldPoint: new THREE.Vector3(0, 0, WALL_Z) };
    return {
      wallX: hit.x / (ARENA_SIZE / 2),
      wallY: hit.y / (ARENA_SIZE / 2),
      worldPoint: hit,
    };
  }

  private applyCameraRotation(): void {
    this.camera.rotation.y = THREE.MathUtils.degToRad(this.yawDeg);
    this.camera.rotation.x = THREE.MathUtils.degToRad(this.pitchDeg);
  }

  private handleMouseMove = (e: MouseEvent): void => {
    if (document.pointerLockElement !== this.renderer.domElement) return;
    if (this.phase !== 'playing') return;

    const now = performance.now();
    // Ignore spurious browser lock-in deltas right after pointer lock engages
    if (now - this.pointerLockAcquiredAt < 90) return;

    // Compensate for Chromium CSS-pixel Pointer Lock scaling on Windows 125%/150% displays
    // so mouse movement matches native 1:1 Valorant / CS2 raw counts!
    const dpr = window.devicePixelRatio || 1;
    const dx = (e.movementX || 0) * dpr;
    const dy = (e.movementY || 0) * dpr;
    if (dx === 0 && dy === 0) return;

    // Only reject extreme OS/browser teleport glitches (>1200 counts in one event), never real fast flicks!
    if (Math.abs(dx) > 1200 || Math.abs(dy) > 1200) return;

    const degPerCount = getDegPerCount(this.settings);

    this.yawDeg -= dx * degPerCount;
    this.pitchDeg -= dy * degPerCount;
    this.pitchDeg = Math.max(-75, Math.min(75, this.pitchDeg));
    this.yawDeg = Math.max(-85, Math.min(85, this.yawDeg));

    this.weapons.addSway(dx, dy);

    this.applyCameraRotation();
    const { wallX, wallY } = this.getWallAimPointFast();
    this.telemetry.recordMouseMove(
      now,
      dx,
      dy,
      this.yawDeg,
      this.pitchDeg,
      wallX,
      wallY
    );
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.phase !== 'playing') return;
    if (document.pointerLockElement !== this.renderer.domElement) {
      this.requestPointerLock();
      return;
    }

    this.fireShot();
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    if (this.phase !== 'playing') return;
    this.telemetry.recordPointerUp(performance.now());
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private fireShot(): void {
    const now = performance.now();
    this.lastShotTimestamp = now;

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const meshes = this.activeTiles.map((t) => t.hitMesh);
    const intersects = this.raycaster.intersectObjects(meshes, false);

    const { wallX, wallY, worldPoint } = this.getWallAimPoint();
    const tileWorldSize = this.getTileWorldSize();
    const tileHalfSizeNorm = tileWorldSize / 2 / (ARENA_SIZE / 2);
    const targetWidthDeg =
      (2 * Math.atan(tileWorldSize / 2 / Math.abs(WALL_Z)) * 180) / Math.PI;

    if (intersects.length > 0) {
      const hitPoint = intersects[0].point;
      const hitTileId = intersects[0].object.userData.tileId as number;
      const idx = this.activeTiles.findIndex((t) => t.id === hitTileId);
      if (idx !== -1) {
        const tile = this.activeTiles[idx];
        const shot = this.telemetry.recordShot({
          nowMs: now,
          hit: true,
          targetId: tile.id,
          gridRow: tile.row,
          gridCol: tile.col,
          targetSpawnTimeMs: tile.spawnTime,
          wallX,
          wallY,
          nearestTargetX: tile.wallX,
          nearestTargetY: tile.wallY,
          tileHalfSizeNorm,
          targetWidthDeg,
          yawDeg: this.yawDeg,
          pitchDeg: this.pitchDeg,
        });

        const isBullseye = shot.distanceFromCenterNorm <= 0.38;
        this.hits++;
        this.streak++;
        this.score = this.hits;
        this.lastHitFeedback = isBullseye ? 'bullseye' : 'hit';
        this.lastHitTimestamp = now;

        this.weapons.triggerShot(hitPoint, true);
        this.audio.playHit(this.settings.weapon, isBullseye, this.streak);
        this.spawnHitShockwave(tile.group.position, isBullseye);
        this.spawnHitBurst(tile.group.position, isBullseye);

        this.tileGroup.remove(tile.group);
        this.activeTiles.splice(idx, 1);
        this.spawnOneTile(tile.row, tile.col);
        this.pushHudState();
        return;
      }
    }

    // Miss — find nearest active tile to compute directional error
    let nearest = this.activeTiles[0];
    let minDist = Infinity;
    for (const tile of this.activeTiles) {
      const d = Math.hypot(wallX - tile.wallX, wallY - tile.wallY);
      if (d < minDist) {
        minDist = d;
        nearest = tile;
      }
    }

    this.telemetry.recordShot({
      nowMs: now,
      hit: false,
      wallX,
      wallY,
      nearestTargetX: nearest ? nearest.wallX : 0,
      nearestTargetY: nearest ? nearest.wallY : 0,
      tileHalfSizeNorm,
      targetWidthDeg,
      yawDeg: this.yawDeg,
      pitchDeg: this.pitchDeg,
    });

    this.misses++;
    this.streak = 0;
    this.score = this.hits;
    this.lastHitFeedback = 'miss';
    this.lastHitTimestamp = now;

    this.weapons.triggerShot(worldPoint, false);
    this.audio.playMiss(this.settings.weapon);
    this.spawnMissMark(worldPoint);
    this.pushHudState();
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    if ((key === 'r' || key === 'y') && (this.phase === 'playing' || this.phase === 'paused')) {
      e.preventDefault();
      this.quickRestart();
    }
  };

  private handlePointerLockChange = (): void => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (locked) {
      this.pointerLockAcquiredAt = performance.now();
    }
    this.callbacks.onPointerLockChange(locked);
    if (!locked && this.phase === 'playing') {
      this.phase = 'paused';
      this.pauseStartTime = performance.now();
      this.pushHudState();
    }
  };

  private handleResize = (): void => {
    const w = this.container.clientWidth;
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    document.addEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    document.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private getElapsedPlayingSec(now: number): number {
    if (this.phase === 'idle') return 0;
    const effectiveNow = this.phase === 'paused' ? this.pauseStartTime : now;
    return Math.max(0, (effectiveNow - this.roundStartTime - this.elapsedPausedMs) / 1000);
  }

  private pushHudState(): void {
    const now = performance.now();
    const elapsed = this.getElapsedPlayingSec(now);
    const timeRemaining = Math.max(0, this.settings.duration - elapsed);
    const totalShots = this.hits + this.misses;
    const accuracy = totalShots > 0 ? (this.hits / totalShots) * 100 : 0;
    const killsPerSec = elapsed > 0.25 ? this.hits / elapsed : 0;
    const switchSpeedDegPerSec = this.telemetry.getLiveSwitchSpeed();

    this.callbacks.onHudUpdate({
      phase: this.phase,
      mode: this.settings.mode,
      weapon: this.settings.weapon,
      timeRemaining,
      score: this.hits,
      hits: this.hits,
      misses: this.misses,
      accuracy,
      killsPerSec,
      switchSpeedDegPerSec,
      streak: this.streak,
      lastHitFeedback: this.lastHitFeedback,
      lastHitTimestamp: this.lastHitTimestamp,
      lastShotTimestamp: this.lastShotTimestamp,
    });
  }

  private finishRound(): void {
    this.phase = 'finished';
    this.exitPointerLock();
    this.audio.playRoundEnd();
    const report = this.telemetry.buildReport(this.settings.duration);
    this.pushHudState();
    this.callbacks.onSessionComplete(report);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const now = performance.now();
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05);
    this.lastFrameTime = now;

    // Check round timer & record FPS telemetry
    if (this.phase === 'playing') {
      this.telemetry.recordFrameDt(dt);
      const elapsed = this.getElapsedPlayingSec(now);
      if (elapsed >= this.settings.duration) {
        this.finishRound();
      } else if (now - this.lastHudPushTime >= 100) {
        this.lastHudPushTime = now;
        this.pushHudState();
      }
    }

    // Update GLB weapon rig, spring recoil, shell casings, smoke & tracers
    this.weapons.update(dt);

    // Subtle AAA FOV micro-kick (purely visual feel, aim stays 100% locked!)
    const desiredFov = this.settings.fov - this.weapons.getFovKick();
    if (Math.abs(desiredFov - this.lastAppliedFov) > 0.01) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
      this.lastAppliedFov = desiredFov;
    }

    // Ultra-snappy pop-in animation + moving-tiles strafe physics
    const halfBound = this.getEffectivePlayArea() / 2 - this.getTileWorldSize() / 2;
    for (const tile of this.activeTiles) {
      const age = (now - tile.spawnTime) / 55;
      const s = age >= 1 ? 1 : 0.35 + 0.65 * (1 - Math.pow(1 - age, 3));
      tile.group.scale.setScalar(s);

      if (this.phase === 'playing' && (tile.vx !== 0 || tile.vy !== 0)) {
        tile.group.position.x += tile.vx * dt;
        tile.group.position.y += tile.vy * dt;
        if (tile.group.position.x > halfBound || tile.group.position.x < -halfBound) {
          tile.group.position.x = THREE.MathUtils.clamp(
            tile.group.position.x,
            -halfBound,
            halfBound
          );
          tile.vx *= -1;
        }
        if (tile.group.position.y > halfBound || tile.group.position.y < -halfBound) {
          tile.group.position.y = THREE.MathUtils.clamp(
            tile.group.position.y,
            -halfBound,
            halfBound
          );
          tile.vy *= -1;
        }
        tile.wallX = tile.group.position.x / (ARENA_SIZE / 2);
        tile.wallY = tile.group.position.y / (ARENA_SIZE / 2);
      }
    }

    // Update shockwave rings & miss decals (shared materials — do NOT dispose per instance!)
    for (let i = this.impacts.length - 1; i >= 0; i--) {
      const imp = this.impacts[i];
      imp.life += dt;
      if (imp.life >= imp.maxLife) {
        this.scene.remove(imp.mesh);
        this.impacts.splice(i, 1);
      } else if (imp.growSpeed > 0) {
        imp.mesh.scale.setScalar(1 + imp.life * imp.growSpeed);
      }
    }

    // Update shatter & spark particles (shared materials — zero GC!)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.addScaledVector(p.velocity, dt);
        p.velocity.y -= 10.5 * dt;
        p.mesh.rotation.x += p.rotVel.x * dt;
        p.mesh.rotation.y += p.rotVel.y * dt;
        p.mesh.rotation.z += p.rotVel.z * dt;
        const alpha = 1 - p.life / p.maxLife;
        p.mesh.scale.setScalar(alpha);
      }
    }

    this.renderer.render(this.scene, this.camera);
  };
}
