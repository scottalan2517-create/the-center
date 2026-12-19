import { Stage } from './base.js';
import { buildMantra, MANTRA } from './mantra.js';
import { bindHold } from '../hold.js';
import { buzz } from '../audio.js';
import { approach, clamp, h, show, reducedMotion } from '../util.js';
import { COLORS } from '../orbits.js';

const HOLD_SECONDS = 11;

// I. The Center: a single point of light in the void. Hold it for eleven
// seconds; rings radiate, particles pour out and form the words letter by letter.
export class CenterStage extends Stage {
  setup() {
    const { sky, orbits, dust } = this.app;
    sky.setCenter(0.5, 0.64, { i: 0.75, s: 0.9 });
    orbits.talpha = 0;
    sky.streak.tvis = 0;
    dust.talpha = 0.35;
    sky.ring.tamp = 0;
    sky.ring.speed = 0.09;
    const m = buildMantra(sky, 0.27);
    this.field = m.field;
    this.plane = m.plane;
    sky.addLayer(this.field);
    this.progress = 0;
    this.hold = 0;
    this.holding = false;
    this.complete = false;
    this.dim = 0;
    this.tick = 0;
  }

  enter() {
    const { app } = this;
    this.zone = h('button.center-zone', {
      type: 'button',
      'aria-label': 'The light. Press and hold it for eleven seconds.',
      style: {
        position: 'absolute',
        borderRadius: '50%',
        background: 'transparent',
        border: '0',
        touchAction: 'none',
        WebkitTouchCallout: 'none',
        cursor: 'pointer',
      },
    });
    bindHold(this.zone, {
      onDown: () => {
        if (this.complete) return;
        this.holding = true;
        app.sound.start(0.45);
        this.hint.classList.remove('shown');
        buzz(10);
      },
      onUp: () => {
        this.holding = false;
        if (!this.complete && this.progress > 0.03) this.released();
      },
    });
    this.hint = h('p.whisper.center-hint.fade', 'Rest a finger on the light and keep it there.');
    this.root.append(h('div.grow'), this.zone, this.hint, h('p.sr-only', MANTRA));
    super.enter();
    this.later(1400, () => show(this.hint));
    app.announce('The Center. Press and hold the light for eleven seconds.');
    this.placeZone();
  }

  placeZone() {
    const R = Math.max(70, Math.min(130, this.sky.m * 0.26));
    const s = this.zone.style;
    s.left = `${this.sky.cx - R}px`;
    s.top = `${this.sky.cy - R}px`;
    s.width = s.height = `${R * 2}px`;
  }

  released() {
    this.dim = 0.4;
    this.hint.textContent = 'Gently. The light waits. Hold it again.';
    show(this.hint);
  }

  finish() {
    const { sky, sound, flow } = this.app;
    this.complete = true;
    this.field.complete = true;
    sky.flash(1.3);
    sound.chime('bloom');
    sound.setIntensity(0.55);
    buzz([20, 60, 30, 60, 90]);
    this.hint.classList.remove('shown');
    if (!reducedMotion()) {
      flow.emit({ x: sky.cx, y: sky.cy, n: 160, vSpread: 260, drag: 1.6, life: 2.2, lifeSpread: 1, size: 3.4, color: COLORS.core, alpha: 0.9 });
    }
    this.app.announce(`${MANTRA}.`);
    this.later(1100, () => {
      this.app.tween(this.plane, 'alpha', 1, 2.2);
      this.app.tween(this.field, 'textAlpha', 0.3, 2.6);
    });
    this.later(5600, () => this.app.next());
  }

  update(dt) {
    super.update(dt);
    const { sky, sound } = this.app;
    if (!this.complete) {
      if (this.holding) this.progress += dt / HOLD_SECONDS;
      else this.progress -= dt * 0.2;
      this.progress = clamp(this.progress);
      if (this.progress >= 1) this.finish();
      if (this.holding) {
        this.tick += dt;
        if (this.tick > 1.25) {
          this.tick = 0;
          buzz(6);
        }
      }
    }
    this.hold = approach(this.hold, this.holding || this.complete ? 1 : 0, 3, dt);
    this.dim = approach(this.dim, 0, 0.5, dt);
    const p = this.progress;
    this.field.progress = this.complete ? 1 : p;
    this.field.hold = this.hold;
    const rm = reducedMotion();
    sky.ring.tamp = this.complete || rm ? 0 : this.hold * (0.3 + 0.7 * p);
    sky.ring.speed = 0.09 + 0.22 * p;
    sky.center.ti = this.complete ? 1.25 : Math.max(0.25, 0.75 + this.hold * 0.35 + p * 0.55 - this.dim);
    sky.center.ts = 0.9 + p * 0.35;
    if (!this.complete) sound.setIntensity(this.hold * (0.25 + 0.75 * p));
    if (this.alive) this.placeZone();
  }

  async exit() {
    const { sky, tween } = this.app;
    this.field.disperse();
    tween(this.plane, 'alpha', 0, 1.6);
    const field = this.field, plane = this.plane;
    setTimeout(() => {
      sky.removeLayer(field);
      sky.removePlane(plane);
    }, 2600);
    await super.exit();
  }
}
