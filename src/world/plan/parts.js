// Помощники для планировки: бруски и стены с проёмами.
import { box } from '../../player/collision.js';

export const part = (material, x, y, z, w, h, d) => ({ material, ...box(x, y, z, w, h, d) });

/** Брусок по границам. */
export const slab = (material, x0, x1, y0, y1, z0, z1) =>
  ({ material, min: { x: x0, y: y0, z: z0 }, max: { x: x1, y: y1, z: z1 } });

/**
 * Стена вдоль оси axis на координате fixed. openings: { at, w, sill, top }.
 */
export function wall(axis, fixed, from, to, y, height, openings = [], material = 'plaster', thick = 0.2) {
  const parts = [];
  const add = (a, b, y0, y1) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    const lo = fixed - thick / 2;
    const hi = fixed + thick / 2;
    parts.push(axis === 'x'
      ? slab(material, a, b, y + y0, y + y1, lo, hi)
      : slab(material, lo, hi, y + y0, y + y1, a, b));
  };
  let cursor = from;
  for (const o of [...openings].sort((a, b) => a.at - b.at)) {
    const a = o.at - o.w / 2;
    const b = o.at + o.w / 2;
    add(cursor, a, 0, height);
    add(a, b, 0, o.sill);
    add(a, b, o.top, height);
    cursor = b;
  }
  add(cursor, to, 0, height);
  return parts;
}
