import { rasterize } from '../text.js';
import { MantraField } from '../particles.js';
import { clamp, reducedMotion } from '../util.js';

export const MANTRA = 'My mind is a center of Divine operation';
export const MANTRA_LINES = ['My mind is a center', 'of Divine operation'];
export const CLOSING = ['The best there is, is mine.', 'There is no limit to me.'];

// Build the mantra as a texture plane plus a particle field whose particles
// pour from the center and settle into its letters.
export function buildMantra(sky, yFrac) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = '100px Goudy';
  const widest = Math.max(...MANTRA_LINES.map((l) => ctx.measureText(l).width));
  const size = clamp(Math.floor((100 * sky.w * 0.84) / widest), 24, 60);
  const raster = rasterize({
    lines: MANTRA_LINES,
    family: 'Goudy',
    size,
    lineHeight: 1.22,
    sampleStep: 1.9,
    maxSamples: 2300,
    blur: 0.22,
  });
  const cy = sky.h * yFrac;
  const origin = { x: (sky.w - raster.w) / 2, y: cy - raster.h / 2 };
  const field = new MantraField(raster, origin, { ringOnly: reducedMotion() ? 0 : 380 });
  if (reducedMotion()) field.flight = 0.6;
  const plane = sky.addPlane(raster, {
    x: sky.w / 2,
    y: cy,
    alpha: 0,
    ink: [1.0, 0.93, 0.76],
    glow: [0.95, 0.66, 0.3],
  });
  return { raster, field, plane };
}
