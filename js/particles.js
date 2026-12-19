// Particle layers. Each layer has update(dt, sky) and write(buf, offset, room, sky).
import { put } from './sky.js';
import { approach, clamp, easeInOutCubic, mulberry32, smoothstep, TAU } from './util.js';
import { orbitFor, orbitPos, nowSeconds, COLORS } from './orbits.js';

const GOLD = COLORS.gold;
// Letters overlap additively, so the called particles aim a little deeper than
// candle gold: the overlap lifts them back toward warm white, not silver.
const INK = [1.0, 0.8, 0.5];

// ---------------------------------------------------------------------------
// Dust: a faint starfield with depth, plus a few slow motes.
export class Dust {
  constructor(n = 230, motes = 34, seed = 3) {
    const r = mulberry32(seed);
    this.stars = [];
    for (let i = 0; i < n; i++) {
      const warm = r() < 0.14;
      this.stars.push({
        x: r(),
        y: r(),
        size: 1.1 + Math.pow(r(), 3) * 2.6,
        base: 0.25 + r() * 0.55,
        tw: 0.3 + r() * 1.6,
        ph: r() * TAU,
        depth: 0.2 + r() * 0.8,
        col: warm ? [1, 0.86, 0.62] : [0.78 + r() * 0.1, 0.82 + r() * 0.08, 1],
      });
    }
    this.motes = [];
    for (let i = 0; i < motes; i++) {
      this.motes.push({ x: r(), y: r(), v: 0.004 + r() * 0.01, sway: r() * TAU, size: 1.6 + r() * 1.6 });
    }
    this.alpha = 0;
    this.talpha = 1;
  }
  update(dt) {
    this.alpha = approach(this.alpha, this.talpha, 1.2, dt);
    for (const m of this.motes) {
      m.y -= m.v * dt;
      m.sway += dt * 0.3;
      if (m.y < -0.02) {
        m.y = 1.02;
        m.x = Math.random();
      }
    }
  }
  write(buf, off, room, sky) {
    if (this.alpha < 0.01) return 0;
    const { w, h, time } = sky;
    let n = 0;
    for (const s of this.stars) {
      if (n >= room) break;
      const a = s.base * (0.55 + 0.45 * Math.sin(time * s.tw + s.ph)) * this.alpha;
      put(buf, off + n++, s.x * w + sky.par.x * s.depth, s.y * h + sky.par.y * s.depth, s.size * 2.4, s.col[0], s.col[1], s.col[2], a * 0.8);
    }
    for (const m of this.motes) {
      if (n >= room) break;
      const x = (m.x + Math.sin(m.sway) * 0.01) * w;
      put(buf, off + n++, x, m.y * h, m.size * 2.2, GOLD[0], GOLD[1], GOLD[2], 0.16 * this.alpha);
    }
    return n;
  }
}

// ---------------------------------------------------------------------------
// MantraField: particles stream out of the center riding the radiating rings,
// and are called, letter by letter, into the glyphs of the mantra.
export class MantraField {
  constructor(raster, origin, { ringOnly = 380, seed = 5 } = {}) {
    this.raster = raster;
    this.ox = origin.x;
    this.oy = origin.y;
    const N = raster.count;
    const total = N + ringOnly;
    this.n = total;
    this.N = N;
    const r = mulberry32(seed);
    this.tx = new Float32Array(total);
    this.ty = new Float32Array(total);
    this.letter = new Int16Array(total);
    this.emerge = new Float32Array(total);
    this.wave = new Float32Array(total);
    this.ang = new Float32Array(total);
    this.spin = new Float32Array(total);
    this.s = new Float32Array(total);
    this.bulge = new Float32Array(total);
    this.tw = new Float32Array(total);
    this.vx = new Float32Array(total);
    this.vy = new Float32Array(total);
    const S = raster.samples;
    for (let i = 0; i < total; i++) {
      if (i < N) {
        this.tx[i] = S[i * 4];
        this.ty[i] = S[i * 4 + 1];
        this.letter[i] = S[i * 4 + 3];
      } else {
        this.letter[i] = -1;
      }
      this.emerge[i] = r() * 0.32;
      this.wave[i] = Math.floor(r() * 5) * 0.2 + (r() - 0.5) * 0.03;
      this.ang[i] = r() * TAU;
      this.spin[i] = (r() - 0.5) * 0.25;
      this.bulge[i] = (r() - 0.5) * 0.5;
      this.tw[i] = r() * TAU;
      this.vx[i] = (r() - 0.5) * 30;
      this.vy[i] = -12 - r() * 40;
    }
    const K = Math.max(1, raster.letters);
    this.pk = new Float32Array(K);
    for (let k = 0; k < K; k++) this.pk[k] = 0.08 + 0.78 * (K === 1 ? 0 : k / (K - 1));
    // particle size so neighbouring cores touch and letters read as solid
    this.size = Math.max(4.2, (raster.sampleStep || 2) * 2.4);
    this.progress = 0;
    this.hold = 0;
    this.complete = false;
    this.alpha = 1;
    this.textAlpha = 1;
    this.flight = 1.05;
    this.dispersing = false;
    this.dispT = 0;
  }

  get ready() {
    return this.complete;
  }

  disperse() {
    this.dispersing = true;
    this.dispT = 0;
  }

  update(dt) {
    if (this.dispersing) this.dispT += dt;
    const p = this.progress;
    const f = this.flight;
    for (let i = 0; i < this.n; i++) {
      const L = this.letter[i];
      const called = L >= 0 && (this.complete || p >= this.pk[L]);
      const s = this.s[i] + (called ? dt / f : -dt / (f * 0.8));
      this.s[i] = s < 0 ? 0 : s > 1 ? 1 : s;
    }
  }

  write(buf, off, room, sky) {
    if (this.alpha < 0.005) return 0;
    const cx = sky.cx, cy = sky.cy, m = sky.m, ph = sky.ring.phase, t = sky.time;
    const p = this.progress;
    const free = (0.35 + 0.65 * this.hold) * this.alpha;
    const disp = this.dispersing ? this.dispT : 0;
    const dispFade = this.dispersing ? clamp(1 - disp / 2.2) : 1;
    const count = Math.min(this.n, room);
    let n = 0;
    for (let i = 0; i < count; i++) {
      let pr = (ph + this.wave[i] + 1) % 1;
      const rr = pr * 0.8 * m;
      const a = this.ang[i] + t * this.spin[i];
      const fx = cx + Math.cos(a) * rr;
      const fy = cy + Math.sin(a) * rr;
      const ringA = Math.pow(1 - pr, 1.4) * smoothstep(0, 0.06, pr);
      const e0 = this.emerge[i];
      const em = smoothstep(e0, e0 + 0.05, p);
      const tw = 0.8 + 0.2 * Math.sin(t * 2.3 + this.tw[i]);
      if (this.letter[i] < 0) {
        const al = ringA * em * free * 0.75 * dispFade;
        if (al < 0.01) continue;
        put(buf, off + n++, fx, fy, 3.2, GOLD[0], GOLD[1], GOLD[2], al);
        continue;
      }
      const e = easeInOutCubic(this.s[i]);
      let tx = this.ox + this.tx[i];
      let ty = this.oy + this.ty[i];
      if (disp > 0) {
        tx += this.vx[i] * disp;
        ty += this.vy[i] * disp - disp * disp * 6;
      }
      const dx = tx - fx, dy = ty - fy;
      const b = Math.sin(Math.PI * e) * this.bulge[i];
      const x = fx + dx * e - dy * b;
      const y = fy + dy * e + dx * b;
      const alFree = ringA * em * free;
      const al = (alFree + (1 * this.textAlpha * this.alpha - alFree) * e) * tw * dispFade;
      if (al < 0.01) continue;
      const cr = GOLD[0] + (INK[0] - GOLD[0]) * e;
      const cg = GOLD[1] + (INK[1] - GOLD[1]) * e;
      const cb = GOLD[2] + (INK[2] - GOLD[2]) * e;
      put(buf, off + n++, x, y, 3.2 + (this.size - 3.2) * e, cr, cg, cb, al);
    }
    return n;
  }
}

// ---------------------------------------------------------------------------
// Flow: a pool of short-lived sparks. Either drifting (velocity, gravity, drag)
// or seeking a target along a curve (the center, by default).
export class Flow {
  constructor(cap = 1000) {
    this.cap = cap;
    const F = () => new Float32Array(cap);
    this.x = F(); this.y = F(); this.vx = F(); this.vy = F();
    this.life = F(); this.max = F(); this.size = F();
    this.r = F(); this.g = F(); this.b = F(); this.a = F();
    this.grav = F(); this.drag = F();
    this.seek = new Uint8Array(cap);
    this.sx = F(); this.sy = F(); this.kx = F(); this.ky = F(); this.ex = F(); this.ey = F();
    this.toCenter = new Uint8Array(cap);
    this.next = 0;
    this.arrived = 0;
  }
  emit(o) {
    const n = o.n || 1;
    const col = o.color || GOLD;
    for (let j = 0; j < n; j++) {
      const i = this.next;
      this.next = (this.next + 1) % this.cap;
      const sp = o.spread || 0;
      const x = o.x + (Math.random() - 0.5) * sp * 2;
      const y = o.y + (Math.random() - 0.5) * (o.spreadY ?? sp) * 2;
      this.x[i] = x;
      this.y[i] = y;
      const vs = o.vSpread || 0;
      const ang = Math.random() * TAU;
      this.vx[i] = (o.vx || 0) + Math.cos(ang) * vs * Math.random();
      this.vy[i] = (o.vy || 0) + Math.sin(ang) * vs * Math.random();
      const life = (o.life || 1.5) + (Math.random() - 0.5) * (o.lifeSpread || 0);
      this.life[i] = life;
      this.max[i] = life;
      this.size[i] = (o.size || 3) * (0.75 + Math.random() * 0.5);
      this.r[i] = col[0]; this.g[i] = col[1]; this.b[i] = col[2];
      this.a[i] = o.alpha ?? 1;
      this.grav[i] = o.gravity || 0;
      this.drag[i] = o.drag || 0;
      this.seek[i] = o.seek ? 1 : 0;
      this.toCenter[i] = o.seek === 'center' ? 1 : 0;
      if (o.seek) {
        this.sx[i] = x;
        this.sy[i] = y;
        const tx = o.seek === 'center' ? 0 : o.seek.x;
        const ty = o.seek === 'center' ? 0 : o.seek.y;
        this.ex[i] = tx;
        this.ey[i] = ty;
        // control point: off to one side for a curved path
        const bend = (Math.random() - 0.5) * (o.bend ?? 120);
        this.kx[i] = x + bend;
        this.ky[i] = y + (o.lift ?? -40) + (Math.random() - 0.5) * 40;
      }
    }
  }
  update(dt, sky) {
    for (let i = 0; i < this.cap; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.seek[i]) {
        if (this.life[i] <= 0) this.arrived++;
        continue;
      }
      this.vy[i] += this.grav[i] * dt;
      const d = Math.exp(-this.drag[i] * dt);
      this.vx[i] *= d;
      this.vy[i] *= d;
      this.x[i] += this.vx[i] * dt;
      this.y[i] += this.vy[i] * dt;
    }
    this._cx = sky.cx;
    this._cy = sky.cy;
  }
  write(buf, off, room, sky) {
    let n = 0;
    const cx = sky.cx, cy = sky.cy;
    for (let i = 0; i < this.cap && n < room; i++) {
      const life = this.life[i];
      if (life <= 0) continue;
      const k = 1 - life / this.max[i]; // 0 -> 1 over lifetime
      let x = this.x[i], y = this.y[i], al;
      if (this.seek[i]) {
        const e = easeInOutCubic(k);
        const ex = this.toCenter[i] ? cx : this.ex[i];
        const ey = this.toCenter[i] ? cy : this.ey[i];
        const u = 1 - e;
        x = u * u * this.sx[i] + 2 * u * e * this.kx[i] + e * e * ex;
        y = u * u * this.sy[i] + 2 * u * e * this.ky[i] + e * e * ey;
        al = this.a[i] * smoothstep(0, 0.12, k) * (1 - smoothstep(0.85, 1, k) * 0.6);
      } else {
        al = this.a[i] * smoothstep(0, 0.1, k) * (1 - smoothstep(0.55, 1, k));
      }
      if (al < 0.01) continue;
      put(buf, off + n++, x, y, this.size[i], this.r[i], this.g[i], this.b[i], al);
    }
    return n;
  }
  takeArrivals() {
    const a = this.arrived;
    this.arrived = 0;
    return a;
  }
}

// ---------------------------------------------------------------------------
// OrbitLayer: every logged sign (stars) and no (embers) orbiting the center.
const MAX_SIGNS = 500;
const MAX_NOS = 300;

export class OrbitLayer {
  constructor(data) {
    this.data = data;
    this.alpha = 0;
    this.talpha = 0;
    this.spread = 1;
    this.tspread = 1;
    this.threads = 0;
    this.tthreads = 0;
    this.emph = 1; // star size and glow; Receive turns it up
    this.temph = 1;
    this.arrivals = new Map();
    this.hits = [];
    this.tmp = {};
  }
  update(dt) {
    this.alpha = approach(this.alpha, this.talpha, 1.3, dt);
    this.spread = approach(this.spread, this.tspread, 1.2, dt);
    this.threads = approach(this.threads, this.tthreads, 0.8, dt);
    this.emph = approach(this.emph, this.temph, 0.9, dt);
  }
  arrive(item, kind, from, dur = 2.6) {
    this.arrivals.set(kind + ':' + item.id, { x: from.x, y: from.y, t0: performance.now(), dur: dur * 1000 });
  }
  write(buf, off, room, sky) {
    this.hits.length = 0;
    if (this.alpha < 0.005) return 0;
    const t = nowSeconds();
    const { cx, cy, m } = sky;
    const now = performance.now();
    const signs = this.data.signs.slice(-MAX_SIGNS);
    const nos = this.data.nos.slice(-MAX_NOS);
    let n = 0;
    const p = this.tmp;
    const draw = (item, kind) => {
      const o = orbitFor(item, kind);
      orbitPos(o, t, cx, cy, m, this.spread, p);
      let x = p.x, y = p.y;
      const key = kind + ':' + item.id;
      const arr = this.arrivals.get(key);
      let arrive = 1;
      if (arr) {
        const k = clamp((now - arr.t0) / arr.dur);
        const e = easeInOutCubic(k);
        const lift = Math.sin(Math.PI * e) * -60;
        x = arr.x + (x - arr.x) * e;
        y = arr.y + (y - arr.y) * e + lift;
        arrive = 0.6 + 0.4 * e;
        if (k >= 1) this.arrivals.delete(key);
      }
      const df = 0.6 + 0.4 * (p.depth * 0.5 + 0.5);
      let tw;
      if (kind === 'no') {
        tw = 0.72 + 0.18 * Math.sin(sky.time * 3.1 + o.seed) + 0.1 * Math.sin(sky.time * 7.7 + o.seed * 2);
      } else {
        tw = 0.84 + 0.16 * Math.sin(sky.time * o.twinkle + o.seed);
      }
      const a = this.alpha * df * arrive;
      const c = o.color;
      // Bigger and haloed, so the person's own stars never read as background dust.
      const sz = o.size * df * this.emph;
      if (n < room) put(buf, off + n++, x, y, sz * 7.5, c[0], c[1], c[2], a * 0.13 * this.emph);
      if (n < room) put(buf, off + n++, x, y, sz * 2.7, c[0], c[1], c[2], a * tw);
      this.hits.push({ x, y, item, kind });
    };
    for (const item of nos) draw(item, 'no');
    for (const item of signs) draw(item, 'sign');

    // Threads of light between consecutive signs: a constellation drawn in dots.
    if (this.threads > 0.01) {
      const pts = this.hits.filter((hh) => hh.kind === 'sign');
      for (let i = 1; i < pts.length && n < room; i++) {
        const a = pts[i - 1], b = pts[i];
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const k = Math.max(2, Math.min(18, Math.floor(dist / 12)));
        for (let j = 1; j < k && n < room; j++) {
          const u = j / k;
          put(buf, off + n++, a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, 2.8, GOLD[0], GOLD[1], GOLD[2], 0.34 * this.threads * this.alpha);
        }
      }
    }
    return n;
  }
  hitTest(x, y, radius = 30) {
    let best = null, bd = radius;
    for (const hh of this.hits) {
      const d = Math.hypot(hh.x - x, hh.y - y);
      if (d < bd) {
        bd = d;
        best = hh;
      }
    }
    return best;
  }
}
