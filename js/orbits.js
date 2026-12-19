// Orbital mechanics for the constellation. Every sign and every no gets a
// permanent orbit derived from its id, and positions are computed from wall
// clock time, so the constellation is the same wherever and whenever it is
// drawn (the app, the closing stage, the wallpaper).
import { hash, mulberry32, TAU } from './util.js';

// The orbital plane is tilted toward the viewer and slightly rotated.
export const DISK_TILT = 0.42;
export const DISK_ROT = -0.2;

// Colors (linear-ish rgb 0..1)
export const COLORS = {
  acted: [1.0, 0.89, 0.64], // warm white gold
  noticed: [0.73, 0.77, 1.0], // moon silver
  no: [1.0, 0.54, 0.24], // ember
  gold: [0.95, 0.77, 0.42],
  core: [1.0, 0.945, 0.81],
};

const cache = new Map();

export function orbitFor(item, kind) {
  const key = kind + ':' + item.id;
  let o = cache.get(key);
  if (o) {
    // the acted flag can't change after logging, but keep color in sync anyway
    return o;
  }
  const r = mulberry32(hash(key));
  let radius, size, color;
  if (kind === 'sign') {
    radius = 0.25 + r() * 0.19;
    size = item.acted ? 3.6 + r() * 1.4 : 2.6 + r() * 0.9;
    color = item.acted ? COLORS.acted : COLORS.noticed;
  } else {
    radius = 0.145 + r() * 0.075;
    size = 2.4 + r() * 0.9;
    color = COLORS.no;
  }
  // Kepler-ish: further out is slower. ~150s per turn at r=0.25.
  const period = 150 * Math.pow(radius / 0.25, 1.5);
  o = {
    kind,
    item,
    radius,
    size,
    color,
    w: TAU / period,
    phase: r() * TAU,
    tilt: DISK_TILT + (r() - 0.5) * 0.06,
    twinkle: 0.6 + r() * 1.8,
    seed: r() * 100,
  };
  cache.set(key, o);
  return o;
}

// Position at time t (seconds). m = min(viewport w, h) in the target units.
export function orbitPos(o, t, cx, cy, m, spread = 1, out = {}) {
  const th = o.phase + o.w * t;
  const R = o.radius * m * spread;
  const x = Math.cos(th) * R;
  const y = Math.sin(th) * R * o.tilt;
  const ca = Math.cos(DISK_ROT), sa = Math.sin(DISK_ROT);
  out.x = cx + x * ca - y * sa;
  out.y = cy + x * sa + y * ca;
  out.depth = Math.sin(th); // +1 nearest the viewer (lower half), -1 behind
  return out;
}

export const nowSeconds = () => Date.now() / 1000;
