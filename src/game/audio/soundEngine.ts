import { VehicleCustomization } from "@/types/game";

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private hornOsc: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornGain: GainNode | null = null;
  private skidGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private enabled = true;
  private volume = 0.7;
  private sfxVol = 0.85;
  private ambienceVol = 0.55;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public configure(
    enabled: boolean,
    volume: number,
    sfxVol = 0.85,
    ambienceVol = 0.55
  ): void {
    this.enabled = enabled;
    this.volume = volume;
    this.sfxVol = sfxVol;
    this.ambienceVol = ambienceVol;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        enabled ? volume : 0,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  public startEngine(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.engineOsc) return;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.06;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 340;

    // Characteristic auto-rickshaw 2-stroke put-put sound
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = "sawtooth";
    this.engineOsc.frequency.value = 48;

    this.engineSubOsc = ctx.createOscillator();
    this.engineSubOsc.type = "triangle";
    this.engineSubOsc.frequency.value = 24;

    this.engineOsc.connect(filter);
    this.engineSubOsc.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.engineOsc.start();
    this.engineSubOsc.start();
  }

  public updateEngine(speedKmh: number, isNitro: boolean, isPlaying: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineGain) {
      if (isPlaying) this.startEngine();
      return;
    }

    const now = this.ctx.currentTime;
    if (!isPlaying || !this.enabled) {
      this.engineGain.gain.setTargetAtTime(0.0, now, 0.08);
      return;
    }

    const speedRatio = Math.min(1.4, Math.abs(speedKmh) / 90);
    const baseFreq = 42 + speedRatio * 75 + (isNitro ? 28 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06);
    this.engineGain.gain.setTargetAtTime(0.06 + speedRatio * 0.07, now, 0.08);
  }

  public stopEngine(): void {
    if (this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    this.updateSkid(false);
    this.updateAmbience(false, false);
  }

  private createNoiseBuffer(ctx: AudioContext, seconds = 2): AudioBuffer {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 3.0;
    }
    return buf;
  }

  private ensureAmbienceNodes(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.ambientGain) return;

    const noiseBuf = this.createNoiseBuffer(ctx, 2);

    // Subtle Delhi Street Hum
    const ambSrc = ctx.createBufferSource();
    ambSrc.buffer = noiseBuf;
    ambSrc.loop = true;
    const ambFilter = ctx.createBiquadFilter();
    ambFilter.type = "lowpass";
    ambFilter.frequency.value = 260;
    this.ambientGain = ctx.createGain();
    this.ambientGain.gain.value = 0;
    ambSrc.connect(ambFilter);
    ambFilter.connect(this.ambientGain);
    this.ambientGain.connect(this.masterGain);
    ambSrc.start();

    // Monsoon Rain Patter
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = "bandpass";
    rainFilter.frequency.value = 1800;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSrc.start();

    // Tyre Skid / Screech
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = noiseBuf;
    skidSrc.loop = true;
    const skidFilter = ctx.createBiquadFilter();
    skidFilter.type = "bandpass";
    skidFilter.frequency.value = 1150;
    skidFilter.Q.value = 4.5;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    skidSrc.connect(skidFilter);
    skidFilter.connect(this.skidGain);
    this.skidGain.connect(this.masterGain);
    skidSrc.start();
  }

  public updateAmbience(isPlaying: boolean, isRain: boolean): void {
    if (!this.enabled || !isPlaying) {
      if (this.ambientGain && this.ctx) {
        this.ambientGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
      }
      if (this.rainGain && this.ctx) {
        this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
      }
      return;
    }
    this.ensureAmbienceNodes();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.ambientGain) this.ambientGain.gain.setTargetAtTime(0.065 * this.ambienceVol, now, 0.25);
    if (this.rainGain) this.rainGain.gain.setTargetAtTime(isRain ? 0.12 * this.ambienceVol : 0, now, 0.25);
  }

  public updateSkid(isSkidding: boolean): void {
    if (!this.ctx || !this.skidGain) return;
    const target = this.enabled && isSkidding ? 0.08 * this.sfxVol : 0;
    this.skidGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
  }

  public startHorn(hornType: VehicleCustomization["hornType"] = "classic_peep"): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.hornOsc) return;

    this.hornGain = ctx.createGain();
    this.hornGain.gain.value = 0.16 * this.sfxVol;

    this.hornOsc = ctx.createOscillator();
    this.hornOsc2 = ctx.createOscillator();

    if (hornType === "truck_blast") {
      this.hornOsc.type = "sawtooth";
      this.hornOsc2.type = "sawtooth";
      this.hornOsc.frequency.value = 185;
      this.hornOsc2.frequency.value = 233;
    } else if (hornType === "musical") {
      this.hornOsc.type = "triangle";
      this.hornOsc2.type = "sine";
      this.hornOsc.frequency.value = 523.25; // C5
      this.hornOsc2.frequency.value = 659.25; // E5
    } else {
      // Classic Indian auto "peep-peep"
      this.hornOsc.type = "square";
      this.hornOsc2.type = "sawtooth";
      this.hornOsc.frequency.value = 440;
      this.hornOsc2.frequency.value = 554;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = hornType === "truck_blast" ? 420 : 950;

    this.hornOsc.connect(filter);
    this.hornOsc2.connect(filter);
    filter.connect(this.hornGain);
    this.hornGain.connect(this.masterGain);

    this.hornOsc.start();
    this.hornOsc2.start();
  }

  public stopHorn(): void {
    if (this.hornOsc) {
      try {
        this.hornOsc.stop();
        this.hornOsc.disconnect();
      } catch {}
      this.hornOsc = null;
    }
    if (this.hornOsc2) {
      try {
        this.hornOsc2.stop();
        this.hornOsc2.disconnect();
      } catch {}
      this.hornOsc2 = null;
    }
    if (this.hornGain) {
      this.hornGain.disconnect();
      this.hornGain = null;
    }
  }

  public playCollision(intensity: number): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);

    const vol = Math.min(0.35, 0.08 + intensity * 0.25) * this.sfxVol;
    gain.gain.setValueAtTime(Math.max(0.001, vol), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playMenuClick(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);

    gain.gain.setValueAtTime(0.09 * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playIndicatorTick(high: boolean): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(high ? 1150 : 880, now);
    osc.frequency.exponentialRampToValueAtTime(high ? 520 : 420, now + 0.025);
    gain.gain.setValueAtTime(0.032 * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  public playEngineStart(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(34, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.16);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.34);
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 320;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11 * this.sfxVol, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playFootstep(surface: string, isRunning = false): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const isMudOrWet = surface === "mud" || surface === "wet_asphalt";
    const isGravel = surface === "gravel";
    osc.type = isGravel ? "square" : "triangle";
    const baseFreq = isMudOrWet ? 95 : isGravel ? 160 : 125;
    osc.frequency.setValueAtTime(baseFreq + Math.random() * 25, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);

    const vol = (isRunning ? 0.085 : 0.055) * this.sfxVol;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }

  public playJump(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.12);
    gain.gain.setValueAtTime(0.11 * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playLand(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);
    gain.gain.setValueAtTime(0.14 * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playInteract(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.setValueAtTime(780, now + 0.06);
    gain.gain.setValueAtTime(0.11 * this.sfxVol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  public previewHorn(hornType: VehicleCustomization["hornType"] = "classic_peep"): void {
    this.stopHorn();
    this.startHorn(hornType);
    window.setTimeout(() => this.stopHorn(), 420);
  }

  public playUpgradeChime(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.1 * this.sfxVol, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.22);
      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.24);
    });
  }
}

export const soundEngine = new SoundEngine();
