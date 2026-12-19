import { Stage } from './base.js';
import { rasterize, fitSize, nibAt, ensureFont } from '../text.js';
import * as D from '../data.js';
import { buzz } from '../audio.js';
import { clamp, h, show, easeInOutSine, reducedMotion } from '../util.js';

const FUTURE = /\b(will|won't|going to|gonna|someday|one day|hope|hopefully|wish|would|might|soon|plan to|want to)\b/i;

// II. The Scene: name the desire exactly, then write the day after it
// arrived, in the present tense. The sentence is written into the void in
// glowing ink and settles there.
export class SceneStage extends Stage {
  setup() {
    const { sky, orbits, dust, sound } = this.app;
    sky.setCenter(0.5, 0.15, { i: 0.7, s: 0.7 });
    orbits.talpha = 0;
    sky.streak.tvis = 0;
    dust.talpha = 0.6;
    sky.ring.tamp = 0;
    sound.setIntensity(0.2);
    this.writing = false;
    this.settled = false;
    this.moteRate = 0;
    this.moteAcc = 0;
  }

  enter() {
    super.enter();
    this.stepDesire();
  }

  stepDesire() {
    const has = !!D.data.desire;
    const input = h('input.ink.desire', {
      type: 'text',
      value: D.data.desire || '',
      placeholder: '$8,000 a month',
      maxlength: 80,
      autocomplete: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      'aria-label': 'Your desire, exactly',
    });
    const seal = this.seal({
      label: 'Hold to keep it',
      enabled: !!input.value.trim(),
      onBlocked: () => input.focus(),
      onComplete: () => {
        D.setDesire(input.value);
        input.blur();
        this.swap(block, null).then(() => this.stepScene());
      },
    });
    input.addEventListener('input', () => seal.setEnabled(!!input.value.trim()));
    input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
    const block = h(
      'div.fade.column',
      h('div.grow'),
      h(
        'div.prompt',
        h('h2', 'Name it exactly.'),
        h('p', has ? 'Still this? Change it if it has grown.' : 'A number, a sum, the thing itself. Exact enough to see.')
      ),
      h('div', { style: { height: '1.4rem' } }),
      input,
      h('div.grow-2'),
      seal.el
    );
    this.root.append(block);
    show(block);
    this.app.announce('The Scene. Name your desire exactly.');
  }

  stepScene() {
    const last = D.lastScene();
    const ta = h('textarea.ink', {
      rows: 2,
      maxlength: 220,
      placeholder: 'I wake without an alarm, the money is there, and I make breakfast slowly.',
      autocomplete: 'off',
      enterkeyhint: 'done',
      'aria-label': 'The day after it arrived, one sentence in the present tense',
    });
    const hint = h('p.hint', 'Write it as already done: it is, I have, I am.');
    const reuse = last
      ? h('button.quiet', {
          type: 'button',
          onclick: () => {
            ta.value = last;
            ta.dispatchEvent(new Event('input'));
          },
        }, 'Use yesterday’s words')
      : null;
    const seal = this.seal({
      label: 'Hold to write it into the dark',
      enabled: false,
      onBlocked: () => ta.focus(),
      onComplete: () => {
        const text = ta.value.replace(/\s+/g, ' ').trim();
        D.addScene(text, this.app.period);
        ta.blur();
        this.swap(block, null).then(() => this.writeInk(text));
      },
    });
    const grow = () => {
      ta.style.height = 'auto';
      ta.style.height = `${ta.scrollHeight}px`;
    };
    ta.addEventListener('input', () => {
      const v = ta.value.trim();
      seal.setEnabled(v.length > 3);
      hint.classList.toggle('shown', FUTURE.test(v));
      if (reuse) reuse.hidden = v.length > 0;
      grow();
    });
    ta.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        ta.blur();
      }
    });
    const block = h(
      'div.fade.column',
      h('div.grow'),
      h('div.prompt', h('h2', 'Now, the day after it arrived.'), h('p', 'One sentence, in the present tense, as if it is already so.')),
      h('div', { style: { height: '1.2rem' } }),
      ta,
      hint,
      reuse,
      h('div.grow-2'),
      seal.el
    );
    this.root.append(block);
    show(block);
    this.app.announce('Write one sentence describing the day after it arrived, in the present tense.');
  }

  async writeInk(text) {
    const { sky, tween } = this.app;
    await ensureFont('40px Pinyon');
    if (!this.alive) return;
    const maxW = sky.w * 0.84;
    const size = fitSize(text, 'Pinyon', '', maxW, 5, clamp(Math.round(sky.m * 0.088), 28, 44), 20);
    const raster = rasterize({
      text,
      family: 'Pinyon',
      size,
      lineHeight: 1.3,
      maxWidth: maxW,
      sampleStep: 3,
      maxSamples: 900,
      blur: 0.16,
      baseline: 0.22,
    });
    const plane = sky.addPlane(raster, {
      x: sky.w / 2,
      y: sky.h * 0.48 - 8,
      alpha: 1,
      reveal: 0,
      settle: 0,
      scale: 1.04,
      ink: [1.0, 0.9, 0.66],
      glow: [0.95, 0.6, 0.24],
    });
    this.plane = plane;
    this.raster = raster;
    this.app.ritual.plane = plane;
    this.app.ritual.raster = raster;
    this.app.announce(`Written: ${text}`);
    this.app.sound.setIntensity(0.4);

    const dur = clamp(1.6 + text.length * 0.05, 2.4, 9);
    this.writing = true;
    await tween(plane, 'reveal', 1, reducedMotion() ? 0.8 : dur, easeInOutSine);
    this.writing = false;
    if (!this.alive) return;
    buzz(10);
    // settle: sharpen, lose the extra glow, come to rest
    tween(plane, 'scale', 1, 2.6);
    tween(plane, 'y', sky.h * 0.48, 2.6);
    this.moteRate = 14;
    await tween(plane, 'settle', 1, 2.6);
    if (!this.alive) return;
    this.settled = true;
    this.app.sound.setIntensity(0.25);
    const seal = this.seal({ label: 'Hold to continue', onComplete: () => this.app.next() });
    const tail = h(
      'div.fade.tail',
      h('p.whisper', 'It is written. Read it once more, slowly.'),
      h('div', { style: { height: '1.2rem' } }),
      seal.el
    );
    this.root.append(tail);
    show(tail);
  }

  update(dt) {
    super.update(dt);
    const { sky, flow } = this.app;
    const p = this.plane;
    if (!p || reducedMotion()) return;
    const r = sky.planeRect(p);
    // the nib: a bright point that leaves falling sparks of ink
    if (this.writing) {
      const nib = nibAt(this.raster, p.reveal);
      const x = r.x + nib.x * p.scale;
      const y = r.y + nib.y * p.scale;
      flow.emit({ x, y, n: 2, spread: 3, vx: 0, vy: 14, vSpread: 16, gravity: 10, drag: 0.8, life: 2.0, lifeSpread: 0.8, size: 3.2, color: [1, 0.86, 0.55], alpha: 0.85 });
    }
    // after settling, ink motes drift down off the letters into the void
    if (this.moteRate > 0.2) {
      this.moteRate *= Math.exp(-dt * 0.35);
      this.moteAcc += dt * this.moteRate;
      const S = this.raster.samples;
      while (this.moteAcc >= 1 && this.raster.count) {
        this.moteAcc -= 1;
        const i = Math.floor(Math.random() * this.raster.count) * 4;
        flow.emit({ x: r.x + S[i] * p.scale, y: r.y + S[i + 1] * p.scale, n: 1, vy: 10, vSpread: 6, gravity: 6, drag: 0.5, life: 3.2, size: 2.6, color: [1, 0.84, 0.5], alpha: 0.6 });
      }
    }
  }

  // The plane is handed on to The Weight; nothing to remove here.
}
