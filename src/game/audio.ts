export class SpbuAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private lastTickTime = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.rainGain && this.ctx) {
      this.rainGain.gain.setTargetAtTime(m ? 0 : 0.04, this.ctx.currentTime, 0.15);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    gainLevel = 0.08,
    endFreq?: number,
    delay = 0,
  ): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  public playUiClick(): void {
    this.tone(540, 0.06, 'triangle', 0.05, 420);
  }

  public playNozzleStart(): void {
    this.tone(240, 0.09, 'square', 0.045, 480);
    this.tone(480, 0.11, 'triangle', 0.05, 620, 0.06);
  }

  public playPumpTick(): void {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    if (now - this.lastTickTime < 0.14) return;
    this.lastTickTime = now;
    this.tone(860 + Math.random() * 80, 0.025, 'triangle', 0.022, 620);
  }

  public playCashRegister(): void {
    this.tone(784, 0.09, 'triangle', 0.07);
    this.tone(1046, 0.12, 'triangle', 0.08, undefined, 0.08);
    this.tone(1568, 0.22, 'sine', 0.07, undefined, 0.16);
  }

  public playQrisChime(): void {
    this.tone(587, 0.1, 'sine', 0.07);
    this.tone(880, 0.12, 'sine', 0.07, undefined, 0.08);
    this.tone(1174, 0.2, 'sine', 0.06, undefined, 0.17);
  }

  public playEnginePurr(): void {
    this.tone(72, 0.26, 'sawtooth', 0.025, 118);
  }

  public playTruckHorn(): void {
    this.tone(185, 0.35, 'sawtooth', 0.065, 180);
    this.tone(232, 0.35, 'sawtooth', 0.055, 228);
    this.tone(185, 0.48, 'sawtooth', 0.065, 178, 0.42);
    this.tone(232, 0.48, 'sawtooth', 0.055, 224, 0.42);
  }

  public playWarning(): void {
    this.tone(620, 0.14, 'square', 0.045, 520);
    this.tone(520, 0.18, 'square', 0.045, 440, 0.18);
  }

  public playUpgradeSuccess(): void {
    this.tone(523, 0.12, 'triangle', 0.08);
    this.tone(659, 0.12, 'triangle', 0.08, undefined, 0.1);
    this.tone(784, 0.14, 'triangle', 0.08, undefined, 0.2);
    this.tone(1046, 0.28, 'sine', 0.09, undefined, 0.3);
  }

  public playBoxPickup(): void {
    this.tone(170, 0.09, 'triangle', 0.065, 250);
    this.tone(310, 0.06, 'sine', 0.04, 210, 0.04);
  }

  public playTrashThrow(): void {
    this.tone(290, 0.08, 'triangle', 0.06, 130);
    this.tone(120, 0.14, 'sine', 0.085, 65, 0.07);
    this.tone(520, 0.1, 'triangle', 0.045, 720, 0.11);
  }

  public playRepairClank(): void {
    this.tone(680 + Math.random() * 160, 0.055, 'square', 0.04, 340);
    this.tone(1120 + Math.random() * 140, 0.04, 'triangle', 0.035, 860, 0.03);
  }

  public playThunder(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const len = this.ctx.sampleRate * 1.4;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.45));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 180;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.22;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  public setRainActive(active: boolean, heavy = false): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (active && !this.rainSource) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1400;
      filter.Q.value = 0.7;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start();
      this.rainSource = src;
      this.rainGain = gain;
    }
    if (this.rainGain) {
      const target = !active || this.muted ? 0 : heavy ? 0.06 : 0.032;
      this.rainGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.4);
    }
  }

  public dispose(): void {
    try {
      this.rainSource?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.rainSource = null;
    this.rainGain = null;
    this.ctx = null;
  }
}
