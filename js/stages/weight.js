import { Stage } from './base.js';
import { buzz } from '../audio.js';
import { clamp, easeInOutSine, h, show, lerp, reducedMotion } from '../util.js';
import { COLORS } from '../orbits.js';

const IN = 4;
const OUT = 6;
const CYCLE = IN + OUT;
const BREATHS = 6;

// III. The Weight: breathe with the light (4 in, 6 out). On every exhale the
// sentence rises; in the last breaths it burns away at the edges and its
// light streams into the center.
export class WeightStage extends Stage {
  setup() {
    const { sky, orbits, dust, ritual, tween, sound } = this.app;
    sky.setCenter(0.5, 0.3, { i: 0.9, s: 1 });
    orbits.talpha = 0;
    sky.streak.tvis = 0;
    dust.talpha = 0.8;
    sound.setIntensity(0.3);
    this.plane = ritual.plane || null;
    this.raster = ritual.raster || null;
    this.startY = sky.h * (reducedMotion() ? 0.56 : 0.72);
    this.startScale = 0.95;
    if (this.plane) {
      tween(this.plane, 'y', this.startY, 2.6);
      tween(this.plane, 'scale', this.startScale, 2.6);
      tween(this.plane, 'settle', 1, 1);
      // dissolve order: glyph samples sorted by their noise value
      const S = this.raster.samples;
      this.order = Array.from({ length: this.raster.count }, (_, i) => i).sort((a, b) => S[a * 4 + 2] - S[b * 4 + 2]);
      this.cursor = 0;
    }
    this.t = -3.2;
    this.phase = null;
    this.done = false;
    this.moteAcc = 0;
  }

  enter() {
    this.cue = h('p.whisper.warm.fade', { style: { position: 'absolute', left: '0', right: '0', top: 'calc(30% - 104px)' } }, 'Breathe with the light.');
    this.root.append(this.cue, h('div.grow'));
    super.enter();
    this.later(300, () => show(this.cue));
    this.app.announce('The Weight. Breathe in for four, out for six, with the light.');
  }

  setCue(text) {
    const cue = this.cue;
    cue.classList.remove('shown');
    clearTimeout(this.cueT);
    this.cueT = setTimeout(() => {
      cue.textContent = text;
      show(cue);
    }, 450);
  }

  finishBreaths() {
    const { sky, sound, tween, flow } = this.app;
    this.done = true;
    sky.center.ts = 1;
    sky.center.ti = 1.1;
    sky.flash(0.9);
    sound.chime('absorb');
    sound.breath('out', 2);
    buzz([12, 50, 12]);
    if (this.plane) {
      tween(this.plane, 'alpha', 0, 1.2);
      // whatever is left streams in
      const S = this.raster.samples;
      const r = sky.planeRect(this.plane);
      for (; this.cursor < this.order.length; this.cursor++) {
        const i = this.order[this.cursor] * 4;
        if (!reducedMotion()) flow.emit({ x: r.x + S[i] * this.plane.scale, y: r.y + S[i + 1] * this.plane.scale, n: 1, seek: 'center', life: 1.2 + Math.random() * 0.8, size: 3, color: [1, 0.8, 0.45], alpha: 0.9, bend: 60, lift: -20 });
      }
    }
    this.setCue('It is in the center now.');
    this.app.announce('It is in the center now.');
    this.later(1800, () => {
      const seal = this.seal({ label: 'Hold to continue', onComplete: () => this.app.next() });
      const tail = h('div.fade.tail', seal.el);
      this.root.append(tail);
      show(tail);
    });
  }

  update(dt) {
    super.update(dt);
    if (this.done || !this.alive) return;
    const { sky, sound, flow } = this.app;
    const rm = reducedMotion();
    this.t += dt;
    if (this.t < 0) return;
    const k = Math.floor(this.t / CYCLE);
    if (k >= BREATHS) return this.finishBreaths();
    const u = this.t - k * CYCLE;
    const phase = u < IN ? 'in' : 'out';
    if (phase !== this.phase) {
      this.phase = phase;
      this.setCue(phase === 'in' ? 'Breathe in' : 'Breathe out');
      sound.breath(phase, phase === 'in' ? IN : OUT);
      buzz(phase === 'in' ? 14 : [8, 70, 8]);
    }
    const e = phase === 'in' ? easeInOutSine(u / IN) : easeInOutSine((u - IN) / OUT);
    // the light breathes
    const c = sky.center;
    if (rm) {
      c.ti = phase === 'in' ? lerp(0.8, 1.35, e) : lerp(1.35, 0.8, e);
    } else {
      const s = phase === 'in' ? lerp(1, 1.65, e) : lerp(1.65, 1, e);
      c.s = c.ts = s;
      c.ti = phase === 'in' ? lerp(0.85, 1.2, e) : lerp(1.2, 0.85, e);
      // on the in-breath, motes are drawn toward the light
      if (phase === 'in') {
        this.moteAcc += dt * 5;
        while (this.moteAcc >= 1) {
          this.moteAcc -= 1;
          const a = Math.random() * Math.PI * 2;
          const R = sky.m * (0.45 + Math.random() * 0.3);
          flow.emit({ x: sky.cx + Math.cos(a) * R, y: sky.cy + Math.sin(a) * R, n: 1, seek: 'center', life: 2.6, size: 2.4, color: COLORS.gold, alpha: 0.45, bend: 40, lift: 0 });
        }
      }
    }
    // the sentence rises only on the exhale
    const p = this.plane;
    if (!p) return;
    const prog = (k + (phase === 'out' ? e : 0)) / BREATHS;
    if (!rm) {
      p.y = lerp(this.startY, sky.cy, prog);
      p.scale = lerp(this.startScale, 0.42, prog);
    }
    p.dissolve = clamp((prog - 0.45) / 0.55);
    // stream the burned-away ink into the center
    if (p.dissolve > 0 && !rm) {
      const th = p.dissolve * 1.2 - 0.1;
      const S = this.raster.samples;
      const r = sky.planeRect(p);
      let emitted = 0;
      while (this.cursor < this.order.length && S[this.order[this.cursor] * 4 + 2] < th && emitted < 24) {
        const i = this.order[this.cursor] * 4;
        flow.emit({ x: r.x + S[i] * p.scale, y: r.y + S[i + 1] * p.scale, n: 1, seek: 'center', life: 1.6 + Math.random() * 1.2, size: 3, color: [1, 0.78, 0.42], alpha: 0.9, bend: 90, lift: -10 });
        this.cursor++;
        emitted++;
      }
    }
    // each arrival feeds the light
    const arrived = flow.takeArrivals();
    if (arrived) sky.flash(Math.min(0.5, sky.flare + arrived * 0.004));
  }

  dispose() {
    const { sky } = this.app;
    if (this.plane) {
      const plane = this.plane;
      setTimeout(() => sky.removePlane(plane), 1500);
      this.app.ritual.plane = null;
    }
    this.app.sky.center.ts = 1;
  }
}
