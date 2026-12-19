import { h, show, sleep } from '../util.js';
import { Seal } from '../hold.js';

// A stage owns one full-screen layer of DOM and steers the shared sky.
// Lifecycle: setup() (sky targets, heavy prep, runs under the title card)
//            enter() (DOM appears) -> update(dt) each frame -> exit()
export class Stage {
  constructor(app) {
    this.app = app;
    this.sky = app.sky;
    this.root = h('section.stage');
    this.seals = [];
    this.timers = [];
    this.alive = true;
  }

  setup() {}

  enter() {
    this.app.stageEl.append(this.root);
    show(this.root);
  }

  update(dt) {
    let hold = 0;
    for (const s of this.seals) hold = Math.max(hold, s.update(dt));
    // the light leans in while you hold
    this.sky.tboost = hold * 0.45;
  }

  async exit() {
    this.alive = false;
    this.timers.forEach(clearTimeout);
    this.root.classList.remove('shown');
    this.sky.tboost = 0;
    await sleep(900);
    this.root.remove();
    this.dispose();
  }

  dispose() {}

  later(ms, fn) {
    const id = setTimeout(() => {
      if (this.alive) fn();
    }, ms);
    this.timers.push(id);
    return id;
  }

  seal(opts) {
    const s = new Seal(opts);
    this.seals.push(s);
    return s;
  }

  dropSeal(s) {
    this.seals = this.seals.filter((x) => x !== s);
  }

  // swap a block of content with a cross-fade
  async swap(oldEl, newEl, parent = this.root) {
    if (oldEl) {
      oldEl.classList.remove('shown');
      await sleep(700);
      oldEl.remove();
    }
    if (newEl) {
      parent.append(newEl);
      show(newEl);
    }
  }
}
