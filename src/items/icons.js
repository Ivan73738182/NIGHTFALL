// Значок предмета для рюкзака: та же модель, что в руке. Рисуем сами с буфером глубины
// (каждый пиксель — ближайшая грань) и отдаём картинкой PNG. Без Three.js и canvas.
import { toolMesh } from './toolshapes.js';

const srgb = (c) => Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055));
export const ICON_SIZE = 128;
const SAMPLES = 2; // сглаживание краёв

/** С какой стороны смотрим: азимут, наклон вниз и поворот картинки по диагонали. */
const VIEWS = {
  torch: { around: 1.9, down: 0.42, spin: -0.72 },
  club: { around: 1.6, down: 0.4, spin: -0.75 },
  pipe: { around: 1.75, down: 0.45, spin: -0.75 },
  axe: { around: 0.25, down: 1.25, spin: -0.75 + Math.PI / 2 },
  pistol: { around: 1.8, down: 0.3, spin: -0.5 },
  map: { around: 0.25, down: 1.05 },
  medkit: { around: 0.5, down: 0.62 },
  wood: { around: 0.75, down: 0.42 },
  fuel: { around: 0.5, down: 0.3 },
  branch: { around: 0.35, down: 0.85, spin: -0.6 },
  planks: { around: 0.75, down: 0.6 },
  metal: { around: 0.5, down: 0.75 },
  plastic: { around: 0.25, down: 0.3 },
  cloth: { around: 0.55, down: 0.65 },
  parts: { around: 0.3, down: 0.95 },
  battery: { around: 0.25, down: 0.5 },
  ammo: { around: 0.4, down: 0.6 },
};

/** Пиксели значка: RGBA, ICON_SIZE × ICON_SIZE. */
export function iconPixels(kind) {
  const { positions, colors } = toolMesh(kind);
  const { around, down, spin = 0 } = VIEWS[kind];
  // Оси камеры: вправо, вверх и к зрителю.
  const front = [Math.sin(around) * Math.cos(down), Math.sin(down), Math.cos(around) * Math.cos(down)];
  const right = [Math.cos(around), 0, -Math.sin(around)];
  const up = [front[1] * right[2] - front[2] * right[1], front[2] * right[0] - front[0] * right[2], front[0] * right[1] - front[1] * right[0]];
  const dot = (p, a) => p[0] * a[0] + p[1] * a[1] + p[2] * a[2];
  const cos = Math.cos(spin);
  const sin = Math.sin(spin);
  const points = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    const p = [positions[i], positions[i + 1], positions[i + 2]];
    const x = dot(p, right);
    const y = -dot(p, up);
    const point = { x: x * cos - y * sin, y: x * sin + y * cos, depth: dot(p, front) };
    points.push(point);
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }
  const wide = ICON_SIZE * SAMPLES;
  const k = wide / (Math.max(maxX - minX, maxY - minY) * 1.04);
  const ox = wide / 2 - ((minX + maxX) / 2) * k;
  const oy = wide / 2 - ((minY + maxY) / 2) * k;
  const depth = new Float32Array(wide * wide).fill(-Infinity);
  const face = new Int32Array(wide * wide).fill(-1);
  for (let t = 0; t < points.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map((n) => ({ x: points[t + n].x * k + ox, y: points[t + n].y * k + oy, d: points[t + n].depth }));
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < 1e-9) continue;
    const x1 = Math.min(wide - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
    const y1 = Math.min(wide - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
    for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))); y <= y1; y++) {
      for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))); x <= x1; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const u = ((b.x - px) * (c.y - py) - (b.y - py) * (c.x - px)) / area;
        const v = ((c.x - px) * (a.y - py) - (c.y - py) * (a.x - px)) / area;
        const w = 1 - u - v;
        if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
        const d = u * a.d + v * b.d + w * c.d;
        const at = y * wide + x;
        if (d > depth[at]) {
          depth[at] = d;
          face[at] = t;
        }
      }
    }
  }
  const shade = [];
  for (let t = 0; t < points.length; t += 3) shade[t] = [0, 1, 2].map((n) => srgb(colors[t * 3 + n]));
  const out = new Uint8Array(ICON_SIZE * ICON_SIZE * 4);
  for (let y = 0; y < ICON_SIZE; y++) {
    for (let x = 0; x < ICON_SIZE; x++) {
      const sum = [0, 0, 0];
      let hit = 0;
      for (let j = 0; j < SAMPLES; j++) {
        for (let i = 0; i < SAMPLES; i++) {
          const t = face[(y * SAMPLES + j) * wide + x * SAMPLES + i];
          if (t < 0) continue;
          hit++;
          for (let n = 0; n < 3; n++) sum[n] += shade[t][n];
        }
      }
      if (!hit) continue;
      const at = (y * ICON_SIZE + x) * 4;
      for (let n = 0; n < 3; n++) out[at + n] = Math.round(sum[n] / hit);
      out[at + 3] = Math.round((255 * hit) / (SAMPLES * SAMPLES));
    }
  }
  return out;
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const word = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

function chunk(name, data) {
  const body = [...name].map((c) => c.charCodeAt(0)).concat(Array.from(data));
  let crc = 0xffffffff;
  for (const b of body) crc = CRC[(crc ^ b) & 255] ^ (crc >>> 8);
  return [...word(data.length), ...body, ...word((crc ^ 0xffffffff) >>> 0)];
}

/** Самый простой PNG: без сжатия, картинка маленькая. */
export function iconPng(kind) {
  const pixels = iconPixels(kind);
  const row = ICON_SIZE * 4;
  const raw = new Uint8Array((row + 1) * ICON_SIZE); // перед каждой строкой байт фильтра 0
  for (let y = 0; y < ICON_SIZE; y++) raw.set(pixels.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  const zlib = [0x78, 0x01];
  for (let i = 0; i < raw.length; i += 65535) {
    const part = raw.subarray(i, i + 65535);
    zlib.push(i + part.length >= raw.length ? 1 : 0, part.length & 255, part.length >> 8, ~part.length & 255, (~part.length >> 8) & 255);
    for (const b of part) zlib.push(b);
  }
  let a = 1;
  let b = 0;
  for (const v of raw) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  zlib.push(...word(((b << 16) | a) >>> 0));
  return new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10,
    ...chunk('IHDR', [...word(ICON_SIZE), ...word(ICON_SIZE), 8, 6, 0, 0, 0]),
    ...chunk('IDAT', zlib),
    ...chunk('IEND', []),
  ]);
}

const urls = new Map();
export function iconUrl(kind) {
  if (!urls.has(kind)) {
    const bytes = iconPng(kind);
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    urls.set(kind, `data:image/png;base64,${btoa(text)}`);
  }
  return urls.get(kind);
}
