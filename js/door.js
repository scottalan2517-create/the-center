// The door, ajar, light behind it. Every logged no opens it a little wider,
// and it never closes. Drawn in perspective on its own 2D canvas above the sky.
import { approach, clamp, easeOutCubic, TAU } from './util.js';

export function doorAngle(n) {
  // radians: ~7 degrees ajar with no nos, approaching ~72 degrees
  return 0.12 + (1.26 - 0.12) * (1 - Math.exp(-n / 7));
}

export class Door {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.angle = doorAngle(0);
    this.from = this.angle;
    this.to = this.angle;
    this.tweenT = 1;
    this.tweenDur = 2.8;
    this.flare = 0;
    this.visible = false;
    this.alpha = 0;
    this.time = 0;
    this.motes = Array.from({ length: 60 }, () => ({ u: Math.random(), v: Math.random(), s: 0.6 + Math.random() * 1.6, sp: 0.01 + Math.random() * 0.02, ph: Math.random() * TAU }));
    this.embers = [];
    this.resize();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.scale = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(w * this.scale);
    this.canvas.height = Math.round(h * this.scale);
    this.w = w;
    this.h = h;
    this.layout();
  }

  layout() {
    const { w, h } = this;
    const H = Math.min(h * 0.4, w * 0.95);
    const W = H * 0.44;
    this.x0 = (w - W) / 2;
    this.x1 = this.x0 + W;
    this.y0 = h * 0.14;
    this.y1 = this.y0 + H;
    this.W = W;
    this.H = H;
    this.vx = w / 2;
    this.vy = this.y0 + H * 0.52;
    this.f = H * 2.3;
  }

  // where the center light should sit (behind the door)
  get lightPoint() {
    return { x: this.vx / this.w, y: (this.y0 + this.H * 0.45) / this.h };
  }

  setCount(n, instant = false) {
    const a = doorAngle(n);
    if (instant) {
      this.angle = this.from = this.to = a;
      this.tweenT = 1;
    } else {
      this.from = this.angle;
      this.to = a;
      this.tweenT = 0;
    }
  }

  // Embers flying from a point (the logged no) into the gap of light.
  ignite(x, y, n = 90) {
    const g = this.gap();
    for (let i = 0; i < n; i++) {
      this.embers.push({
        sx: x + (Math.random() - 0.5) * 160,
        sy: y + (Math.random() - 0.5) * 18,
        kx: x + (Math.random() - 0.5) * 260,
        ky: Math.min(y, g.y) - 40 - Math.random() * 120,
        ex: g.x + (Math.random() - 0.5) * g.w * 0.8,
        ey: g.y + (Math.random() - 0.5) * this.H * 0.5,
        t: -Math.random() * 0.7,
        dur: 1.4 + Math.random() * 0.9,
        s: 1 + Math.random() * 2.2,
      });
    }
  }

  // free edge of the door, projected
  edge() {
    const X = this.x0 + this.W * Math.cos(this.angle);
    const Z = this.W * Math.sin(this.angle);
    const k = this.f / (this.f - Z);
    return {
      x: this.vx + (X - this.vx) * k,
      top: this.vy + (this.y0 - this.vy) * k,
      bot: this.vy + (this.y1 - this.vy) * k,
    };
  }

  gap() {
    const e = this.edge();
    const l = clamp(e.x, this.x0, this.x1);
    return { x: (l + this.x1) / 2, y: (this.y0 + this.y1) / 2, w: Math.max(2, this.x1 - l), l };
  }

  update(dt) {
    this.time += dt;
    this.alpha = approach(this.alpha, this.visible ? 1 : 0, 1.6, dt);
    if (this.tweenT < 1) {
      this.tweenT = Math.min(1, this.tweenT + dt / this.tweenDur);
      this.angle = this.from + (this.to - this.from) * easeOutCubic(this.tweenT);
    }
    this.flare = approach(this.flare, 0, 0.9, dt);
    for (const m of this.motes) {
      m.v -= m.sp * dt;
      m.ph += dt * 0.6;
      if (m.v < 0) {
        m.v = 1;
        m.u = Math.random();
      }
    }
    for (const e of this.embers) {
      const before = e.t;
      e.t += dt / e.dur;
      if (before < 1 && e.t >= 1) this.flare = Math.min(1.6, this.flare + 0.025);
    }
    this.embers = this.embers.filter((e) => e.t < 1.05);
  }

  render() {
    const c = this.ctx;
    if (this.alpha < 0.01) {
      if (!this.cleared) {
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.cleared = true;
      }
      return;
    }
    this.cleared = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.setTransform(this.scale, 0, 0, this.scale, 0, 0);
    c.globalAlpha = this.alpha;
    const { x0, x1, y0, y1, H, vx } = this;
    const e = this.edge();
    const gl = clamp(e.x, x0, x1);
    const gapW = Math.max(0, x1 - gl);
    const open = clamp(gapW / this.W);
    const L = 0.75 + this.flare * 0.5 + 0.08 * Math.sin(this.time * 1.7);

    c.globalCompositeOperation = 'lighter';

    // light leaking around the frame
    const gx = (gl + x1) / 2, gy = (y0 + y1) / 2;
    let rg = c.createRadialGradient(gx, gy, 0, gx, gy, H * 0.9);
    rg.addColorStop(0, `rgba(242,196,107,${0.16 * L * (0.4 + open)})`);
    rg.addColorStop(1, 'rgba(242,196,107,0)');
    c.fillStyle = rg;
    c.fillRect(gx - H, gy - H, H * 2, H * 2);

    // rays from the gap
    c.save();
    for (let i = 0; i < 7; i++) {
      const a = -0.9 + i * 0.3 + Math.sin(this.time * 0.2 + i) * 0.03;
      const len = H * (0.9 + 0.4 * Math.sin(i * 2.1));
      const spread = 0.05 + open * 0.06;
      c.fillStyle = `rgba(255,226,160,${0.025 * L * (0.5 + open)})`;
      c.beginPath();
      c.moveTo(gx, gy);
      c.lineTo(gx + Math.cos(a - spread) * len, gy + Math.sin(a - spread) * len * 0.6 + H * 0.3);
      c.lineTo(gx + Math.cos(a + spread) * len, gy + Math.sin(a + spread) * len * 0.6 + H * 0.3);
      c.closePath();
      c.fill();
    }
    c.restore();

    // the light in the doorway
    if (gapW > 0.5) {
      const lg = c.createLinearGradient(gl, 0, x1, 0);
      lg.addColorStop(0, `rgba(255,244,214,${0.95 * L})`);
      lg.addColorStop(0.35, `rgba(255,220,150,${0.75 * L})`);
      lg.addColorStop(1, `rgba(242,180,90,${0.5 * L})`);
      c.fillStyle = lg;
      c.fillRect(gl, y0, gapW, H);
    }

    // spill across the floor, widening toward the viewer
    const D = this.h - y1;
    const sp = 1.35 + open * 0.5;
    const fl = gl + (gl - vx) * 0.15;
    c.beginPath();
    c.moveTo(gl, y1);
    c.lineTo(x1, y1);
    c.lineTo(x1 + (x1 - vx) * sp + gapW * 0.4, y1 + D);
    c.lineTo(fl + (gl - vx) * sp * 0.6 - gapW * 0.3, y1 + D);
    c.closePath();
    const fg = c.createLinearGradient(0, y1, 0, y1 + D * 0.85);
    fg.addColorStop(0, `rgba(255,214,140,${0.42 * L * (0.35 + open)})`);
    fg.addColorStop(1, 'rgba(255,214,140,0)');
    c.fillStyle = fg;
    c.fill();

    // dust motes drifting in the beam
    for (const m of this.motes) {
      const yy = y0 + m.v * (H + D * 0.6);
      const inDoor = yy <= y1;
      const left = inDoor ? gl : gl + (gl - vx) * sp * 0.6 * ((yy - y1) / D);
      const right = inDoor ? x1 : x1 + (x1 - vx) * sp * ((yy - y1) / D);
      const xx = left + (right - left) * m.u + Math.sin(m.ph) * 3;
      const a = (inDoor ? 0.55 : 0.35 * (1 - (yy - y1) / D)) * L;
      c.fillStyle = `rgba(255,236,190,${a})`;
      c.beginPath();
      c.arc(xx, yy, m.s * 0.6, 0, TAU);
      c.fill();
    }

    // frame and threshold, lit from within. Drawn before the door so the
    // panel, swinging toward the viewer, hides the parts it passes in front of.
    c.strokeStyle = `rgba(242,196,107,${0.22 * L})`;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x0, y1);
    c.lineTo(x0, y0);
    c.lineTo(x1, y0);
    c.lineTo(x1, y1);
    c.stroke();
    c.strokeStyle = `rgba(255,226,160,${0.5 * L})`;
    c.beginPath();
    c.moveTo(x1, y0);
    c.lineTo(x1, y1);
    c.stroke();
    c.strokeStyle = `rgba(255,214,140,${0.3 * L})`;
    c.beginPath();
    c.moveTo(x0 - 8, y1 + 0.5);
    c.lineTo(x1 + 8, y1 + 0.5);
    c.stroke();

    c.globalCompositeOperation = 'source-over';

    // the door itself: front face, dark, warming faintly toward the free edge
    const pg = c.createLinearGradient(x0, 0, e.x, 0);
    pg.addColorStop(0, '#090a1e');
    pg.addColorStop(0.75, '#12102a');
    pg.addColorStop(1, '#1d1630');
    c.fillStyle = pg;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(e.x, e.top);
    c.lineTo(e.x, e.bot);
    c.lineTo(x0, y1);
    c.closePath();
    c.fill();
    // panel inset, barely there
    c.strokeStyle = 'rgba(242,196,107,0.08)';
    c.lineWidth = 1;
    const inset = (t, s) => [x0 + (e.x - x0) * t, y0 + (e.top - y0) * t + (y1 - y0 + (e.bot - e.top - (y1 - y0)) * t) * s];
    for (const [a, b] of [[0.18, 0.08], [0.18, 0.55]]) {
      const p1 = inset(a, b), p2 = inset(1 - a, b), p3 = inset(1 - a, b + 0.36), p4 = inset(a, b + 0.36);
      c.beginPath();
      c.moveTo(...p1);
      c.lineTo(...p2);
      c.lineTo(...p3);
      c.lineTo(...p4);
      c.closePath();
      c.stroke();
    }

    c.globalCompositeOperation = 'lighter';
    // top and bottom of the door, grazed by the light: they carry the perspective
    const rim = c.createLinearGradient(x0, 0, e.x, 0);
    rim.addColorStop(0, 'rgba(255,220,150,0)');
    rim.addColorStop(1, `rgba(255,220,150,${0.3 * L})`);
    c.strokeStyle = rim;
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(e.x, e.top);
    c.moveTo(x0, y1);
    c.lineTo(e.x, e.bot);
    c.stroke();
    // the door's edge catching the light
    c.strokeStyle = `rgba(255,230,170,${0.7 * L})`;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(e.x, e.top);
    c.lineTo(e.x, e.bot);
    c.stroke();

    // embers: a no becoming fuel
    for (const em of this.embers) {
      if (em.t <= 0) continue;
      const t = clamp(em.t);
      const k = easeOutCubic(t);
      const u = 1 - k;
      const x = u * u * em.sx + 2 * u * k * em.kx + k * k * em.ex;
      const y = u * u * em.sy + 2 * u * k * em.ky + k * k * em.ey;
      const a = Math.sin(Math.PI * t) * 0.9;
      c.fillStyle = `rgba(255,${(140 + 90 * k) | 0},${(60 + 80 * k) | 0},${a})`;
      c.beginPath();
      c.arc(x, y, em.s * (1.2 - t * 0.5), 0, TAU);
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
  }
}
