// Значок предмета для рюкзака: та же модель, что в руке, нарисованная плоскими гранями.
import { toolMesh } from './toolshapes.js';

const srgb = (c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
const hex = (r, g, b) => `#${[r, g, b].map((c) => srgb(c).toString(16).padStart(2, '0')).join('')}`;

/** С какой стороны смотрим: азимут, наклон вниз и поворот картинки по диагонали. */
const VIEWS = {
  torch: { around: 1.9, down: 0.42, spin: -0.72 },
  club: { around: 1.6, down: 0.4, spin: -0.75 },
  pipe: { around: 1.75, down: 0.45, spin: -0.75 },
  axe: { around: 0.25, down: 1.25, spin: -0.75 + Math.PI / 2 },
};

export function iconSvg(kind) {
  const { positions, colors } = toolMesh(kind);
  const { around, down, spin } = VIEWS[kind];
  // Оси камеры: вправо, вверх и к зрителю.
  const front = [Math.sin(around) * Math.cos(down), Math.sin(down), Math.cos(around) * Math.cos(down)];
  const right = [Math.cos(around), 0, -Math.sin(around)];
  const up = [front[1] * right[2] - front[2] * right[1], front[2] * right[0] - front[0] * right[2], front[0] * right[1] - front[1] * right[0]];
  const dot = (p, a) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];
  const cos = Math.cos(spin);
  const sin = Math.sin(spin);
  const faces = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < positions.length; i += 9) {
    const points = [0, 3, 6].map((k) => {
      const p = [positions[i + k], positions[i + k + 1], positions[i + k + 2]];
      const x = dot(p, right);
      const y = -dot(p, up);
      return { x: x * cos - y * sin, y: x * sin + y * cos, depth: dot(p, front) };
    });
    const [a, b, c] = points;
    // Задние грани не видны.
    if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) continue;
    for (const p of points) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    faces.push({ points, depth: a.depth + b.depth + c.depth, color: hex(colors[i], colors[i + 1], colors[i + 2]) });
  }
  faces.sort((a, b) => a.depth - b.depth);
  const size = Math.max(maxX - minX, maxY - minY) * 1.04;
  const k = 100 / size;
  const ox = (minX + maxX) / 2 - size / 2;
  const oy = (minY + maxY) / 2 - size / 2;
  const n = (v) => Math.round(v * 10) / 10;
  const body = faces.map(({ points, color }) => `<path fill="${color}" stroke="${color}" d="M${points
    .map((p) => `${n((p.x - ox) * k)} ${n((p.y - oy) * k)}`).join('L')}Z"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" stroke-width="0.5" stroke-linejoin="round">${body}</svg>`;
}

const urls = new Map();
export function iconUrl(kind) {
  if (!urls.has(kind)) urls.set(kind, `data:image/svg+xml,${encodeURIComponent(iconSvg(kind))}`);
  return urls.get(kind);
}
