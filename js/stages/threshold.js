import { Stage } from './base.js';
import { h, show } from '../util.js';
import * as D from '../data.js';

// Home: the center, its ring of practice, the constellation, and the way in.
export class Threshold extends Stage {
  setup() {
    const { sky, orbits, dust, sound, period } = this.app;
    sky.setCenter(0.5, 0.42, { i: 1, s: 1 });
    sky.ring.tamp = 0;
    sky.streak.tvis = 1;
    sky.streak.fill = D.streakFill();
    sky.streak.glow = D.streakGlow();
    sky.tdawn = period === 'morning' ? 1 : 0;
    orbits.talpha = 0.85;
    orbits.tspread = 1;
    orbits.tthreads = 0;
    orbits.temph = 1;
    dust.talpha = 1;
    sound.stop();
  }

  enter() {
    const { app } = this;
    const period = app.period;
    const kept = D.keptToday(period);
    const both = D.keptToday('morning') && D.keptToday('evening');
    const first = Object.keys(D.data.days).length === 0;
    let greet;
    if (both) greet = 'Both rituals kept today.';
    else if (kept) greet = period === 'morning' ? 'This morning’s ritual is kept.' : 'This evening’s ritual is kept.';
    else if (first) greet = 'Your center is here.';
    else greet = period === 'morning' ? 'Good morning.' : 'Good evening.';

    const seal = this.seal({
      label: kept ? 'Hold to return to the center' : `Hold to begin the ${period} ritual`,
      duration: 1.6,
      onComplete: () => app.startRitual(),
    });

    const tools = h(
      'nav.tools',
      { 'aria-label': 'More' },
      h('button.quiet', { type: 'button', onclick: () => app.pocket() }, 'Pocket'),
      h('button.quiet', { type: 'button', onclick: () => app.openWallpaper() }, 'Wallpaper'),
      h('button.quiet', { type: 'button', onclick: () => app.openSettings() }, 'Settings'),
      app.canInstall() ? h('button.quiet', { type: 'button', onclick: () => app.install() }, 'Install') : null
    );

    this.root.append(
      h('h1.wordmark', 'THE CENTER'),
      h('p.greet', greet),
      h('div.grow-2'),
      seal.el,
      tools
    );
    super.enter();
    app.announce(`${greet} Press and hold the seal to begin.`);
  }
}

export class Intro extends Stage {
  setup() {
    const { sky, orbits, dust } = this.app;
    sky.setCenter(0.5, 0.26, { i: 0.65, s: 0.8 });
    sky.streak.tvis = 0;
    orbits.talpha = 0;
    dust.talpha = 0.6;
  }

  enter() {
    this.lines = [
      'In 1921, Genevieve Behrend wrote down what Thomas Troward had taught her.',
      'That your mind is a center through which a creative power works.',
      'That a desire, seen exactly and held steadily, begins to take form.',
      'This is a place to practice it, each morning and each evening.',
    ];
    this.i = -1;
    this.lineEl = null;
    const zone = h('div.pocket-zone', { onclick: () => this.advance() });
    const skip = h('button.quiet.skip', { type: 'button', onclick: (e) => { e.stopPropagation(); this.finish(); } }, 'Skip');
    this.root.append(zone, skip);
    super.enter();
    this.advance();
  }

  advance() {
    if (this.busy) return;
    this.i++;
    if (this.i >= this.lines.length) return this.finish();
    this.busy = true;
    const el = h('p.intro-line.fade', this.lines[this.i]);
    const old = this.lineEl;
    this.lineEl = el;
    if (old) old.classList.remove('shown');
    this.later(old ? 900 : 200, () => {
      old?.remove();
      this.root.append(el);
      show(el);
      this.app.announce(this.lines[this.i]);
      this.busy = false;
    });
    clearTimeout(this.auto);
    this.auto = this.later(5200, () => this.advance());
  }

  finish() {
    if (this.done) return;
    this.done = true;
    D.setSetting('introSeen', true);
    this.app.home();
  }
}
