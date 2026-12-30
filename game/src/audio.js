// 100% synthesized Web Audio API curling soundscape (zero external audio files).
// Generates granite-on-pebbled-ice rumble, broom sweeping brush whooshes,
// resonant granite collision clacks, release slides, and score chimes.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
    this.slideGain = null;
    this.slideFilter = null;
    this.sweepGain = null;
    this.sweepFilter = null;
    this.sweepPhase = 0;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.noiseBuffer = this._createNoiseBuffer(this.ctx, 2.0);
      this._initLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.slideGain && this.ctx) {
      this.slideGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
    if (this.sweepGain && this.ctx) {
      this.sweepGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    }
  }

  _createNoiseBuffer(ctx, seconds) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.08 * white) / 1.08;
      data[i] = last * 2.6 + white * 0.25;
    }
    return buffer;
  }

  _initLoops() {
    const ctx = this.ctx;
    const slideSrc = ctx.createBufferSource();
    slideSrc.buffer = this.noiseBuffer;
    slideSrc.loop = true;

    this.slideFilter = ctx.createBiquadFilter();
    this.slideFilter.type = 'bandpass';
    this.slideFilter.frequency.value = 180;
    this.slideFilter.Q.value = 1.4;

    this.slideGain = ctx.createGain();
    this.slideGain.gain.value = 0;

    slideSrc.connect(this.slideFilter);
    this.slideFilter.connect(this.slideGain);
    this.slideGain.connect(ctx.destination);
    slideSrc.start();

    const sweepSrc = ctx.createBufferSource();
    sweepSrc.buffer = this.noiseBuffer;
    sweepSrc.loop = true;

    this.sweepFilter = ctx.createBiquadFilter();
    this.sweepFilter.type = 'bandpass';
    this.sweepFilter.frequency.value = 1750;
    this.sweepFilter.Q.value = 2.1;

    this.sweepGain = ctx.createGain();
    this.sweepGain.gain.value = 0;

    sweepSrc.connect(this.sweepFilter);
    this.sweepFilter.connect(this.sweepGain);
    this.sweepGain.connect(ctx.destination);
    sweepSrc.start();
  }

  updateSlideAndSweep({ maxSpeed, sweeping, dt }) {
    if (!this.ctx || this.muted || !this.slideGain || !this.sweepGain) return;
    const now = this.ctx.currentTime;
    const norm = Math.min(1, maxSpeed / 8.5);
    const targetSlide = maxSpeed > 0.08 ? 0.04 + norm * 0.14 : 0;
    this.slideGain.gain.setTargetAtTime(targetSlide, now, 0.04);
    this.slideFilter.frequency.setTargetAtTime(125 + norm * 210, now, 0.05);

    if (sweeping && maxSpeed > 0.1) {
      this.sweepPhase += dt * 28;
      const stroke = 0.45 + 0.55 * Math.abs(Math.sin(this.sweepPhase));
      this.sweepGain.gain.setTargetAtTime(0.11 * stroke, now, 0.02);
      this.sweepFilter.frequency.setTargetAtTime(1450 + stroke * 950, now, 0.02);
    } else {
      this.sweepGain.gain.setTargetAtTime(0, now, 0.03);
    }
  }

  playCollision(impactSpeed) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const strength = Math.min(1, Math.max(0.18, impactSpeed / 7.5));

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(1320 + Math.random() * 140, now);
    osc1.frequency.exponentialRampToValueAtTime(520, now + 0.065);
    osc2.frequency.setValueAtTime(2480 + Math.random() * 200, now);
    osc2.frequency.exponentialRampToValueAtTime(980, now + 0.045);

    gain.gain.setValueAtTime(0.28 * strength, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.09);
    osc2.stop(now + 0.09);
  }

  playRelease() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.12);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playViolation() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.linearRampToValueAtTime(145, now + 0.25);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  playEndChime(points) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = points > 0 ? [523.25, 659.25, 783.99, 1046.5] : [440, 392];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }
}
