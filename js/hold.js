// Touch-and-hold. Nothing in the ritual advances on a tap.
import { h, clamp } from './util.js';
import { sound, buzz } from './audio.js';

// Wire press-and-hold on any element: pointer (touch, pen, mouse) and keyboard
// (Space or Enter held), with the browser's long-press menu suppressed.
export function bindHold(el, { onDown, onUp }) {
  let active = null;
  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (active !== null) return;
    e.preventDefault();
    active = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    sound.ensure();
    onDown?.(e);
  };
  const up = (e) => {
    if (active === null || (e.pointerId !== undefined && e.pointerId !== active)) return;
    active = null;
    onUp?.(e);
  };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  let keyHeld = false;
  el.addEventListener('keydown', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !keyHeld) {
      e.preventDefault();
      keyHeld = true;
      sound.ensure();
      onDown?.(e);
    }
  });
  el.addEventListener('keyup', (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && keyHeld) {
      keyHeld = false;
      onUp?.(e);
    }
  });
  el.addEventListener('blur', () => {
    if (keyHeld) {
      keyHeld = false;
      onUp?.();
    }
  });
}

const R = 25;
const C = 2 * Math.PI * R;

// The seal: a small point of light with a ring that fills while held.
export class Seal {
  constructor({ label, duration = 1.8, onComplete, onStart, onBlocked, enabled = true }) {
    this.duration = duration;
    this.progress = 0;
    this.holding = false;
    this.done = false;
    this.enabled = enabled;
    this.onComplete = onComplete;
    this.onBlocked = onBlocked;
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '-32 -32 64 64');
    svg.setAttribute('aria-hidden', 'true');
    const mk = (tag, attrs) => {
      const e = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      svg.append(e);
      return e;
    };
    mk('circle', { class: 'seal-track', r: R, cx: 0, cy: 0 });
    this.fill = mk('circle', {
      class: 'seal-fill',
      r: R,
      cx: 0,
      cy: 0,
      'stroke-dasharray': C.toFixed(2),
      'stroke-dashoffset': C.toFixed(2),
      transform: 'rotate(-90)',
    });
    mk('circle', { class: 'seal-dot', r: 3.2, cx: 0, cy: 0 });
    this.labelEl = h('span.seal-label', label);
    this.el = h('button.seal', { type: 'button', 'aria-label': `${label}. Press and hold.` }, h('span.seal-mark', svg), this.labelEl);
    if (!enabled) this.el.classList.add('disabled');
    bindHold(this.el, {
      onDown: () => {
        if (this.done) return;
        if (!this.enabled) {
          this.onBlocked?.();
          return;
        }
        this.holding = true;
        this.el.classList.add('holding');
        buzz(8);
        onStart?.();
      },
      onUp: () => {
        this.holding = false;
        this.el.classList.remove('holding');
      },
    });
  }

  setLabel(text) {
    this.labelEl.textContent = text;
    this.el.setAttribute('aria-label', `${text}. Press and hold.`);
  }

  setEnabled(on) {
    this.enabled = on;
    this.el.classList.toggle('disabled', !on);
    this.el.setAttribute('aria-disabled', on ? 'false' : 'true');
  }

  update(dt) {
    if (this.done) return 0;
    const before = this.progress;
    if (this.holding && this.enabled) this.progress += dt / this.duration;
    else this.progress -= dt / (this.duration * 0.6);
    this.progress = clamp(this.progress);
    if (this.progress !== before) {
      this.fill.setAttribute('stroke-dashoffset', (C * (1 - this.progress)).toFixed(2));
      this.el.style.setProperty('--p', this.progress.toFixed(3));
    }
    if (this.progress >= 1) {
      this.done = true;
      this.holding = false;
      this.el.classList.remove('holding');
      this.el.classList.add('sealed');
      buzz([14, 60, 26]);
      this.onComplete?.();
    }
    return this.holding ? this.progress : 0;
  }
}
