import { Stage } from './base.js';
import * as D from '../data.js';
import { h, show } from '../util.js';
import { COLORS } from '../orbits.js';

// IV. Move: what small sign appeared today? Logged signs become stars that
// orbit the center for good. Gold if acted on, silver if only noticed.
export class MoveStage extends Stage {
  setup() {
    const { sky, orbits, dust, sound } = this.app;
    sky.setCenter(0.5, 0.3, { i: 1, s: 1 });
    orbits.talpha = 1;
    orbits.tspread = 0.92;
    orbits.tthreads = 0;
    orbits.temph = 1;
    sky.streak.tvis = 0.5;
    sky.streak.fill = D.streakFill();
    dust.talpha = 1;
    sound.setIntensity(0.3);
  }

  enter() {
    const { app } = this;
    const input = h('input.ink', {
      type: 'text',
      maxlength: 120,
      placeholder: 'A stranger mentioned the street I want to live on.',
      autocomplete: 'off',
      enterkeyhint: 'done',
      'aria-label': 'A small sign that appeared today',
    });
    let acted = false;
    const toggle = h('button.acted', { type: 'button', role: 'switch', 'aria-checked': 'false' }, h('span.pip'), 'I acted on it');
    toggle.addEventListener('click', () => {
      acted = !acted;
      toggle.setAttribute('aria-checked', String(acted));
    });
    const seal = this.seal({
      label: 'Hold to continue',
      onComplete: () => {
        const text = input.value.trim();
        if (!text) return app.next();
        const item = D.addSign(text, acted);
        const r = input.getBoundingClientRect();
        const from = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        app.orbits.arrive(item, 'sign', from);
        app.flow.emit({ x: from.x, y: from.y, n: 40, spread: r.width * 0.3, spreadY: 6, vSpread: 40, drag: 2, life: 1.4, size: 2.8, color: acted ? COLORS.acted : COLORS.noticed, alpha: 0.8 });
        app.sound.chime('star');
        input.blur();
        this.swap(block, null).then(() => {
          const s2 = this.seal({ label: 'Hold to continue', onComplete: () => app.next() });
          const tail = h('div.fade.tail', h('p.whisper.warm', acted ? 'A gold star. It orbits your center now.' : 'A silver star. It orbits your center now.'), s2.el);
          this.later(1200, () => {
            this.root.append(tail);
            show(tail);
          });
        });
        app.announce('Your sign now orbits the center.');
      },
    });
    input.addEventListener('input', () => {
      seal.setLabel(input.value.trim() ? 'Hold to set it in orbit' : 'Hold to continue');
    });
    input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());

    const block = h(
      'div.fade.column',
      h('div.grow-2'),
      h('div.prompt', h('h2', 'What small sign appeared today?'), h('p', 'A call, a name, a coincidence, a pull toward somewhere. Small counts.')),
      h('div', { style: { height: '1.1rem' } }),
      input,
      toggle,
      h('p.legend', h('span.g', 'Gold'), ' if you acted on it. ', h('span.s', 'Silver'), ' if you only noticed.'),
      h('div.grow'),
      seal.el
    );
    this.root.append(block);
    super.enter();
    show(block);
    app.announce('Move. What small sign appeared today?');
  }
}

// V. Expect the No: a door ajar, light behind it. Each logged rejection
// becomes embers that fly into the light, and the door opens a little wider.
// It never closes.
export class NoStage extends Stage {
  setup() {
    const { sky, orbits, dust, door, sound } = this.app;
    door.resize();
    door.setCount(D.data.nos.length, true);
    door.visible = true;
    const lp = door.lightPoint;
    sky.setCenter(lp.x, lp.y, { i: 0.5, s: 1.3 });
    orbits.talpha = 0;
    sky.streak.tvis = 0;
    dust.talpha = 0.55;
    sound.setIntensity(0.3);
  }

  enter() {
    const { app } = this;
    const door = app.door;
    const input = h('input.ink', {
      type: 'text',
      maxlength: 120,
      placeholder: 'The gallery passed on my work.',
      autocomplete: 'off',
      enterkeyhint: 'done',
      'aria-label': 'A no you met',
    });
    const seal = this.seal({
      label: 'Hold to continue',
      onComplete: () => {
        const text = input.value.trim();
        if (!text) return app.next();
        D.addNo(text);
        const r = input.getBoundingClientRect();
        door.ignite(r.left + r.width / 2, r.top + r.height / 2);
        app.sound.chime('ember');
        input.blur();
        this.swap(block, null);
        this.later(1500, () => {
          door.setCount(D.data.nos.length);
          door.flare = 1.4;
          app.sky.flash(0.7);
          app.sound.setIntensity(0.6);
          this.later(2600, () => app.sound.setIntensity(0.3));
        });
        this.later(2400, () => {
          const s2 = this.seal({ label: 'Hold to continue', onComplete: () => app.next() });
          const tail = h('div.fade.tail', h('p.whisper.warm', 'Fuel. The door is open wider now.'), s2.el);
          this.body.append(tail);
          show(tail);
        });
        app.announce('Your no became fuel. The door opens wider.');
      },
    });
    input.addEventListener('input', () => seal.setLabel(input.value.trim() ? 'Hold to turn it into fuel' : 'Hold to continue'));
    input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());

    const block = h(
      'div.fade.column',
      h('p.quote', 'Every no keeps the door open.'),
      h('p.attrib', 'After Genevieve Behrend'),
      h('div.grow'),
      h('p.whisper', 'Expect refusals on the way. Each one is fuel, not a verdict. Log one you met.'),
      h('div', { style: { height: '.6rem' } }),
      input,
      h('div.grow'),
      seal.el
    );
    this.body = h('div.column', { style: { position: 'absolute', left: '22px', right: '22px', width: 'auto', bottom:'calc(var(--safe-b) + 22px)' } }, block);
    this.root.append(this.body);
    this.placeBody();
    super.enter();
    show(block);
    app.announce('Expect the No. Every no keeps the door open.');
  }

  placeBody() {
    this.body.style.top = `${Math.round(this.app.door.y1 + 26)}px`;
  }

  async exit() {
    this.app.door.visible = false;
    await super.exit();
  }
}
