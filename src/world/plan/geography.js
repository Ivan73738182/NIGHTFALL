// География большого мира: зоны, холмы, реки и озёра. Только числа, без Three.js.

/** Уровень воды везде один: реки и озёра лежат в низинах. */
export const WATER_LEVEL = -1;
export const BANK = 9; // метров: пологий берег

export const ZONES = {
  home: { name: 'Участок у дома', hills: 0, color: 0x4b5640 },
  dense: { name: 'Густой лес', hills: 5, color: 0x2f3f2c },
  sparse: { name: 'Редкий лес', hills: 4, color: 0x4a5a38 },
  field: { name: 'Поля', hills: 2, color: 0x7a7440 },
  tall: { name: 'Высокая трава', hills: 2.5, color: 0x5c7038 },
  hills: { name: 'Холмы', hills: 12, color: 0x59624a },
  waste: { name: 'Заброшенная земля', hills: 2.5, color: 0x6e5c48 },
};

// Опорные точки зон. Границы между ними неровные за счёт «смятия» координат.
const ANCHORS = [
  ['sparse', 0, 0], ['sparse', 90, 25], ['sparse', -30, 75], ['sparse', 40, -80],
  ['dense', -150, -120], ['dense', -175, 10], ['dense', -10, -165], ['dense', -100, -60], ['dense', 200, -10],
  ['field', 150, 55], ['field', 70, 185], ['field', -80, 180], ['field', 170, 180],
  ['tall', -15, 155], ['tall', 100, -15], ['tall', -185, 190],
  ['hills', -185, -200], ['hills', 80, -205], ['hills', -200, 80],
  ['waste', 190, -175], ['waste', 210, 105],
];

/** points — ломаная, half — половина ширины, depth — глубина. */
export const RIVERS = [
  { name: 'Река', half: 6, depth: 1.15, points: [[-240, -85], [-165, -70], [-112, -28], [-92, 40], [-45, 88], [28, 116], [108, 100], [172, 132], [240, 142]] },
  { name: 'Северный ручей', half: 1.8, depth: 0.4, points: [[-55, -240], [-72, -185], [-118, -130], [-108, -80], [-112, -28]] },
  { name: 'Озёрный ручей', half: 1.8, depth: 0.4, points: [[138, -62], [122, -20], [128, 45], [108, 100]] },
];
export const LAKES = [
  { name: 'Большое озеро', x: 145, z: -92, r: 32, depth: 1.25 },
  { name: 'Дальний пруд', x: -155, z: 120, r: 15, depth: 1.1 },
  { name: 'Пруд у поляны', x: 68, z: 62, r: 9, depth: 0.9 },
];
/** Броды: здесь реку можно переехать на машине (мосты появятся с дорогами). */
export const FORDS = [{ x: -92, z: 40 }, { x: 28, z: 116 }, { x: 122, z: -20 }];
const FORD_RADIUS = 9;
const FORD_DEPTH = 0.22;

const smooth = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

function hash(i, j) {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Плавный шум 0…1. */
export function noise(x, z) {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = smooth(x - i);
  const v = smooth(z - j);
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u;
  const b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return a + (b - a) * v;
}

const warp = (x, z) => [
  x + (noise(x / 43, z / 43) - 0.5) * 46,
  z + (noise(x / 43 + 17, z / 43 + 5) - 0.5) * 46,
];

export function zoneAt(x, z) {
  if (Math.max(Math.abs(x), Math.abs(z)) < 36) return 'home';
  const [wx, wz] = warp(x, z);
  let best = 'sparse';
  let distance = Infinity;
  for (const [zone, ax, az] of ANCHORS) {
    const d = (wx - ax) ** 2 + (wz - az) ** 2;
    if (d < distance) {
      best = zone;
      distance = d;
    }
  }
  return best;
}

/** Высота холмов зоны, плавно меняющаяся между соседними зонами. */
function hillHeight(x, z) {
  let sum = 0;
  let weights = 0;
  for (const [zone, ax, az] of ANCHORS) {
    const w = 1 / (((x - ax) ** 2 + (z - az) ** 2 + 400) ** 2);
    sum += ZONES[zone].hills * w;
    weights += w;
  }
  return sum / weights;
}

function segmentDistance(x, z, [ax, az], [bx, bz]) {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** Ближайшая вода: distance до берега (меньше нуля — мы в воде) и глубина там. */
export function waterAt(x, z) {
  let distance = Infinity;
  let depth = 0;
  const take = (d, deep) => {
    if (d < distance) {
      distance = d;
      depth = deep;
    }
  };
  for (const river of RIVERS) {
    for (let i = 1; i < river.points.length; i++) {
      take(segmentDistance(x, z, river.points[i - 1], river.points[i]) - river.half, river.depth);
    }
  }
  for (const lake of LAKES) {
    // Неровный берег вместо ровного круга.
    const d = Math.hypot(x - lake.x, z - lake.z) - lake.r * (0.9 + noise(x / 16, z / 16) * 0.2);
    take(d, lake.depth);
  }
  if (distance < 0 && depth > FORD_DEPTH) {
    for (const ford of FORDS) {
      const k = smooth((Math.hypot(x - ford.x, z - ford.z) - FORD_RADIUS * 0.6) / (FORD_RADIUS * 0.4));
      depth = FORD_DEPTH + (depth - FORD_DEPTH) * k;
    }
  }
  return { distance, depth };
}

/**
 * Рельеф мира поверх земли участка: base — высота у дома.
 * Ближе 34 м от центра участок остаётся в точности прежним.
 */
export function relief(x, z, base) {
  const far = smooth((Math.max(Math.abs(x), Math.abs(z)) - 34) / 46);
  if (far === 0) return base;
  const water = waterAt(x, z);
  // Вдоль воды холмы сходят на нет: получаются долины.
  const room = smooth((water.distance - BANK) / 36);
  const shape = noise(x / 85, z / 85) * 0.72 + noise(x / 31 + 40, z / 31) * 0.28;
  // Мелкие неровности участка повторяются синусами: вдали меняем их на шум без рисунка.
  const bumps = (noise(x / 11, z / 11) - 0.5) * 0.65;
  let h = base * (1 - far) + far * (bumps + room * hillHeight(x, z) * smooth((shape - 0.18) / 0.72));
  if (water.distance >= BANK) return h;
  if (water.distance >= 0) {
    const t = smooth(1 - water.distance / BANK);
    return h + (WATER_LEVEL - h) * t;
  }
  return WATER_LEVEL - water.depth * smooth(-water.distance / 3.5);
}
