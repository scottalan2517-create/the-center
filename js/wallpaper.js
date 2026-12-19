// Renders the user's constellation as it stands right now, with the mantra,
// to a 1080 x 2400 PNG. The top of the image stays quiet for the lock-screen
// clock; the center sits at the middle.
import * as D from './data.js';
import { orbitFor, orbitPos, nowSeconds, COLORS } from './orbits.js';
import { mulberry32, hash, dateKey, TAU } from './util.js';
import { MANTRA_LINES } from './stages/mantra.js';

const W = 1080;
const H = 2400;

const rgba = (c, a) => `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`;

function glow(g, x, y, r, color, a) {
  const rg = g.createRadialGradient(x, y, 0, x, y, r);
  rg.addColorStop(0, rgba(color, a));
  rg.addColorStop(0.3, rgba(color, a * 0.35));
  rg.addColorStop(1, rgba(color, 0));
  g.fillStyle = rg;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

export async function renderWallpaper() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  const rnd = mulberry32(hash(dateKey()));

  // the void
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0d1031');
  bg.addColorStop(0.55, '#0a0c27');
  bg.addColorStop(1, '#05061a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // nebula
  g.globalCompositeOperation = 'screen';
  for (let i = 0; i < 7; i++) {
    const x = rnd() * W, y = H * 0.15 + rnd() * H * 0.8, r = 300 + rnd() * 700;
    const col = rnd() < 0.6 ? [0.165, 0.122, 0.322] : [0.07, 0.12, 0.32];
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, rgba(col, 0.24));
    rg.addColorStop(1, rgba(col, 0));
    g.fillStyle = rg;
    g.fillRect(0, 0, W, H);
  }

  // starfield
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 420; i++) {
    const x = rnd() * W, y = rnd() * H;
    const s = 0.6 + Math.pow(rnd(), 3) * 2.4;
    const warm = rnd() < 0.14;
    g.fillStyle = warm ? `rgba(255,220,160,${0.2 + rnd() * 0.5})` : `rgba(205,214,255,${0.15 + rnd() * 0.55})`;
    g.beginPath();
    g.arc(x, y, s, 0, TAU);
    g.fill();
  }

  // vignette
  g.globalCompositeOperation = 'source-over';
  const vg = g.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.75);
  vg.addColorStop(0, 'rgba(3,4,14,0)');
  vg.addColorStop(1, 'rgba(3,4,14,0.55)');
  g.fillStyle = vg;
  g.fillRect(0, 0, W, H);

  const cx = W / 2, cy = H * 0.5, m = W;
  const k = W / 400; // css px on a phone -> wallpaper px

  // the center
  g.globalCompositeOperation = 'lighter';
  glow(g, cx, cy, m * 0.75, COLORS.gold, 0.12);
  glow(g, cx, cy, m * 0.2, COLORS.gold, 0.4);
  glow(g, cx, cy, m * 0.045, COLORS.core, 0.95);
  g.fillStyle = 'rgba(255,248,232,1)';
  g.beginPath();
  g.arc(cx, cy, 7, 0, TAU);
  g.fill();

  // rings of practice
  const fill = D.streakFill();
  const R0 = m * 0.085, gap = m * 0.016;
  const gl = D.streakGlow();
  g.lineCap = 'round';
  for (let j = 0; j < 5; j++) {
    const f = Math.max(0, Math.min(1, fill - j));
    if (j > 0 && fill <= j) break;
    const R = R0 + j * gap;
    g.shadowColor = 'rgba(242,196,107,0.9)';
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(242,196,107,0.08)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.arc(cx, cy, R, 0, TAU);
    g.stroke();
    if (f > 0) {
      g.shadowBlur = 24;
      g.strokeStyle = `rgba(242,196,107,${0.85 * gl})`;
      g.lineWidth = 3.2;
      g.beginPath();
      g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + f * TAU);
      g.stroke();
    }
  }
  g.shadowBlur = 0;

  // the constellation, exactly where it is now
  const t = nowSeconds();
  const pts = [];
  const draw = (item, kind) => {
    const o = orbitFor(item, kind);
    const p = orbitPos(o, t, cx, cy, m, 1.0, {});
    const df = 0.6 + 0.4 * (p.depth * 0.5 + 0.5);
    glow(g, p.x, p.y, o.size * k * 3.4 * df, o.color, 0.32 * df);
    g.fillStyle = rgba(o.color, 0.95 * df);
    g.beginPath();
    g.arc(p.x, p.y, o.size * k * 0.42 * df, 0, TAU);
    g.fill();
    if (kind === 'sign') pts.push(p);
  };
  D.data.nos.slice(-300).forEach((i) => draw(i, 'no'));
  D.data.signs.slice(-500).forEach((i) => draw(i, 'sign'));
  g.fillStyle = 'rgba(242,196,107,0.16)';
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.max(2, Math.min(24, Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / 26)));
    for (let j = 1; j < n; j++) {
      g.beginPath();
      g.arc(a.x + ((b.x - a.x) * j) / n, a.y + ((b.y - a.y) * j) / n, 2.2, 0, TAU);
      g.fill();
    }
  }

  // the number, in gold
  g.globalCompositeOperation = 'source-over';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const desire = D.data.desire;
  if (desire) {
    let size = 104;
    g.font = `${size}px Goudy`;
    while (g.measureText(desire).width > W * 0.84 && size > 48) {
      size -= 4;
      g.font = `${size}px Goudy`;
    }
    g.shadowColor = 'rgba(242,196,107,0.75)';
    g.shadowBlur = 44;
    g.fillStyle = '#f2c46b';
    g.fillText(desire, cx, cy + m * 0.37);
    g.shadowBlur = 0;
    g.fillText(desire, cx, cy + m * 0.37);
  }

  // the mantra
  g.font = 'italic 62px Goudy';
  const lines = [MANTRA_LINES[0], MANTRA_LINES[1] + '.'];
  g.shadowColor = 'rgba(242,196,107,0.35)';
  g.shadowBlur = 22;
  g.fillStyle = 'rgba(237,228,207,0.92)';
  lines.forEach((l, i) => g.fillText(l, cx, H * 0.8 + i * 84));
  g.shadowBlur = 0;

  // wordmark
  g.font = '26px Goudy';
  g.fillStyle = 'rgba(242,196,107,0.5)';
  const word = 'THE CENTER';
  if ('letterSpacing' in g) {
    g.letterSpacing = '12px';
    g.fillText(word, cx + 6, H * 0.935);
    g.letterSpacing = '0px';
  } else {
    g.fillText(word.split('').join(' '), cx, H * 0.935);
  }

  // fine grain so the gradients never band
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const tg = tile.getContext('2d');
  const id = tg.createImageData(256, 256);
  for (let i = 0; i < id.data.length; i += 4) {
    const v = Math.random() * 255;
    id.data[i] = id.data[i + 1] = id.data[i + 2] = v;
    id.data[i + 3] = 10;
  }
  tg.putImageData(id, 0, 0);
  g.fillStyle = g.createPattern(tile, 'repeat');
  g.fillRect(0, 0, W, H);

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the image.'))), 'image/png'));
}
