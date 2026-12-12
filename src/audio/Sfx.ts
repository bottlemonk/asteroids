/**
 * Synthesized SFX via WebAudio — zero audio assets. Voices are built ad-hoc
 * per sound (cheap at this scale); the thrust rumble is the only sustained
 * voice. Everything is guarded: if AudioContext is unavailable or blocked,
 * the game simply runs silent.
 */
export type SfxName = 'fire' | 'explodeLarge' | 'explodeSmall' | 'death';

function buildNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private thrustVoice: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  /** Create/resume the audio context. Must be called from a user gesture. */
  unlock(): void {
    try {
      if (!this.ctx) {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        this.ctx = new Ctor();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
        this.noise = buildNoiseBuffer(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  getState(): { supported: boolean; state: string } {
    return { supported: this.ctx !== null, state: this.ctx?.state ?? 'none' };
  }

  play(name: SfxName): void {
    if (!this.ctx || !this.master || !this.noise) return;
    try {
      switch (name) {
        case 'fire':
          this.playFire();
          break;
        case 'explodeLarge':
          this.playExplosion(900, 0.5, 0.5);
          break;
        case 'explodeSmall':
          this.playExplosion(1600, 0.28, 0.32);
          break;
        case 'death':
          this.playDeath();
          break;
      }
    } catch {
      // Never let audio break the game loop.
    }
  }

  /** Start/stop the thrust rumble loop (idempotent). */
  setThrust(on: boolean): void {
    if (!this.ctx || !this.master || !this.noise) return;
    try {
      if (on && !this.thrustVoice) {
        const source = this.ctx.createBufferSource();
        source.buffer = this.noise;
        source.loop = true;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.09, this.ctx.currentTime + 0.06);
        source.connect(filter).connect(gain).connect(this.master);
        source.start();
        this.thrustVoice = { source, gain };
      } else if (!on && this.thrustVoice) {
        const { source, gain } = this.thrustVoice;
        this.thrustVoice = null;
        const now = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        source.stop(now + 0.1);
      }
    } catch {
      // Silent failure is fine.
    }
  }

  private playFire(): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(680, t);
    osc.frequency.exponentialRampToValueAtTime(160, t + 0.12);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  private playExplosion(cutoff: number, duration: number, volume: number): void {
    const ctx = this.ctx;
    const master = this.master;
    const noise = this.noise;
    if (!ctx || !master || !noise) return;
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = 0.7 + Math.random() * 0.5;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(120, t + duration);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(filter).connect(gain).connect(master);
    source.start(t, Math.random());
    source.stop(t + duration + 0.05);
  }

  private playDeath(): void {
    // Longer, deeper noise rumble plus a descending whine.
    this.playExplosion(1200, 0.8, 0.55);
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, t);
    osc.frequency.exponentialRampToValueAtTime(50, t + 0.7);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.72);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + 0.75);
  }
}