import { WeaponId } from '../types';

interface ShotSlice {
  startSec: number;
  durationSec: number;
}

export class AudioSynth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private driveCurve: Float32Array<ArrayBuffer> | null = null;
  private enabled = true;

  // Real Taurus gunshot audio buffer + auto-sliced individual shots
  private taurusRawPromise: Promise<ArrayBuffer | null>;
  private taurusBuffer: AudioBuffer | null = null;
  private taurusSlices: ShotSlice[] = [];
  private taurusDecoding = false;
  private lastTaurusSliceIdx = -1;

  constructor() {
    // Eagerly fetch the real gunshot MP3 using BASE_URL (works on localhost & GitHub Pages)
    const soundUrl = `${import.meta.env.BASE_URL}sounds/taurus_shots.mp3`;
    this.taurusRawPromise = fetch(soundUrl)
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .catch(() => null);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (!this.ctx) return null;

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.noiseBuffer) {
      const length = Math.floor(this.ctx.sampleRate * 0.45);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }

    if (!this.driveCurve) {
      const n = 256;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / n - 1;
        curve[i] = Math.tanh(x * 3.6);
      }
      this.driveCurve = curve;
    }

    if (!this.taurusBuffer && !this.taurusDecoding) {
      this.decodeTaurusAudio(this.ctx);
    }

    return this.ctx;
  }

  private async decodeTaurusAudio(ctx: AudioContext): Promise<void> {
    this.taurusDecoding = true;
    try {
      const raw = await this.taurusRawPromise;
      if (!raw) return;
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      this.taurusBuffer = decoded;
      this.taurusSlices = this.detectShotSlices(decoded);
    } catch (err) {
      console.warn('Erro ao decodificar taurus_shots.mp3:', err);
    } finally {
      this.taurusDecoding = false;
    }
  }

  /** Automatically finds the exact onset of each individual gunshot in taurus_shots.mp3 */
  private detectShotSlices(buffer: AudioBuffer): ShotSlice[] {
    const data = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const winSamples = Math.max(1, Math.floor(sr * 0.005)); // 5ms analysis window
    const minGapSec = 0.42; // shots are spaced ~0.7-0.8s apart
    const threshold = 0.16;

    const onsets: number[] = [];
    let lastOnsetSec = -10;

    for (let i = 0; i < data.length; i += winSamples) {
      let peak = 0;
      const end = Math.min(data.length, i + winSamples);
      for (let j = i; j < end; j++) {
        const v = Math.abs(data[j]);
        if (v > peak) peak = v;
      }
      const tSec = i / sr;
      if (peak >= threshold && tSec - lastOnsetSec >= minGapSec) {
        // Walk back slightly to catch the exact transient attack
        const exactStart = Math.max(0, tSec - 0.004);
        onsets.push(exactStart);
        lastOnsetSec = tSec;
      }
    }

    if (onsets.length === 0) {
      return [{ startSec: 0, durationSec: Math.min(0.6, buffer.duration) }];
    }

    const slices: ShotSlice[] = [];
    for (let i = 0; i < onsets.length; i++) {
      const startSec = onsets[i];
      const nextStart = i + 1 < onsets.length ? onsets[i + 1] - 0.03 : buffer.duration;
      const durationSec = Math.max(0.25, Math.min(0.58, nextStart - startSec));
      slices.push({ startSec, durationSec });
    }
    return slices;
  }

  private playRealTaurusSample(ctx: AudioContext): boolean {
    if (!this.taurusBuffer || this.taurusSlices.length === 0) return false;

    let idx = Math.floor(Math.random() * this.taurusSlices.length);
    if (this.taurusSlices.length > 1 && idx === this.lastTaurusSliceIdx) {
      idx = (idx + 1) % this.taurusSlices.length;
    }
    this.lastTaurusSliceIdx = idx;
    const slice = this.taurusSlices[idx];

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.taurusBuffer;
    src.playbackRate.value = 0.98 + Math.random() * 0.04;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.82, now);
    // Clean tail fade-out so slices never click
    const fadeStart = now + Math.max(0.05, slice.durationSec - 0.045);
    gain.gain.setValueAtTime(0.82, fadeStart);
    gain.gain.linearRampToValueAtTime(0.001, now + slice.durationSec);

    src.connect(gain);
    gain.connect(ctx.destination);
    src.start(now, slice.startSec, slice.durationSec);
    return true;
  }

  /** Weapon-specific AAA FPS gunshot synthesis (Taurus real audio / USP-S / Pistol / AKM) */
  public playGunshot(weapon: WeaponId): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;

    // Use the user's real uploaded gunshot sample for Taurus PT!
    if (weapon === 'taurus' && this.playRealTaurusSample(ctx)) {
      return;
    }

    const now = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;

    const shaper = ctx.createWaveShaper();
    if (this.driveCurve) shaper.curve = this.driveCurve;
    const masterGain = ctx.createGain();
    shaper.connect(masterGain);
    masterGain.connect(ctx.destination);

    if (weapon === 'usp-s') {
      masterGain.gain.setValueAtTime(0.34, now);

      const puffSrc = ctx.createBufferSource();
      puffSrc.buffer = this.noiseBuffer;
      const puffFilter = ctx.createBiquadFilter();
      puffFilter.type = 'bandpass';
      puffFilter.frequency.setValueAtTime(3400 * jitter, now);
      puffFilter.frequency.exponentialRampToValueAtTime(1100, now + 0.055);
      puffFilter.Q.setValueAtTime(1.4, now);
      const puffGain = ctx.createGain();
      puffGain.gain.setValueAtTime(0.001, now);
      puffGain.gain.linearRampToValueAtTime(0.95, now + 0.002);
      puffGain.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
      puffSrc.connect(puffFilter);
      puffFilter.connect(puffGain);
      puffGain.connect(shaper);
      puffSrc.start(now);
      puffSrc.stop(now + 0.075);

      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(240 * jitter, now);
      thump.frequency.exponentialRampToValueAtTime(68, now + 0.048);
      thumpGain.gain.setValueAtTime(0.65, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      thump.connect(thumpGain);
      thumpGain.connect(shaper);
      thump.start(now);
      thump.stop(now + 0.06);

      this.playMetallicClick(ctx, masterGain, now + 0.012, 4200, 0.24);
      return;
    }

    if (weapon === 'akm') {
      masterGain.gain.setValueAtTime(0.48, now);

      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'triangle';
      sub.frequency.setValueAtTime(165 * jitter, now);
      sub.frequency.exponentialRampToValueAtTime(34, now + 0.11);
      subGain.gain.setValueAtTime(1.15, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.125);
      sub.connect(subGain);
      subGain.connect(shaper);
      sub.start(now);
      sub.stop(now + 0.13);

      const crackSrc = ctx.createBufferSource();
      crackSrc.buffer = this.noiseBuffer;
      const crackFilter = ctx.createBiquadFilter();
      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(2700 * jitter, now);
      crackFilter.frequency.exponentialRampToValueAtTime(420, now + 0.13);
      crackFilter.Q.setValueAtTime(0.65, now);
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.001, now);
      crackGain.gain.linearRampToValueAtTime(1.1, now + 0.002);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.155);
      crackSrc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(shaper);
      crackSrc.start(now);
      crackSrc.stop(now + 0.165);

      this.playMetallicClick(ctx, masterGain, now + 0.018, 3100, 0.32);

      const tailSrc = ctx.createBufferSource();
      tailSrc.buffer = this.noiseBuffer;
      const tailFilter = ctx.createBiquadFilter();
      tailFilter.type = 'lowpass';
      tailFilter.frequency.setValueAtTime(1050, now + 0.02);
      tailFilter.frequency.exponentialRampToValueAtTime(220, now + 0.28);
      const tailGain = ctx.createGain();
      tailGain.gain.setValueAtTime(0.28, now + 0.015);
      tailGain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
      tailSrc.connect(tailFilter);
      tailFilter.connect(tailGain);
      tailGain.connect(masterGain);
      tailSrc.start(now + 0.01);
      tailSrc.stop(now + 0.3);
      return;
    }

    // Tactical Pistol fallback / slot 3
    masterGain.gain.setValueAtTime(0.42, now);

    const punchOsc = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(195 * jitter, now);
    punchOsc.frequency.exponentialRampToValueAtTime(44, now + 0.075);
    punchGain.gain.setValueAtTime(0.95, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    punchOsc.connect(punchGain);
    punchGain.connect(shaper);
    punchOsc.start(now);
    punchOsc.stop(now + 0.09);

    const crackSrc = ctx.createBufferSource();
    crackSrc.buffer = this.noiseBuffer;
    const crackFilter = ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime(2400 * jitter, now);
    crackFilter.frequency.exponentialRampToValueAtTime(520, now + 0.09);
    crackFilter.Q.setValueAtTime(0.75, now);
    const crackGain = ctx.createGain();
    crackGain.gain.setValueAtTime(0.001, now);
    crackGain.gain.linearRampToValueAtTime(1.0, now + 0.002);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    crackSrc.connect(crackFilter);
    crackFilter.connect(crackGain);
    crackGain.connect(shaper);
    crackSrc.start(now);
    crackSrc.stop(now + 0.12);

    this.playMetallicClick(ctx, masterGain, now + 0.015, 3600, 0.28);
  }

  private playMetallicClick(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    freq: number,
    volume: number
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(freq, startTime);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.028);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(startTime);
    src.stop(startTime + 0.032);
  }

  /** Weapon equip / draw sound */
  public playEquip(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playMetallicClick(ctx, ctx.destination, now, 2200, 0.12);
    this.playMetallicClick(ctx, ctx.destination, now + 0.07, 3400, 0.14);
  }

  /** Valorant/CS2 inspired kill confirm (escalating musical streak chime + CS2 dink on bullseye) */
  public playHit(weapon: WeaponId, bullseye = false, streak = 1): void {
    this.playGunshot(weapon);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.01;

    const scale = [523.25, 587.33, 659.25, 783.99, 1046.5];
    const stepIdx = Math.min((streak - 1) % 5, 4);
    const noteFreq = scale[stepIdx] * (streak >= 5 ? 1.122 : 1.0);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(noteFreq, now);
    osc.frequency.exponentialRampToValueAtTime(noteFreq * 1.04, now + 0.06);

    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);

    if (bullseye) {
      const dink1 = ctx.createOscillator();
      const dink2 = ctx.createOscillator();
      const dinkGain = ctx.createGain();
      dink1.type = 'sine';
      dink2.type = 'triangle';
      dink1.frequency.setValueAtTime(1780, now);
      dink2.frequency.setValueAtTime(2670, now);

      dinkGain.gain.setValueAtTime(0.13, now);
      dinkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

      dink1.connect(dinkGain);
      dink2.connect(dinkGain);
      dinkGain.connect(ctx.destination);
      dink1.start(now);
      dink2.start(now);
      dink1.stop(now + 0.09);
      dink2.stop(now + 0.09);
    }
  }

  public playMiss(weapon: WeaponId): void {
    this.playGunshot(weapon);
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.014;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.055);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  public playRoundEnd(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);
      gain.gain.setValueAtTime(0.11, now + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.26);
    });
  }
}
