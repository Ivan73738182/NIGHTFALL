// Дороги большого мира: где проходят, как выровнена под ними земля, где мосты.
// Только числа, без Three.js.
import { FORDS, noise, WATER_LEVEL, waterAt } from './geography.js';

/** half — половина ширины полотна, graded — землю под дорогой выравниваем. */
export const ROAD_TYPES = {
  asphalt: { name: 'Шоссе', half: 3.4, graded: true },
  country: { name: 'Просёлок', half: 2.6, graded: true },
  dirt: { name: 'Грунтовка', half: 2.1, graded: true },
  trail: { name: 'Тропа', half: 0.8, graded: false },
};

// Порядок важен: следующая дорога на перекрёстке берёт высоту у предыдущей.
export const ROADS = [
  { id: 'highway', type: 'asphalt', points: [[-240, 40], [-160, 30], [-118, 16], [-80, 24], [-60, 45], [-20, 52], [0, 52], [42, 41], [60, 35], [95, 25], [125, 28], [148, 24], [170, 20], [240, 30]] },
  { id: 'home', type: 'country', points: [[13, 9], [22, 14], [31, 22], [38, 31], [42, 41]] },
  { id: 'north', type: 'country', points: [[-60, 45], [-64, 0], [-55, -50], [-30, -95], [10, -120], [60, -112], [98, -102]] },
  { id: 'south', type: 'country', points: [[60, 35], [52, 68], [45, 92], [48, 130], [55, 160], [40, 190], [0, 205], [-70, 182]] },
  { id: 'camp', type: 'dirt', points: [[-30, -95], [-70, -92], [-96, -80], [-125, -95], [-150, -120], [-185, -170]] },
  { id: 'west', type: 'dirt', points: [[-160, 30], [-178, -5], [-182, -45], [-184, -105], [-190, -145], [-185, -170]] },
  { id: 'waste', type: 'dirt', points: [[170, 20], [188, -30], [196, -90], [194, -130], [190, -175], [130, -182], [60, -168], [10, -120]] },
  { id: 'farm', type: 'dirt', points: [[148, 24], [146, 70], [150, 108], [152, 140], [166, 176], [110, 196], [40, 190]] },
  { id: 'porch', type: 'trail', points: [[-17, 11], [-28, 17], [-42, 14], [-54, 20], [-61, 28]] },
  { id: 'pond', type: 'trail', points: [[31, 22], [46, 40], [55, 52], [59, 58]] },
  { id: 'lakeside', type: 'trail', points: [[-64, 0], [-78, 22], [-92, 40], [-112, 62], [-132, 88], [-143, 110]] },
  { id: 'meadow', type: 'trail', points: [[0, 52], [12, 78], [27, 104], [28, 128], [8, 142], [-15, 155]] },
  { id: 'shore', type: 'trail', points: [[95, 25], [112, 4], [122, -20], [126, -40], [122, -62]] },
  { id: 'summit', type: 'trail', points: [[60, -168], [74, -186], [80, -205]] },
];

const STEP = 2; // метров между отсчётами по дороге
const SHOULDER = 0.7; // ровная обочина
const SLOPE_WIDTH = 9; // откос: от обочины до нетронутой земли
const MAX_GRADE = 0.11; // подъём на метр: машина и игрок идут свободно
const DECK_MIN = WATER_LEVEL + 0.6;
export const BRIDGE_REACH = 3; // настил начинается за столько метров до воды
const CORE = 34; // участок у дома не трогаем
const GRID = 16;

const smooth = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

/** Отсчёты вдоль ломаной через STEP метров. */
function sample(points) {
  const out = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, az] = points[i - 1];
    const [bx, bz] = points[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push({ x: ax + ((bx - ax) * k) / n, z: az + ((bz - az) * k) / n });
  }
  return out;
}

const gridKey = (i, j) => (i + 512) * 4096 + (j + 512);

/** Отрезки разложены по клеткам: поиск дороги рядом с точкой быстрый. */
function createIndex(margin) {
  const cells = new Map();
  return {
    add(a, b, data) {
      const reach = margin(data);
      for (let i = Math.floor((Math.min(a.x, b.x) - reach) / GRID); i <= Math.floor((Math.max(a.x, b.x) + reach) / GRID); i++) {
        for (let j = Math.floor((Math.min(a.z, b.z) - reach) / GRID); j <= Math.floor((Math.max(a.z, b.z) + reach) / GRID); j++) {
          const key = gridKey(i, j);
          if (!cells.has(key)) cells.set(key, []);
          cells.get(key).push({ a, b, data });
        }
      }
    },
    at: (x, z) => cells.get(gridKey(Math.floor(x / GRID), Math.floor(z / GRID))) ?? [],
  };
}

function project(x, z, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const raw = ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz);
  const t = Math.max(0, Math.min(1, raw));
  return { t, raw, d: Math.hypot(x - a.x - dx * t, z - a.z - dz * t) };
}

const paths = ROADS.map((road) => ({ ...road, ...ROAD_TYPES[road.type], samples: sample(road.points) }));
const flat = createIndex((road) => road.half + 6);
for (const road of paths) {
  for (let i = 1; i < road.samples.length; i++) flat.add(road.samples[i - 1], road.samples[i], road);
}

/** Расстояние от края ближайшего полотна (меньше нуля — на дороге). Дальше 6 м — Infinity. */
export function roadAt(x, z) {
  let edge = Infinity;
  let road = null;
  for (const s of flat.at(x, z)) {
    const e = project(x, z, s.a, s.b).d - s.data.half;
    if (e < edge && e < 6) {
      edge = e;
      road = s.data;
    }
  }
  return { edge, road };
}

/**
 * Продольный профиль: сглаженная земля с ограниченным уклоном.
 * raw(x, z) — высота земли без дорог.
 */
export function createGrading(raw) {
  const grade = createIndex((road) => road.half + SHOULDER + SLOPE_WIDTH);
  const decks = createIndex((bridge) => bridge.road.half + 1);
  const bridges = [];
  const done = [];

  for (const road of paths) {
    if (!road.graded) continue;
    const { samples } = road;
    const fixed = new Array(samples.length).fill(null);
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      s.h = raw(s.x, s.z);
      if (Math.max(Math.abs(s.x), Math.abs(s.z)) < CORE) fixed[i] = s.h;
      // Перекрёсток: высота как у уже проложенной дороги.
      let best = road.half + 1.5;
      for (const other of done) {
        for (let k = 1; k < other.samples.length; k++) {
          const p = project(s.x, s.z, other.samples[k - 1], other.samples[k]);
          if (p.d < best) {
            best = p.d;
            fixed[i] = other.samples[k - 1].h + (other.samples[k].h - other.samples[k - 1].h) * p.t;
          }
        }
      }
      s.water = waterAt(s.x, s.z).distance;
      s.ford = FORDS.some((f) => Math.hypot(s.x - f.x, s.z - f.z) < 14);
      if (s.water < BRIDGE_REACH + 3 && !s.ford) s.h = Math.max(s.h, DECK_MIN);
    }
    const heights = samples.map((s, i) => fixed[i] ?? s.h);
    for (let pass = 0; pass < 40; pass++) {
      for (let i = 1; i < heights.length - 1; i++) {
        if (fixed[i] === null) heights[i] = (heights[i - 1] + heights[i] * 2 + heights[i + 1]) / 4;
        if (fixed[i] === null && samples[i].water < BRIDGE_REACH + 3 && !samples[i].ford) heights[i] = Math.max(heights[i], DECK_MIN);
      }
    }
    const limit = MAX_GRADE * STEP;
    for (const order of [1, -1, 1, -1]) {
      for (let n = 1; n < heights.length; n++) {
        const i = order > 0 ? n : heights.length - 1 - n;
        const before = heights[i - order];
        if (fixed[i] === null) heights[i] = Math.max(before - limit, Math.min(before + limit, heights[i]));
      }
    }
    samples.forEach((s, i) => { s.h = heights[i]; });
    done.push(road);
    for (let i = 1; i < samples.length; i++) grade.add(samples[i - 1], samples[i], road);

    // Мосты: подряд идущие отсчёты над водой и у самой воды.
    let span = null;
    for (const s of samples) {
      if (s.water < BRIDGE_REACH && !s.ford) (span ??= []).push(s);
      else if (span) {
        bridges.push({ road, samples: [samples[samples.indexOf(span[0]) - 1] ?? span[0], ...span, s] });
        span = null;
      }
    }
  }
  for (const bridge of bridges) {
    for (let i = 1; i < bridge.samples.length; i++) decks.add(bridge.samples[i - 1], bridge.samples[i], bridge);
  }

  /** Высота настила моста в точке или null. */
  function deckAt(x, z) {
    let found = null;
    for (const s of decks.at(x, z)) {
      const p = project(x, z, s.a, s.b);
      const first = s.a === s.data.samples[0];
      const last = s.b === s.data.samples[s.data.samples.length - 1];
      if (p.d > s.data.road.half + 0.2 || (first && p.raw < 0) || (last && p.raw > 1)) continue;
      const h = s.a.h + (s.b.h - s.a.h) * p.t;
      if (found === null || h > found) found = h;
    }
    return found;
  }

  /** Земля с учётом насыпей и выемок. */
  function height(x, z, base) {
    if (Math.max(Math.abs(x), Math.abs(z)) < CORE) return base;
    let edge = Infinity;
    let sum = 0;
    let weight = 0;
    for (const s of grade.at(x, z)) {
      const p = project(x, z, s.a, s.b);
      const e = p.d - s.data.half - SHOULDER;
      if (e >= SLOPE_WIDTH) continue;
      edge = Math.min(edge, e);
      // Ближние отрезки весят намного больше: стыки без ступенек.
      const w = 1 / (Math.max(e, 0) + 0.25) ** 4;
      sum += (s.a.h + (s.b.h - s.a.h) * p.t) * w;
      weight += w;
    }
    if (!weight) return base;
    let k = 1 - smooth(edge / SLOPE_WIDTH);
    k *= smooth((Math.max(Math.abs(x), Math.abs(z)) - CORE) / 6);
    // В воде дно остаётся дном: там мост или брод.
    k *= smooth(waterAt(x, z).distance / BRIDGE_REACH);
    return base + (sum / weight - base) * k;
  }

  return { height, deckAt, bridges };
}

/** Коробки по краям мостов: перила сверху и опоры, чтобы под настил нельзя было зайти. */
export function bridgeRails(bridges) {
  const boxes = [];
  for (const { road, samples } of bridges) {
    for (let i = 1; i < samples.length; i++) {
      const a = samples[i - 1];
      const b = samples[i];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const nx = -(b.z - a.z) / length;
      const nz = (b.x - a.x) / length;
      for (let k = 0; k < 4; k++) {
        const t = (k + 0.5) / 4;
        const h = a.h + (b.h - a.h) * t;
        for (const side of [-1, 1]) {
          const x = a.x + (b.x - a.x) * t + nx * side * (road.half + 0.3);
          const z = a.z + (b.z - a.z) * t + nz * side * (road.half + 0.3);
          boxes.push({ material: 'glass', min: { x: x - 0.25, y: -4, z: z - 0.25 }, max: { x: x + 0.25, y: h + 0.95, z: z + 0.25 } });
        }
      }
    }
  }
  return boxes;
}

/** Ямы и лужи на грунтовке и просёлке: места одинаковы у всех. */
export function puddleSpots() {
  const spots = [];
  for (const road of paths) {
    if (road.type === 'trail') continue;
    for (let i = 3; i < road.samples.length - 3; i += 3) {
      const s = road.samples[i];
      const roll = noise(s.x * 0.37 + 9, s.z * 0.37);
      if (roll < (road.type === 'asphalt' ? 0.74 : 0.6)) continue;
      const side = (noise(s.x, s.z) - 0.5) * road.half * 1.3;
      const next = road.samples[i + 1];
      const length = Math.hypot(next.x - s.x, next.z - s.z) || 1;
      spots.push({
        x: s.x - ((next.z - s.z) / length) * side, z: s.z + ((next.x - s.x) / length) * side,
        radius: 0.4 + (roll - 0.6) * 2.4, yaw: Math.atan2(next.x - s.x, next.z - s.z),
      });
    }
  }
  return spots.filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > CORE && waterAt(p.x, p.z).distance > BRIDGE_REACH + 2);
}

export { paths as ROAD_PATHS };
