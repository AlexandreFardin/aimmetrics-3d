import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { WEAPON_PROFILES, WeaponId } from '../types';

interface ShellCasing {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface VolumetricTracer {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

interface WeaponRig {
  root: THREE.Group;
  basePos: THREE.Vector3;
  baseRot: THREE.Euler;
  muzzleLocal: THREE.Vector3;
  ejectLocal: THREE.Vector3;
  mixer?: THREE.AnimationMixer;
  idleAction?: THREE.AnimationAction;
  shootAction?: THREE.AnimationAction;
}

export class WeaponSystem {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private holder = new THREE.Group();
  private loader = new GLTFLoader();

  private rigs: Partial<Record<WeaponId, WeaponRig>> = {};
  private gloveMounts: THREE.Group[] = [];
  private loadedGloveTemplate: THREE.Group | null = null;
  private activeWeapon: WeaponId;
  private visible = true;

  // Muzzle flash rig (attached to holder, repositioned per weapon)
  private muzzleGroup = new THREE.Group();
  private muzzleLight = new THREE.PointLight(0xffb44c, 0, 5.5);
  private muzzleFlashTimer = 0;

  // Shared FX geometries & materials
  private shellGeo = new THREE.CylinderGeometry(0.0065, 0.0065, 0.026, 8);
  private shellMat = new THREE.MeshStandardMaterial({
    color: 0xe6b84c,
    metalness: 0.9,
    roughness: 0.22,
    emissive: 0x3a2605,
    emissiveIntensity: 0.25,
  });
  private tracerGeo = new THREE.CylinderGeometry(0.007, 0.014, 1, 6, 1, true);
  private smokeGeo = new THREE.SphereGeometry(0.032, 8, 8);

  private shells: ShellCasing[] = [];
  private tracers: VolumetricTracer[] = [];
  private smokes: SmokePuff[] = [];

  // Spring-damped gunfeel state
  private recoilZ = 0;
  private recoilZVel = 0;
  private recoilPitch = 0;
  private recoilPitchVel = 0;
  private recoilRoll = 0;
  private recoilRollVel = 0;

  private swayX = 0;
  private swayY = 0;
  private swayRoll = 0;
  private equipOffset = 0;
  private fovKick = 0;
  private idleTime = 0;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    initialWeapon: WeaponId,
    visible: boolean
  ) {
    this.scene = scene;
    this.camera = camera;
    this.activeWeapon = initialWeapon;
    this.visible = visible;

    // Align tracer cylinder along +Z so lookAt() stretches it between muzzle & impact
    this.tracerGeo.rotateX(Math.PI / 2);

    this.holder.visible = visible;
    this.camera.add(this.holder);

    this.buildMuzzleFlash();
    this.loadModels();
  }

  private buildMuzzleFlash(): void {
    const flashMat = new THREE.MeshBasicMaterial({
      color: 0xffe08a,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // 3 crossed star blades for authentic AAA muzzle flash look
    const planeGeo = new THREE.PlaneGeometry(0.22, 0.065);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(planeGeo, flashMat);
      blade.rotation.z = (i * Math.PI) / 3;
      this.muzzleGroup.add(blade);
    }

    // Forward cone spike
    const spikeGeo = new THREE.ConeGeometry(0.045, 0.24, 6);
    spikeGeo.rotateX(-Math.PI / 2);
    const spike = new THREE.Mesh(spikeGeo, flashMat);
    spike.position.z = -0.1;
    this.muzzleGroup.add(spike);

    // Hot white core
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 8), coreMat);
    this.muzzleGroup.add(core);

    this.muzzleGroup.visible = false;
    this.holder.add(this.muzzleGroup);
    this.holder.add(this.muzzleLight);
  }

  /** Creates a mount group holding the sleeved forearm + real 3D Gloves_Qa.obj once loaded */
  private buildTacticalPistolArm(): THREE.Group {
    const armGroup = new THREE.Group();

    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x222936,
      roughness: 0.85,
      metalness: 0.08,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0x151a22,
      roughness: 0.65,
      metalness: 0.2,
    });

    // Wrist tactical cuff connecting the glove to the forearm sleeve
    const cuff = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.058, 0.045, 16),
      cuffMat
    );
    cuff.position.set(0.04, -0.175, 0.145);
    cuff.rotation.set(Math.PI / 2 + 0.42, 0, -0.22);
    cuff.frustumCulled = false;
    armGroup.add(cuff);

    // Sleeved tactical forearm extending naturally toward bottom-right
    const forearm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.082, 0.46, 16),
      sleeveMat
    );
    forearm.position.set(0.105, -0.295, 0.335);
    forearm.rotation.set(Math.PI / 2 + 0.44, 0, -0.26);
    forearm.frustumCulled = false;
    armGroup.add(forearm);

    const gloveSlot = new THREE.Group();
    armGroup.add(gloveSlot);
    this.gloveMounts.push(gloveSlot);

    if (this.loadedGloveTemplate) {
      gloveSlot.add(this.loadedGloveTemplate.clone(true));
    }

    return armGroup;
  }

  private loadGloveModel(): void {
    const objLoader = new OBJLoader();
    objLoader.load(
      `${import.meta.env.BASE_URL}models/gloves/gloves.obj`,
      (obj) => {
        const box = new THREE.Box3().setFromObject(obj);
        const center = new THREE.Vector3();
        box.getCenter(center);
        obj.position.sub(center);

        const oliveFabricMat = new THREE.MeshStandardMaterial({
          color: 0x4b5e49,
          roughness: 0.82,
          metalness: 0.06,
          side: THREE.DoubleSide,
        });
        const charcoalReinforceMat = new THREE.MeshStandardMaterial({
          color: 0x262930,
          roughness: 0.58,
          metalness: 0.18,
          side: THREE.DoubleSide,
        });

        let idx = 0;
        obj.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            const mesh = child as THREE.Mesh;
            mesh.frustumCulled = false;
            mesh.geometry.computeVertexNormals();
            const matName = Array.isArray(mesh.material)
              ? mesh.material[0]?.name || ''
              : mesh.material?.name || '';
            const isDarkPanel =
              matName.includes('2_FRONT') ||
              matName.includes('2032') ||
              matName.includes('2036') ||
              idx % 4 === 0;
            mesh.material = isDarkPanel ? charcoalReinforceMat : oliveFabricMat;
            idx++;
          }
        });

        const gloveWrap = new THREE.Group();
        gloveWrap.add(obj);
        // Exact anatomical right-hand alignment:
        // gloves.obj is a left-hand mesh -> negative X scale mirrors it cleanly into a RIGHT hand
        // (thumb moves to top +Y along frame, curled fingers wrap frontstrap, wrist trails bottom-right).
        gloveWrap.rotation.order = 'XYZ';
        gloveWrap.scale.set(-0.00105, 0.00105, 0.00105);
        gloveWrap.rotation.set(-Math.PI / 2 + 0.34, -Math.PI / 2, 0.04);
        gloveWrap.position.set(0.032, -0.055, 0.115);

        this.loadedGloveTemplate = gloveWrap;
        for (const slot of this.gloveMounts) {
          slot.clear();
          slot.add(gloveWrap.clone(true));
        }
      },
      undefined,
      (err) => console.warn('Falha ao carregar gloves.obj:', err)
    );
  }

  private stripNonRenderables(root: THREE.Object3D): void {
    const toRemove: THREE.Object3D[] = [];
    root.traverse((obj) => {
      if ((obj as THREE.Light).isLight || (obj as THREE.Camera).isCamera) {
        toRemove.push(obj);
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.frustumCulled = false;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && 'metalness' in m) {
            const std = m as THREE.MeshStandardMaterial;
            std.roughness = Math.min(std.roughness ?? 0.5, 0.65);
            std.needsUpdate = true;
          }
        }
      }
    });
    for (const r of toRemove) {
      r.parent?.remove(r);
    }
  }

  private loadModels(): void {
    this.loadGloveModel();
    // 0. Load user's solid Taurus PT pistol (.stl watertight mesh — 56k triangles)
    const stlLoader = new STLLoader();
    stlLoader.load(
      `${import.meta.env.BASE_URL}models/taurus/pistol_tauros.stl`,
      (geometry) => {
        geometry.center();
        // Blender STL is Z-up, +X forward -> convert to Three.js Y-up, -Z forward
        geometry.rotateX(-Math.PI / 2);
        geometry.rotateY(Math.PI / 2);
        geometry.computeVertexNormals();

        const gunmetalMat = new THREE.MeshStandardMaterial({
          color: 0x2d3646,
          metalness: 0.76,
          roughness: 0.34,
          side: THREE.DoubleSide,
        });

        const mesh = new THREE.Mesh(geometry, gunmetalMat);
        mesh.frustumCulled = false;
        mesh.scale.setScalar(0.0195);
        mesh.rotation.set(0.02, 0.06, 0);

        const taurusRoot = new THREE.Group();
        taurusRoot.add(mesh);
        const taurusArm = this.buildTacticalPistolArm();
        taurusArm.position.set(0.008, 0.048, -0.02);
        taurusRoot.add(taurusArm);

        this.rigs['taurus'] = {
          root: taurusRoot,
          basePos: new THREE.Vector3(0.25, -0.22, -0.52),
          baseRot: new THREE.Euler(0.02, 0.04, 0),
          muzzleLocal: new THREE.Vector3(-0.01, 0.085, -0.24),
          ejectLocal: new THREE.Vector3(0.045, 0.08, -0.02),
        };
        this.holder.add(taurusRoot);
        this.applyActiveWeaponVisibility();
      },
      undefined,
      (err) => console.warn('Falha ao carregar pistol_tauros.stl:', err)
    );

    // 1. Load textured tactical pistol (with removable silencer for USP-S vs Pistol)
    this.loader.load(
      `${import.meta.env.BASE_URL}models/pistol.glb`,
      (gltf) => {
        // Variant A: USP-S / Ghost (with silencer)
        const uspScene = gltf.scene.clone(true);
        this.stripNonRenderables(uspScene);
        uspScene.scale.setScalar(1.32);
        uspScene.rotation.set(0.02, 0.07, 0);
        const uspRoot = new THREE.Group();
        uspRoot.add(uspScene);
        const uspArm = this.buildTacticalPistolArm();
        uspArm.position.set(0.015, -0.01, 0.04);
        uspRoot.add(uspArm);

        this.rigs['usp-s'] = {
          root: uspRoot,
          basePos: new THREE.Vector3(0.28, -0.25, -0.52),
          baseRot: new THREE.Euler(0.02, 0.04, 0),
          muzzleLocal: new THREE.Vector3(-0.02, 0.095, -0.44),
          ejectLocal: new THREE.Vector3(0.055, 0.09, -0.02),
        };
        this.holder.add(uspRoot);

        // Variant B: Unsilenced Tactical Pistol (silencer removed)
        const pistolScene = gltf.scene.clone(true);
        this.stripNonRenderables(pistolScene);
        const silencer = pistolScene.getObjectByName('silencer');
        if (silencer) silencer.visible = false;
        pistolScene.scale.setScalar(1.38);
        pistolScene.rotation.set(0.02, 0.07, 0);
        const pistolRoot = new THREE.Group();
        pistolRoot.add(pistolScene);
        const pistolArm = this.buildTacticalPistolArm();
        pistolArm.position.set(0.015, -0.01, 0.04);
        pistolRoot.add(pistolArm);

        this.rigs['pistol'] = {
          root: pistolRoot,
          basePos: new THREE.Vector3(0.28, -0.25, -0.52),
          baseRot: new THREE.Euler(0.02, 0.04, 0),
          muzzleLocal: new THREE.Vector3(-0.01, 0.095, -0.25),
          ejectLocal: new THREE.Vector3(0.055, 0.09, -0.02),
        };
        this.holder.add(pistolRoot);

        this.applyActiveWeaponVisibility();
      },
      undefined,
      (err) => {
        console.warn('Falha ao carregar pistol.glb:', err);
      }
    );

    // 2. Load animated FPS Hands + AKM Rifle rig
    this.loader.load(
      `${import.meta.env.BASE_URL}models/akm_rig.glb`,
      (gltf) => {
        const akmScene = gltf.scene;
        this.stripNonRenderables(akmScene);
        akmScene.scale.set(0.066, 0.066, 0.066);
        akmScene.rotation.set(0, Math.PI / 2, 0);

        const akmRoot = new THREE.Group();
        akmRoot.add(akmScene);

        const mixer = new THREE.AnimationMixer(akmScene);
        let idleAction: THREE.AnimationAction | undefined;
        let shootAction: THREE.AnimationAction | undefined;

        for (const clip of gltf.animations) {
          const action = mixer.clipAction(clip);
          if (clip.name.toLowerCase().includes('idle')) {
            idleAction = action;
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.play();
          } else if (clip.name.toLowerCase().includes('shoot')) {
            shootAction = action;
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = false;
            action.timeScale = 1.75;
          }
        }

        this.rigs['akm'] = {
          root: akmRoot,
          basePos: new THREE.Vector3(0.085, -0.275, -0.44),
          baseRot: new THREE.Euler(0.01, 0.03, 0),
          muzzleLocal: new THREE.Vector3(0.095, -0.005, -0.45),
          ejectLocal: new THREE.Vector3(0.135, 0.02, -0.15),
          mixer,
          idleAction,
          shootAction,
        };
        this.holder.add(akmRoot);

        this.applyActiveWeaponVisibility();
      },
      undefined,
      (err) => {
        console.warn('Falha ao carregar akm_rig.glb:', err);
      }
    );
  }

  private applyActiveWeaponVisibility(): void {
    (Object.keys(this.rigs) as WeaponId[]).forEach((id) => {
      const rig = this.rigs[id];
      if (rig) {
        rig.root.visible = id === this.activeWeapon;
      }
    });

    const activeRig = this.rigs[this.activeWeapon];
    if (activeRig) {
      this.muzzleGroup.position.copy(activeRig.muzzleLocal);
      this.muzzleLight.position.copy(activeRig.muzzleLocal);
    }
  }

  public setWeapon(weapon: WeaponId, animateEquip = true): void {
    const changed = this.activeWeapon !== weapon;
    this.activeWeapon = weapon;
    this.applyActiveWeaponVisibility();
    if (changed || animateEquip) {
      this.triggerEquipAnimation();
    }
  }

  public triggerEquipAnimation(): void {
    this.equipOffset = -0.22;
    this.recoilPitch = -0.28;
    this.recoilPitchVel = 0;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.holder.visible = visible;
  }

  public addSway(dx: number, dy: number): void {
    this.swayX = THREE.MathUtils.clamp(this.swayX - dx * 0.00028, -0.04, 0.04);
    this.swayY = THREE.MathUtils.clamp(this.swayY + dy * 0.00028, -0.032, 0.032);
    this.swayRoll = THREE.MathUtils.clamp(this.swayRoll + dx * 0.00045, -0.075, 0.075);
  }

  public getFovKick(): number {
    return this.fovKick;
  }

  public triggerShot(impactWorldPoint: THREE.Vector3, isHit: boolean): void {
    const profile = WEAPON_PROFILES[this.activeWeapon];
    const rig = this.rigs[this.activeWeapon];

    // 1. Spring recoil impulse (organic twist per shot like CS2 / Valorant)
    const randRollDir = Math.random() > 0.5 ? 1 : -1;
    this.recoilZVel += profile.recoilZ * 26;
    this.recoilPitchVel += profile.recoilPitch * 24;
    this.recoilRollVel += randRollDir * profile.recoilRoll * 22;

    // 2. Micro FOV kick (purely visual punch, does not move aim!)
    this.fovKick = Math.min(2.0, this.fovKick + profile.fovKick);

    // 3. Play built-in GLB shoot animation if available (AKM FPS Rig)
    if (rig?.shootAction) {
      rig.shootAction.stop();
      rig.shootAction.reset();
      rig.shootAction.play();
    }

    // 4. Muzzle flash & dynamic gun light
    if (this.visible) {
      this.muzzleFlashTimer = 0.036;
      this.muzzleGroup.visible = true;
      this.muzzleGroup.rotation.z = Math.random() * Math.PI * 2;
      const s = profile.flashScale * (0.85 + Math.random() * 0.45);
      this.muzzleGroup.scale.setScalar(s);
      this.muzzleLight.intensity = 4.6 * profile.flashScale;
    }

    // Compute world-space muzzle & ejection port positions
    this.holder.updateMatrixWorld(true);
    const muzzleWorld = new THREE.Vector3();
    if (this.visible && rig) {
      muzzleWorld.copy(rig.muzzleLocal).applyMatrix4(this.holder.matrixWorld);
    } else {
      muzzleWorld.set(0.18, -0.16, -0.45).applyMatrix4(this.camera.matrixWorld);
    }

    // 5. Volumetric bullet tracer
    this.spawnVolumetricTracer(muzzleWorld, impactWorldPoint, isHit ? profile.tracerColor : 0x99ccff);

    // 6. Subtle rising gunsmoke puff
    if (this.visible) {
      this.spawnSmokePuff(muzzleWorld);
    }

    // 7. Spinning 3D brass shell casing ejection
    if (this.visible && profile.ejectBrass && rig) {
      const ejectWorld = rig.ejectLocal.clone().applyMatrix4(this.holder.matrixWorld);
      this.spawnShellCasing(ejectWorld);
    }
  }

  private spawnVolumetricTracer(
    start: THREE.Vector3,
    end: THREE.Vector3,
    color: number
  ): void {
    const dist = start.distanceTo(end);
    if (dist < 0.15) return;

    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.lerpVectors(start, end, 0.5);
    mesh.lookAt(end);
    mesh.scale.set(1, 1, dist);
    this.scene.add(mesh);

    this.tracers.push({
      mesh,
      mat,
      life: 0,
      maxLife: 0.068,
    });
  }

  private spawnSmokePuff(worldPos: THREE.Vector3): void {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdbe6f5,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.smokeGeo, mat);
    mesh.position.copy(worldPos);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const velocity = new THREE.Vector3(
      (Math.random() - 0.5) * 0.22,
      0.38 + Math.random() * 0.2,
      0
    ).addScaledVector(forward, 0.45);

    this.scene.add(mesh);
    this.smokes.push({
      mesh,
      mat,
      velocity,
      life: 0,
      maxLife: 0.34,
    });
  }

  private spawnShellCasing(worldPos: THREE.Vector3): void {
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    mesh.position.copy(worldPos);
    mesh.quaternion.copy(this.camera.quaternion);

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);

    const velocity = new THREE.Vector3()
      .addScaledVector(right, 1.45 + Math.random() * 0.55)
      .addScaledVector(up, 1.05 + Math.random() * 0.4)
      .addScaledVector(forward, -0.35 + Math.random() * 0.25);

    const rotVel = new THREE.Vector3(
      14 + Math.random() * 14,
      10 + Math.random() * 12,
      16 + Math.random() * 16
    );

    this.scene.add(mesh);
    this.shells.push({
      mesh,
      velocity,
      rotVel,
      life: 0,
      maxLife: 0.55,
    });
  }

  public update(dt: number): void {
    this.idleTime += dt;

    // Update active weapon mixer (AKM FPS rig animations)
    const rig = this.rigs[this.activeWeapon];
    if (rig?.mixer) {
      rig.mixer.update(dt);
    }

    // Damped spring physics for crisp, weighty recoil recovery
    const stiffness = 240;
    const damping = 22;

    const accZ = -stiffness * this.recoilZ - damping * this.recoilZVel;
    this.recoilZVel += accZ * dt;
    this.recoilZ = THREE.MathUtils.clamp(this.recoilZ + this.recoilZVel * dt, -0.02, 0.14);

    const accP = -stiffness * this.recoilPitch - damping * this.recoilPitchVel;
    this.recoilPitchVel += accP * dt;
    this.recoilPitch = THREE.MathUtils.clamp(
      this.recoilPitch + this.recoilPitchVel * dt,
      -0.35,
      0.34
    );

    const accR = -210 * this.recoilRoll - 19 * this.recoilRollVel;
    this.recoilRollVel += accR * dt;
    this.recoilRoll = THREE.MathUtils.clamp(
      this.recoilRoll + this.recoilRollVel * dt,
      -0.18,
      0.18
    );

    // Smooth sway, equip & FOV kick decay
    const swayLerp = Math.min(1, dt * 11);
    this.swayX = THREE.MathUtils.lerp(this.swayX, 0, swayLerp);
    this.swayY = THREE.MathUtils.lerp(this.swayY, 0, swayLerp);
    this.swayRoll = THREE.MathUtils.lerp(this.swayRoll, 0, swayLerp);
    this.equipOffset = THREE.MathUtils.lerp(this.equipOffset, 0, Math.min(1, dt * 12));
    this.fovKick = THREE.MathUtils.lerp(this.fovKick, 0, Math.min(1, dt * 22));

    // Subtle idle breathing
    const breathX = Math.sin(this.idleTime * 1.4) * 0.0022;
    const breathY = Math.cos(this.idleTime * 2.8) * 0.0026;

    if (rig) {
      this.holder.position.set(
        rig.basePos.x + this.swayX + breathX,
        rig.basePos.y + this.swayY + breathY + this.equipOffset,
        rig.basePos.z + this.recoilZ
      );
      this.holder.rotation.set(
        rig.baseRot.x + this.recoilPitch,
        rig.baseRot.y + this.swayX * 0.85,
        rig.baseRot.z + this.swayRoll + this.recoilRoll
      );
    }

    // Muzzle flash timer
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer -= dt;
      if (this.muzzleFlashTimer <= 0) {
        this.muzzleGroup.visible = false;
        this.muzzleLight.intensity = 0;
      }
    }

    // Update volumetric tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life += dt;
      if (tr.life >= tr.maxLife) {
        this.scene.remove(tr.mesh);
        tr.mat.dispose();
        this.tracers.splice(i, 1);
      } else {
        const k = 1 - tr.life / tr.maxLife;
        tr.mat.opacity = 0.85 * k;
      }
    }

    // Update smoke puffs
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const sm = this.smokes[i];
      sm.life += dt;
      if (sm.life >= sm.maxLife) {
        this.scene.remove(sm.mesh);
        sm.mat.dispose();
        this.smokes.splice(i, 1);
      } else {
        const t = sm.life / sm.maxLife;
        sm.mesh.position.addScaledVector(sm.velocity, dt);
        sm.mesh.scale.setScalar(1 + t * 2.8);
        sm.mat.opacity = 0.24 * (1 - t);
      }
    }

    // Update spinning brass shell casings
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const sh = this.shells[i];
      sh.life += dt;
      if (sh.life >= sh.maxLife) {
        this.scene.remove(sh.mesh);
        this.shells.splice(i, 1);
      } else {
        sh.velocity.y -= 9.8 * dt;
        sh.mesh.position.addScaledVector(sh.velocity, dt);
        sh.mesh.rotation.x += sh.rotVel.x * dt;
        sh.mesh.rotation.y += sh.rotVel.y * dt;
        sh.mesh.rotation.z += sh.rotVel.z * dt;
      }
    }
  }

  public dispose(): void {
    this.shellGeo.dispose();
    this.shellMat.dispose();
    this.tracerGeo.dispose();
    this.smokeGeo.dispose();
    for (const tr of this.tracers) {
      this.scene.remove(tr.mesh);
      tr.mat.dispose();
    }
    for (const sm of this.smokes) {
      this.scene.remove(sm.mesh);
      sm.mat.dispose();
    }
    for (const sh of this.shells) {
      this.scene.remove(sh.mesh);
    }
    this.camera.remove(this.holder);
  }
}
