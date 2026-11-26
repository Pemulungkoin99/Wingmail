'use strict';
/*
 * audio.js — every sound in Wingmail is synthesised with WebAudio: a
 * two-oscillator engine whose pitch follows the throttle, filtered wind
 * that rises with airspeed, a two-note chime for a gate flown clean, and
 * thuds for the ground. No audio files, nothing to load.
 */
const SoundFX = {
  ctx: null, muted: false, engineOsc: null, engineOsc2: null,
  engineGain: null, engineFilter: null, windGain: null, windFilter: null,

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 320;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth';
    this.engineOsc2 = ctx.createOscillator(); this.engineOsc2.type = 'square';
    const g2 = ctx.createGain(); g2.gain.value = 0.4;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(g2); g2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(ctx.destination);
    this.engineOsc.start(); this.engineOsc2.start();
    // wind: a looped noise buffer through a bandpass
    const len = ctx.sampleRate * 1.5;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass'; this.windFilter.frequency.value = 480; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(this.windFilter); this.windFilter.connect(this.windGain);
    this.windGain.connect(ctx.destination);
    noise.start();
  },

  // called every frame with the plane's state
  setEngine(throttle, speedKmh, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const target = this.muted || !running ? 0 : 0.015 + throttle * 0.075;
    this.engineGain.gain.setTargetAtTime(target, t, 0.09);
    const rpm = 52 + throttle * 68;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.5 + 3, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(240 + throttle * 620, t, 0.1);
    const wind = this.muted ? 0 : clamp((speedKmh - 30) / 260, 0, 1) * 0.06;
    this.windGain.gain.setTargetAtTime(wind, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(380 + speedKmh * 2.4, t, 0.2);
  },

  blip(freq, dur, gain, type, when) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + (when || 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine'; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  },
  ring() { this.blip(880, 0.22, 0.12, 'sine', 0); this.blip(1318, 0.34, 0.12, 'sine', 0.09); },
  fanfare() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((f, i) => this.blip(f, 0.4, 0.11, 'triangle', i * 0.13));
  },
  thud(strength) { this.blip(64, 0.28, clamp(0.1 + strength * 0.1, 0.1, 0.4), 'sine', 0); },
  crash() {
    this.blip(48, 0.8, 0.4, 'sawtooth', 0);
    this.blip(120, 0.5, 0.2, 'square', 0.05);
  },
  toggleMute() { this.muted = !this.muted; return this.muted; },
};
