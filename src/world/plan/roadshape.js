// Форма дорожного полотна и мостов: только числа, без Three.js.
import { noise } from './geography.js';
import { ROAD_PATHS } from './roads.js';
import { BRIDGES, surfaceHeight } from './terrain.js';

const PIECE = 12; // отсчётов (~24 м) в одном куске полотна
export const TILE_LENGTH = 8; // метров на повтор текстуры вдоль дороги
const ACROSS = [-1, -0.5, 0, 0.5, 1];
/** Высота над землёй: чем главнее дорога, тем выше — на перекрёстках не мерцает. */
const LIFT = { asphalt: 0.075, country: 0.06, dirt: 0.048, trail: 0.036 };
const FRAYED = 0.45; // метров рваного края сверх полотна

/** Куски полотна: { type, broken, position, uv, index }. */
export function roadStrips() {
  const strips = [];
  ROAD_PATHS.forEach((road, order) => {
    const { samples } = road;
    let length = 0;
    const along = samples.map((s, i) => (length += i ? Math.hypot(s.x - samples[i - 1].x, s.z - samples[i - 1].z) : 0));
    const half = road.half + (road.type === 'trail' ? 0.15 : FRAYED);
    for (let from = 0; from < samples.length - 1; from += PIECE) {
      const to = Math.min(from + PIECE, samples.length - 1);
      const position = [];
      const uv = [];
      const index = [];
      for (let i = from; i <= to; i++) {
        const before = samples[Math.max(0, i - 1)];
        const after = samples[Math.min(samples.length - 1, i + 1)];
        const size = Math.hypot(after.x - before.x, after.z - before.z) || 1;
        const nx = -(after.z - before.z) / size;
        const nz = (after.x - before.x) / size;
        for (const side of ACROSS) {
          const x = samples[i].x + nx * side * half;
          const z = samples[i].z + nz * side * half;
          position.push(x, surfaceHeight(x, z) + LIFT[road.type] + order * 0.0007, z);
          uv.push((side + 1) / 2, along[i] / TILE_LENGTH);
        }
      }
      const row = ACROSS.length;
      for (let i = 0; i < to - from; i++) {
        for (let k = 0; k < row - 1; k++) {
          const a = i * row + k;
          index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
        }
      }
      const middle = samples[(from + to) >> 1];
      strips.push({ type: road.type, broken: noise(middle.x / 19, middle.z / 19) > 0.62, position, uv, index });
    }
  });
  return strips;
}

/** Бруски мостов: { x, y, z, w, h, d, yaw, pitch }. d — вдоль моста. */
export function bridgeParts() {
  const wood = [];
  const stone = [];
  for (const { road, samples } of BRIDGES) {
    const out = road.type === 'asphalt' ? stone : wood;
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const pitch = -Math.atan2(b.h - a.h, length);
      const nx = -(b.z - a.z) / length;
      const nz = (b.x - a.x) / length;
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const h = (a.h + b.h) / 2;
      const piece = (list, side, y, w, tall, d = length + 0.05, px = x, pz = z) => list.push({
        x: px + nx * side, y, z: pz + nz * side, w, h: tall, d, yaw, pitch,
      });
      piece(out, 0, h - 0.17, road.half * 2 + 0.8, 0.3); // настил
      for (const side of [-1, 1]) {
        const off = side * (road.half + 0.3);
        piece(out, off, h + 0.06, 0.3, 0.14); // бортик
        piece(wood, off, a.h + 0.5, 0.18, 1, 0.18, a.x, a.z); // столбик
        // Кое-где перила выломаны.
        const hole = noise(a.x * 0.7 + side, a.z * 0.7);
        if (hole < 0.72) piece(wood, off, h + 0.93, 0.14, 0.12);
        if (hole < 0.55) piece(wood, off, h + 0.55, 0.08, 0.08);
        if (i % 3 === 2) piece(out, side * (road.half - 0.5), h - 1.8, 0.5, 3, 0.5); // опора
      }
    }
  }
  return { wood, stone };
}

/** Неровная лужа радиусом около 1, лежит в плоскости XZ. */
export function puddleShape(sides = 16) {
  const position = [0, 0, 0];
  const index = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    const r = 0.72 + noise(i * 1.7, 3.1) * 0.55;
    position.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    index.push(0, 1 + ((i + 1) % sides), 1 + i);
  }
  return { position, index };
}
