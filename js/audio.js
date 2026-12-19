// Every sound is generated with the Web Audio API: a low drone tuned on A
// (root, fifth, octave, slow beating pairs), a breath of filtered noise, a
// convolution reverb built from decaying noise, and bell chimes from
// inharmonic sine partials. No audio files.

class Sound {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.running = false;
    this.intensity = 0;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t);
    this.master.gain.setTargetAtTime(on ? 0.9 : 0, t, 0.3);
  }

  // Must be called from a user gesture the first time.
  ensure() {
    if (!this.enabled) return false;
    try {
      if (!this.ctx) this.build();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    } catch (e) {
      console.warn('audio unavailable', e);
      return false;
    }
  }

  build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC({ latencyHint: 'playback' });
    this.ctx = ctx;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3;
    comp.connect(ctx.destination);

    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.9 : 0;
    this.master.connect(comp);

    // reverb
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.impulse(3.8, 2.6);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.reverb.connect(wet).connect(this.master);

    // drone
    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 420;
    this.filter.Q.value = 0.6;
    this.droneGain.connect(this.filter);
    this.filter.connect(this.master);
    const droneSend = ctx.createGain();
    droneSend.gain.value = 0.5;
    this.filter.connect(droneSend).connect(this.reverb);

    const voices = [
      [55, 'sine', 0.22],
      [110, 'sine', 0.3],
      [110.55, 'sine', 0.2],
      [164.81, 'triangle', 0.06],
      [220, 'sine', 0.11],
      [219.42, 'sine', 0.08],
      [329.63, 'sine', 0.035],
      [277.18, 'sine', 0.018],
    ];
    for (const [f, type, g] of voices) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const gn = ctx.createGain();
      gn.gain.value = g;
      o.connect(gn).connect(this.droneGain);
      o.start();
    }
    // slow swell
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.055;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.08;
    lfo.connect(lfoGain).connect(this.droneGain.gain);
    lfo.start();

    // shimmer: high partials, only into the reverb
    this.shimmer = ctx.createGain();
    this.shimmer.gain.value = 0;
    this.shimmer.connect(this.reverb);
    for (const f of [880, 1318.5, 1760]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const trem = ctx.createGain();
      trem.gain.value = 0.3;
      const tl = ctx.createOscillator();
      tl.frequency.value = 0.2 + Math.random() * 0.3;
      const tg = ctx.createGain();
      tg.gain.value = 0.3;
      tl.connect(tg).connect(trem.gain);
      tl.start();
      o.connect(trem).connect(this.shimmer);
      o.start();
    }

    // breath: filtered noise
    const len = ctx.sampleRate * 2;
    const nb = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = nb.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      // brown-ish noise, softer than white
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      d[i] = last * 3.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = nb;
    noise.loop = true;
    this.breathFilter = ctx.createBiquadFilter();
    this.breathFilter.type = 'bandpass';
    this.breathFilter.frequency.value = 500;
    this.breathFilter.Q.value = 0.7;
    this.breathGain = ctx.createGain();
    this.breathGain.gain.value = 0;
    noise.connect(this.breathFilter).connect(this.breathGain);
    this.breathGain.connect(this.master);
    this.breathGain.connect(this.reverb);
    noise.start();

    // bells
    this.bells = ctx.createGain();
    this.bells.gain.value = 0.5;
    this.bells.connect(this.master);
    const bellSend = ctx.createGain();
    bellSend.gain.value = 0.8;
    this.bells.connect(bellSend).connect(this.reverb);
  }

  impulse(seconds, decay) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const ch = buf.getChannelData(c);
      for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  start(level = 0.5) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime;
    this.droneGain.gain.cancelScheduledValues(t);
    this.droneGain.gain.setTargetAtTime(level, t, 1.6);
    this.running = true;
  }

  stop() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.droneGain.gain.cancelScheduledValues(t);
    this.droneGain.gain.setTargetAtTime(0, t, 1.4);
    this.shimmer.gain.setTargetAtTime(0, t, 1);
    this.breathGain.gain.setTargetAtTime(0, t, 0.6);
    this.filter.frequency.setTargetAtTime(420, t, 1);
    this.running = false;
  }

  // 0..1: opens the filter and lets the shimmer in
  setIntensity(x) {
    if (!this.ctx) return;
    this.intensity = x;
    const t = this.ctx.currentTime;
    this.filter.frequency.setTargetAtTime(420 + x * 2000, t, 0.3);
    this.shimmer.gain.setTargetAtTime(x * 0.05, t, 0.4);
  }

  breath(phase, dur) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const g = this.breathGain.gain;
    const f = this.breathFilter.frequency;
    g.cancelScheduledValues(t);
    f.cancelScheduledValues(t);
    if (phase === 'in') {
      g.setTargetAtTime(0.06, t, dur * 0.35);
      f.setTargetAtTime(1100, t, dur * 0.45);
      this.filter.frequency.setTargetAtTime(1300, t, dur * 0.4);
    } else {
      g.setTargetAtTime(0.0, t, dur * 0.3);
      f.setTargetAtTime(420, t, dur * 0.4);
      this.filter.frequency.setTargetAtTime(520, t, dur * 0.4);
    }
  }

  bell(freq, when = 0, gain = 0.25, length = 4) {
    const ctx = this.ctx;
    const t = ctx.currentTime + when;
    const partials = [
      [1, 1, 1],
      [2.0, 0.42, 0.65],
      [2.76, 0.3, 0.5],
      [5.4, 0.14, 0.3],
      [8.93, 0.06, 0.2],
    ];
    for (const [ratio, g, dec] of partials) {
      const o = ctx.createOscillator();
      o.frequency.value = freq * ratio;
      const e = ctx.createGain();
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(gain * g, t + 0.006);
      e.gain.setTargetAtTime(0, t + 0.006, length * dec * 0.3);
      o.connect(e).connect(this.bells);
      o.start(t);
      o.stop(t + length * dec * 2 + 0.2);
    }
  }

  chime(kind) {
    if (!this.enabled || !this.ensure()) return;
    const A4 = 440;
    switch (kind) {
      case 'bloom':
        [1, 1.5, 2, 2.52].forEach((r, i) => this.bell(A4 * r * 0.5, i * 0.18, 0.2, 6));
        break;
      case 'star':
        this.bell(A4 * 2, 0, 0.14, 3);
        this.bell(A4 * 3, 0.12, 0.08, 3);
        break;
      case 'ember':
        this.bell(A4 * 0.5, 0, 0.22, 5);
        this.bell(A4 * 0.75, 0.25, 0.12, 4);
        break;
      case 'absorb':
        this.bell(A4, 0, 0.18, 5);
        this.bell(A4 * 1.5, 0.3, 0.1, 5);
        break;
      case 'close':
        [2, 1.5, 1].forEach((r, i) => this.bell(A4 * r * 0.5, i * 0.32, 0.18, 6));
        break;
      default:
        this.bell(A4, 0, 0.12, 3);
    }
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }
}

export const sound = new Sound();

// Spoken mantra (pocket mode). Uses the device's own speech engine, which on
// Android works offline.
export function speak(text, { onend } = {}) {
  if (!('speechSynthesis' in window)) {
    onend?.();
    return false;
  }
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = synth.getVoices();
  const en = voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
  const pick =
    en.find((v) => /UK English Male|Daniel|en-GB.*male/i.test(v.name)) ||
    en.find((v) => /en-GB/i.test(v.lang)) ||
    en.find((v) => v.localService) ||
    en[0];
  if (pick) u.voice = pick;
  u.rate = 0.78;
  u.pitch = 0.88;
  u.volume = 0.9;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    onend?.();
  };
  u.onend = finish;
  u.onerror = finish;
  setTimeout(finish, 9000);
  synth.speak(u);
  return true;
}

// Haptics: Android supports navigator.vibrate; iOS ignores it.
let hapticsOn = true;
export const setHaptics = (on) => (hapticsOn = on);
export function buzz(pattern) {
  if (!hapticsOn || !('vibrate' in navigator)) return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}
