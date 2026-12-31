// Конструктор геометрии растений: трубы, карточки листвы и «камни». Только числа.
import { createRandom } from '../plan/random.js';
import { UV } from './textures.js';

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};
export const rgb = (hex) => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];

const part = () => ({ position: [], normal: [], uv: [], color: [], sway: [], index: [] });

/** Растение из трёх слоёв: кора, листва (по альфе) и сплошное (камни, срезы, грибы). */
export function createBuilder(seed) {
  const rnd = createRandom(seed);
  const parts = { wood: part(), leaves: part(), solid: part(), crown: part() };

  function vertex(p, position, normal, u, v, color, sway) {
    p.position.push(...position);
    p.normal.push(...normal);
    p.uv.push(u, v);
    p.color.push(...color);
    p.sway.push(sway);
    return p.sway.length - 1;
  }

  /** Труба по точкам: ствол, ветка, корень. cap — закрыть верх срезом. */
  function tube(points, radii, sides, color, { layer = 'wood', sway = 0, cap = null, jag = 0 } = {}) {
    const p = parts[layer];
    const rings = [];
    let length = 0;
    points.forEach((point, i) => {
      if (i) length += Math.hypot(...sub(point, points[i - 1]));
      const dir = unit(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]));
      const side = unit(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const other = cross(dir, side);
      const ring = [];
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = add(mul(side, Math.cos(a)), mul(other, Math.sin(a)));
        let at = add(point, mul(n, radii[i]));
        // Обломанный край: зубцы на верхнем кольце.
        if (jag && i === points.length - 1) at = add(at, mul(dir, jag * ((s % sides) % 2 ? 1 : -0.2) * (1 + ((s * 7) % 3) * 0.4)));
        ring.push(vertex(p, at, n, (s / sides) * 2, length / 1.3, color, sway * (i / (points.length - 1))));
      }
      rings.push(ring);
    });
    for (let i = 0; i < rings.length - 1; i++) {
      for (let s = 0; s < sides; s++) {
        const [a, b, c, d] = [rings[i][s], rings[i][s + 1], rings[i + 1][s], rings[i + 1][s + 1]];
        p.index.push(a, b, c, b, d, c);
      }
    }
    if (cap) {
      const top = parts.solid;
      const last = points.length - 1;
      const dir = unit(sub(points[last], points[last - 1]));
      const side = unit(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const other = cross(dir, side);
      const centre = vertex(top, points[last], dir, 0, 0, cap, 0);
      const rim = [];
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = add(mul(side, Math.cos(a)), mul(other, Math.sin(a)));
        rim.push(vertex(top, add(points[last], mul(n, radii[last])), dir, 0, 0, mul(cap, 0.75), 0));
      }
      for (let s = 0; s < sides; s++) top.index.push(centre, rim[s], rim[s + 1]);
    }
  }

  /**
   * Карточка листвы: основание в at, растёт вдоль along (длина), шириной вдоль across.
   * Видна с обеих сторон; нормаль смотрит «наружу», чтобы крона освещалась мягко.
   */
  function card(at, along, across, width, kind, color, normal, sway = 1) {
    const p = parts.leaves;
    const [u0, v0, u1, v1] = UV[kind];
    const half = mul(unit(across), width / 2);
    const n = unit(normal);
    const corners = [sub(at, half), add(at, half), add(add(at, along), half), add(sub(at, half), along)];
    const uvs = [[u0, v1], [u1, v1], [u1, v0], [u0, v0]];
    const shade = [mul(color, 0.72), mul(color, 0.72), color, color];
    const ids = corners.map((c, i) => vertex(p, c, n, uvs[i][0], uvs[i][1], shade[i], sway * (i > 1 ? 1 : 0.4)));
    const [a, b, c, d] = ids;
    p.index.push(a, b, c, a, c, d, a, c, b, a, d, c);
  }

  /** Неровный многогранник: камень, гриб, комок далёкой кроны. */
  function blob(center, radius, squash, color, { layer = 'solid', rough = 0.25, sway = 0, detail = 0 } = {}) {
    const p = parts[layer];
    const t = (1 + Math.sqrt(5)) / 2;
    let points = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
      [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit);
    let faces = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2],
      [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11],
      [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let d = 0; d < detail; d++) {
      const middle = new Map();
      const half = (a, b) => {
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (!middle.has(key)) middle.set(key, points.push(unit(add(points[a], points[b]))) - 1);
        return middle.get(key);
      };
      faces = faces.flatMap(([a, b, c]) => {
        const ab = half(a, b);
        const bc = half(b, c);
        const ca = half(c, a);
        return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]];
      });
    }
    const moved = points.map((v) => mul(v, radius * (1 + rnd(-rough, rough))));
    const ids = moved.map((v, i) => vertex(
      p, [center[0] + v[0], center[1] + v[1] * squash, center[2] + v[2]], unit([v[0], v[1] / squash, v[2]]),
      // Крона берёт рисунок хвои по положению вершины; камням картинка не нужна.
      layer === 'crown' ? (v[0] + v[2]) * 0.9 + center[0] : 0.02, layer === 'crown' ? v[1] * 1.1 + (v[0] - v[2]) * 0.4 : 0.02,
      mul(color, (layer === 'crown' ? 1.05 : 0.8) + 0.2 * (points[i][1] + 1) * 0.5 + rnd(-0.08, 0.08)), sway,
    ));
    for (const [a, b, c] of faces) p.index.push(ids[a], ids[b], ids[c]);
  }

  /** Грань объёмной кроны: своя нормаль, поэтому рёбра читаются как объём. */
  function facet(a, b, c, color, sway) {
    const p = parts.crown;
    const n = unit(cross(sub(b, a), sub(c, a)));
    const ids = [a, b, c].map((v, i) => vertex(p, v, n, (v[0] + v[2]) * 0.7, v[1] * 0.9 + (v[0] - v[2]) * 0.3, color[i], sway));
    p.index.push(...ids);
  }

  /**
   * Еловая лапа — настоящее объёмное тело: от ствола at к кончику tip,
   * с гребнем сверху, брюшком снизу и боковыми краями.
   */
  function bough(at, tip, width, color, sway = 0.5) {
    const along = sub(tip, at);
    const side = mul(unit(cross(along, [0, 1, 0])), width / 2);
    const middle = add(at, mul(along, 0.55));
    const droop = [0, -width * 0.12, 0];
    const left = add(sub(middle, side), droop);
    const right = add(add(middle, side), droop);
    const ridge = add(middle, [0, width * 0.24, 0]);
    const belly = add(middle, [0, -width * 0.2, 0]);
    const dark = mul(color, 0.55);
    const mid = mul(color, 0.85);
    const light = mul(color, 1.12);
    facet(at, ridge, left, [dark, light, mid], sway);
    facet(at, right, ridge, [dark, mid, light], sway);
    facet(left, ridge, tip, [mid, light, light], sway);
    facet(ridge, right, tip, [light, mid, light], sway);
    facet(at, left, belly, [dark, mid, dark], sway);
    facet(at, belly, right, [dark, dark, mid], sway);
    facet(belly, left, tip, [dark, mid, mid], sway);
    facet(right, belly, tip, [mid, dark, mid], sway);
  }

  /** Конус хвои с рваным краем: сердцевина ели и ярусы вдали. */
  function cone(y, radius, height, sides, color, sway = 0.3) {
    const rim = Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + y;
      const r = radius * (i % 2 ? 0.78 : 1.05);
      return [Math.cos(a) * r, y + (i % 2 ? height * 0.08 : -height * 0.04), Math.sin(a) * r];
    });
    for (let i = 0; i < sides; i++) {
      const a = rim[i];
      const b = rim[(i + 1) % sides];
      facet(a, [0, y + height, 0], b, [mul(color, 0.8), mul(color, 1.1), mul(color, 0.8)], sway);
      facet(a, b, [0, y + height * 0.18, 0], [mul(color, 0.5), mul(color, 0.5), mul(color, 0.45)], sway);
    }
  }

  return { rnd, tube, card, blob, bough, cone, parts };
}

export const triangles = (model) => Object.values(model).reduce((n, p) => n + p.index.length / 3, 0);
