// All sound is made in the browser with Web Audio. There are no audio files.

const CHORD = [[55, 0.5], [82.4, 0.3], [110.3, 0.22], [164.8, 0.12], [220.6, 0.08]];   // [Hz, level]

export class Sound {
  constructor() {
    this.on = true;
  }

  // Browsers only allow sound after a key press or a tap, so this runs on the first one.
  start() {
    if (this.ctx) {
      this.ctx.resume();
      return;
    }
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    const ctx = (this.ctx = new Context());
    this.out = ctx.createGain();
    this.out.gain.value = this.on ? 0.9 : 0;
    this.out.connect(ctx.destination);

    // a low chord that opens up as the brain gets blood
    this.pad = ctx.createGain();
    this.pad.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 160;
    for (const [hz, level] of CHORD) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = hz;
      gain.gain.value = level;
      osc.connect(gain).connect(this.filter);
      osc.start();
    }
    this.filter.connect(this.pad).connect(this.out);
  }

  toggle() {
    this.on = !this.on;
    if (this.ctx) this.out.gain.setTargetAtTime(this.on ? 0.9 : 0, this.ctx.currentTime, 0.05);
    return this.on;
  }

  // brain: 0 to 1, how lit the brain is. level: 0 to 1, overall loudness of the chord.
  mood(brain, level) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.pad.gain.setTargetAtTime(0.1 * level * (0.35 + 0.65 * brain), now, 0.3);
    this.filter.frequency.setTargetAtTime(130 + 900 * brain * brain, now, 0.3);
  }

  // One heartbeat: lub, then a softer dub.
  thump(strength = 1) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const knock = (at, hz, level, length) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.setValueAtTime(hz, at);
      osc.frequency.exponentialRampToValueAtTime(hz * 0.45, at + length);
      gain.gain.setValueAtTime(1e-4, at);
      gain.gain.exponentialRampToValueAtTime(level, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(1e-4, at + length);
      osc.connect(gain).connect(this.out);
      osc.start(at);
      osc.stop(at + length + 0.02);
    };
    knock(now, 92, 0.75 * (0.4 + 0.6 * strength), 0.17);
    knock(now + 0.15, 70, 0.28 * strength, 0.13);
  }

  // A quiet metronome tick, only heard when the player has lost the beat.
  tick() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 1150;
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(1e-4, now + 0.05);
    osc.connect(gain).connect(this.out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  // An ambulance coming closer for ten seconds.
  siren() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = 'triangle';
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, now);
    filter.frequency.linearRampToValueAtTime(1500, now + 10);
    for (let i = 0; i < 20; i++) osc.frequency.setValueAtTime(i % 2 ? 440 : 585, now + i * 0.55);
    gain.gain.setValueAtTime(1e-4, now);
    gain.gain.linearRampToValueAtTime(0.05, now + 9);
    gain.gain.linearRampToValueAtTime(1e-4, now + 11);
    osc.connect(filter).connect(gain).connect(this.out);
    osc.start(now);
    osc.stop(now + 11.1);
  }

  // The flat tone when the heart stops.
  flatline(seconds = 2.6) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.value = 620;
    gain.gain.setValueAtTime(1e-4, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.05);
    gain.gain.setValueAtTime(0.045, now + seconds - 0.6);
    gain.gain.linearRampToValueAtTime(1e-4, now + seconds);
    osc.connect(gain).connect(this.out);
    osc.start(now);
    osc.stop(now + seconds + 0.05);
  }
}
