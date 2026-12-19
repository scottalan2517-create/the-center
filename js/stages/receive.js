import { Stage } from './base.js';
import { buildMantra, CLOSING, MANTRA } from './mantra.js';
import * as D from '../data.js';
import { buzz, speak } from '../audio.js';
import { h, show } from '../util.js';

// VI. Receive: the whole constellation of signs and nos orbiting the center,
// the desire in gold, and the closing line.
export class ReceiveStage extends Stage {
  setup() {
    const { sky, orbits, dust, sound } = this.app;
    sky.setCenter(0.5, 0.46, { i: 1.15, s: 1.05 });
    orbits.talpha = 1;
    orbits.tspread = 1.06;
    orbits.tthreads = 1;
    orbits.temph = 1.3;
    sky.streak.tvis = 1;
    sky.streak.fill = D.streakFill();
    sky.streak.glow = D.streakGlow();
    dust.talpha = 1;
    sound.setIntensity(0.45);
  }

  enter() {
    const { app } = this;
    const desire = D.data.desire;
    const number = desire ? h('p.number.fade', desire.length > 14 ? { class: 'number small fade' } : null, desire) : null;
    const words = [];
    const closing = h(
      'p.closing',
      ...CLOSING.flatMap((line, li) => {
        const ws = line.split(' ').map((w) => {
          const s = h('span.w', w);
          words.push(s);
          return [s, ' '];
        });
        return li < CLOSING.length - 1 ? [...ws.flat(), h('br')] : ws.flat();
      })
    );
    const hasStars = D.data.signs.length + D.data.nos.length > 0;
    this.note = h('p.star-note');
    const hint = hasStars ? h('p.legend.fade', 'Touch a star to remember it.') : null;
    this.tail = h('div.fade.tail');
    this.root.append(number || h('div'), h('div.grow'), closing, hint, this.tail);
    document.body.append(this.note);
    super.enter();
    if (number) this.later(500, () => show(number));
    words.forEach((w, i) => this.later(1600 + i * 380, () => w.classList.add('shown')));
    const after = 1600 + words.length * 380 + 900;
    if (hint) this.later(after, () => show(hint));
    this.later(after + 400, () => {
      const seal = this.seal({ label: 'Hold to close the ritual', duration: 2, onComplete: () => this.close() });
      this.tail.append(seal.el);
      show(this.tail);
    });
    this.root.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.seal')) return;
      this.touchStar(e.clientX, e.clientY);
    });
    app.announce(`Receive. ${desire ? desire + '. ' : ''}${CLOSING.join(' ')}`);
  }

  touchStar(x, y) {
    const hit = this.app.orbits.hitTest(x, y, 34);
    if (!hit) return;
    const when = new Date(hit.item.ts).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
    const kind = hit.kind === 'no' ? 'a no, turned to fuel' : hit.item.acted ? 'acted on' : 'noticed';
    this.note.replaceChildren(hit.item.text, h('small', `${when}, ${kind}`));
    this.note.style.left = `${Math.min(window.innerWidth - 40, Math.max(40, hit.x))}px`;
    this.note.style.top = `${hit.y}px`;
    show(this.note);
    buzz(6);
    clearTimeout(this.noteT);
    this.noteT = setTimeout(() => this.note.classList.remove('shown'), 3200);
  }

  async close() {
    const { app } = this;
    const { sky, sound, tween } = app;
    await D.completeRitual(app.period);
    tween(sky.streak, 'fill', D.streakFill(), 2.8);
    sky.streak.glow = D.streakGlow();
    sky.flash(0.9);
    sound.chime('close');
    buzz([16, 70, 16, 70, 40]);
    this.tail.replaceChildren(h('p.whisper.warm', 'Kept.'));
    app.announce('The ritual is kept.');
    this.later(3800, () => app.home());
  }

  async exit() {
    clearTimeout(this.noteT);
    this.note.remove();
    await super.exit();
  }
}

// Pocket mode: tap anywhere, the mantra forms and is spoken once, done.
export class PocketStage extends Stage {
  setup() {
    const { sky, orbits, dust } = this.app;
    sky.setCenter(0.5, 0.6, { i: 0.65, s: 0.85 });
    orbits.talpha = 0;
    sky.streak.tvis = 0;
    sky.ring.tamp = 0;
    sky.ring.speed = 0.12;
    dust.talpha = 0.4;
    const m = buildMantra(sky, 0.34);
    this.field = m.field;
    this.plane = m.plane;
    this.started = false;
    this.t = 0;
  }

  enter() {
    this.hint = h('p.whisper.fade', 'Touch anywhere.');
    const zone = h('button.pocket-zone', { type: 'button', 'aria-label': 'Touch anywhere to hear the mantra', style: { background: 'transparent', border: '0' } });
    // click (not pointerdown): on touch screens only the release counts as a
    // user gesture, which speech and audio need.
    zone.addEventListener('click', () => this.begin());
    this.root.append(zone, h('div.grow'), this.hint);
    super.enter();
    this.later(600, () => show(this.hint));
  }

  begin() {
    if (this.started) return;
    const { sky, sound, data } = this.app;
    this.started = true;
    this.hint.classList.remove('shown');
    sound.ensure();
    sound.start(0.35);
    sound.setIntensity(0.5);
    sound.chime('bloom');
    sky.flash(0.6);
    sky.addLayer(this.field);
    buzz(10);
    this.t0 = performance.now();
    this.later(1300, () => {
      if (data.settings.voice) speak(MANTRA, { onend: () => this.later(1400, () => this.settle()) });
      else this.settle();
    });
    this.later(11000, () => this.end());
    this.app.announce(MANTRA);
  }

  // End once the voice is done, but never before the mantra has formed and
  // stood long enough to be read (speech can end at once with no voice installed).
  settle() {
    const wait = 7600 - (performance.now() - this.t0);
    if (wait > 0) this.later(wait, () => this.end());
    else this.end();
  }

  end() {
    if (this.ended) return;
    this.ended = true;
    const { tween, sound } = this.app;
    this.field.disperse();
    tween(this.plane, 'alpha', 0, 1.6);
    sound.stop();
    this.hint.textContent = 'Done.';
    show(this.hint);
    this.later(2600, () => this.app.home());
  }

  update(dt) {
    super.update(dt);
    if (!this.started) return;
    const { sky } = this.app;
    this.t += dt;
    const p = Math.min(1, this.t / 3.4);
    this.field.progress = p;
    this.field.hold = 1;
    sky.ring.tamp = this.ended ? 0 : 0.6 * (1 - p) + 0.1;
    sky.center.ti = 0.7 + p * 0.5;
    if (p >= 1 && !this.field.complete) {
      this.field.complete = true;
      this.app.tween(this.plane, 'alpha', 1, 1.8);
      this.app.tween(this.field, 'textAlpha', 0.3, 2.2);
    }
  }

  async exit() {
    const { sky } = this.app;
    const field = this.field, plane = this.plane;
    setTimeout(() => {
      sky.removeLayer(field);
      sky.removePlane(plane);
    }, 2400);
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    await super.exit();
  }
}
