// Rasterizes text into:
//  - a combined RGBA canvas for the GPU: R = sharp ink, G = blurred glow,
//    B = baked value noise (drives the ember dissolve), A = 255
//  - sample points on the glyphs (for particles to form or leave the words)
//  - per-line extents so the shader can "write" the text left to right.
import { makeNoise, mulberry32 } from './util.js';

const noise = makeNoise(11);
const MAX_LINES = 6;

export async function ensureFont(font) {
  try {
    await document.fonts.load(font, 'Mm');
  } catch {
    /* fall back to whatever is available */
  }
}

export function wrapLines(ctx, text, maxWidth) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (!line || ctx.measureText(test).width <= maxWidth) line = test;
    else {
      lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const makeCanvas = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};

// Pick a font size that fits `text` into at most `maxLines` lines of `maxWidth`.
export function fitSize(text, family, style, maxWidth, maxLines, startSize, minSize) {
  const ctx = makeCanvas(2, 2).getContext('2d');
  let size = startSize;
  while (size > minSize) {
    ctx.font = `${style} ${size}px ${family}`;
    if (wrapLines(ctx, text, maxWidth).length <= maxLines) break;
    size -= 1;
  }
  return size;
}

export function rasterize({
  text,
  lines: forced,
  family,
  style = '',
  size,
  lineHeight = 1.3,
  maxWidth = 320,
  scale = Math.min(window.devicePixelRatio || 1, 2),
  sampleStep = 0,
  maxSamples = 2000,
  blur = 0.2,
  baseline = 0.3,
}) {
  const font = `${style} ${size}px ${family}`.trim();
  const meas = makeCanvas(2, 2).getContext('2d');
  meas.font = font;
  let lines = forced || wrapLines(meas, text, maxWidth);
  if (lines.length > MAX_LINES) {
    lines = lines.slice(0, MAX_LINES);
  }
  const widths = lines.map((l) => meas.measureText(l).width);
  const lh = size * lineHeight;
  const padX = Math.ceil(size * 0.7);
  const padY = Math.ceil(size * 0.6);
  const W = Math.ceil(Math.max(1, ...widths) + padX * 2);
  const H = Math.ceil(lines.length * lh + padY * 2);
  const cw = Math.max(1, Math.ceil(W * scale));
  const ch = Math.max(1, Math.ceil(H * scale));

  const meta = lines.map((t, i) => {
    const x0 = (W - widths[i]) / 2;
    // character boundaries for letter-by-letter formation
    const bounds = [];
    for (let c = 0; c <= t.length; c++) bounds.push(x0 + meas.measureText(t.slice(0, c)).width);
    return { text: t, x0, x1: x0 + widths[i], y: padY + i * lh + lh * 0.5 + size * baseline, bounds };
  });

  // Sharp ink
  const sharp = makeCanvas(cw, ch);
  const s = sharp.getContext('2d', { willReadFrequently: true });
  s.scale(scale, scale);
  s.font = font;
  s.fillStyle = '#fff';
  s.textBaseline = 'alphabetic';
  for (const m of meta) s.fillText(m.text, m.x0, m.y);

  // Glow: blurred copy of the ink
  const glow = makeCanvas(cw, ch);
  const g = glow.getContext('2d', { willReadFrequently: true });
  const blurPx = Math.max(1, size * blur * scale);
  if ('filter' in g) {
    g.filter = `blur(${blurPx}px)`;
    g.drawImage(sharp, 0, 0);
    g.drawImage(sharp, 0, 0);
    g.filter = 'none';
  } else {
    g.shadowColor = '#fff';
    g.shadowBlur = blurPx * 2;
    g.drawImage(sharp, 0, 0);
  }

  const A = s.getImageData(0, 0, cw, ch).data;
  const B = g.getImageData(0, 0, cw, ch).data;
  const combined = makeCanvas(cw, ch);
  const cctx = combined.getContext('2d');
  const out = cctx.createImageData(cw, ch);
  const o = out.data;
  const nf = 1 / (size * 0.32 * scale);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      o[i] = A[i + 3];
      o[i + 1] = Math.min(255, B[i + 3] * 1.7);
      o[i + 2] = Math.round(noise(x * nf, y * nf) * 255);
      o[i + 3] = 255;
    }
  }
  cctx.putImageData(out, 0, 0);

  // Glyph samples: [x, y, noise, letterIndex]
  let samples = new Float32Array(0);
  let count = 0;
  let letters = 0;
  let usedStep = 0;
  if (sampleStep > 0) {
    // global letter indices, skipping spaces
    const letterIndex = [];
    for (const m of meta) {
      const idx = [];
      for (let c = 0; c < m.text.length; c++) idx.push(m.text[c] === ' ' ? -1 : letters++);
      letterIndex.push(idx);
    }
    let step = sampleStep;
    const collect = (dry) => {
      const rnd = mulberry32(99);
      let n = 0;
      for (let y = step * 0.5; y < H; y += step) {
        for (let x = step * 0.5; x < W; x += step) {
          const jx = x + (rnd() - 0.5) * step * 0.6;
          const jy = y + (rnd() - 0.5) * step * 0.6;
          const px = Math.min(cw - 1, Math.max(0, Math.round(jx * scale)));
          const py = Math.min(ch - 1, Math.max(0, Math.round(jy * scale)));
          const a = A[(py * cw + px) * 4 + 3];
          if (a < 120) continue;
          if (!dry) {
            const li = Math.min(meta.length - 1, Math.max(0, Math.floor((jy - padY) / lh)));
            const m = meta[li];
            let c = 0;
            while (c < m.text.length - 1 && jx >= m.bounds[c + 1]) c++;
            let L = letterIndex[li][c];
            if (L < 0) L = letterIndex[li][Math.max(0, c - 1)] ?? 0;
            const k = n * 4;
            samples[k] = jx;
            samples[k + 1] = jy;
            samples[k + 2] = o[(py * cw + px) * 4 + 2] / 255;
            samples[k + 3] = Math.max(0, L);
          }
          n++;
        }
      }
      return n;
    };
    let n = collect(true);
    let guard = 0;
    while (n > maxSamples && guard++ < 6) {
      step *= Math.sqrt(n / maxSamples) * 1.02;
      n = collect(true);
    }
    samples = new Float32Array(n * 4);
    count = collect(false);
    usedStep = step;
  }

  // Per-line data for the writing reveal, in texture uv
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const lineData = new Float32Array(MAX_LINES * 4);
  let cum = 0;
  meta.forEach((m, i) => {
    lineData[i * 4] = m.x0 / W;
    lineData[i * 4 + 1] = m.x1 / W;
    lineData[i * 4 + 2] = cum / total;
    lineData[i * 4 + 3] = widths[i] / total;
    cum += widths[i];
  });

  return {
    canvas: combined,
    sharp,
    w: W,
    h: H,
    scale,
    size,
    lh,
    padX,
    padY,
    lines: meta,
    nLines: meta.length,
    lineData,
    padUv: padY / H,
    lineHUv: lh / H,
    samples,
    count,
    letters,
    sampleStep: usedStep,
  };
}

// Where the writing nib is for a given reveal value, in raster-local css px.
export function nibAt(raster, reveal) {
  const ld = raster.lineData;
  for (let i = 0; i < raster.nLines; i++) {
    const start = ld[i * 4 + 2], len = ld[i * 4 + 3];
    if (reveal <= start + len || i === raster.nLines - 1) {
      const p = Math.min(1, Math.max(0, (reveal - start) / (len || 1)));
      const m = raster.lines[i];
      return { x: m.x0 + (m.x1 - m.x0) * p, y: m.y - raster.size * 0.25, line: i, p };
    }
  }
  return { x: 0, y: 0, line: 0, p: 0 };
}
