// Все растения и природные мелочи. Каждая модель стоит основанием в нуле.
// build(far) — подробная вблизи или упрощённая вдали. Без Three.js.
import { createBuilder, rgb } from './shapes.js';

const BARK = rgb(0x6e5442);
const PINE_BARK = rgb(0x8a5e42);
const BIRCH = rgb(0xd8d5cb);
const DEAD = rgb(0x8d8378);
const CUT = rgb(0xc59a66);
const SPRUCE = rgb(0x4c7452);
const PINE = rgb(0x5d8250);
const OAK = rgb(0x628443);
const OLD = rgb(0x55703a);
const YOUNG = rgb(0x8aa84e);
const MOSS = rgb(0x55703c);
const STONE = rgb(0x80868c);

const TAU = Math.PI * 2;
const dir = (yaw, up = 0) => [Math.cos(yaw) * Math.cos(up), Math.sin(up), Math.sin(yaw) * Math.cos(up)];
const scale = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const plus = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** Ёлка: сердцевина из конусов и объёмные лапы ярусами, от длинных нижних к верхушке. */
function spruce(b, far, { height, radius, tiers, color = SPRUCE, low = 0.18 }) {
  const trunk = height * 0.028 + 0.06;
  b.tube([[0, -0.2, 0], [0, 0.35, 0], [0, height * 0.5, 0], [0, height * 0.94, 0]],
    [trunk * 1.6, trunk * 1.15, trunk * 0.7, 0.03], far ? 4 : 9, BARK);
  const base = height * low;
  if (far) {
    for (let i = 0; i < 3; i++) {
      b.cone(base + i * (height - base) * 0.27, radius * (1 - i * 0.24), (height - base) * 0.46, 7, color);
    }
    return;
  }
  const step = (height - base - 0.7) / tiers;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    const y = base + step * i;
    const reach = radius * (1 - t * 0.8);
    const count = t < 0.6 ? 7 : 5;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * TAU + i * 1.7 + b.rnd(-0.25, 0.25);
      const long = reach * b.rnd(0.85, 1.14);
      const at = [0, y + step * 0.7 + b.rnd(-0.1, 0.1), 0];
      b.bough(at, [Math.cos(a) * long, y - long * b.rnd(0.12, 0.3) + step * 0.3, Math.sin(a) * long],
        long * 0.62 + 0.12, scale(color, b.rnd(0.86, 1.14)), 0.35 + t * 0.4);
    }
  }
  b.cone(base + 0.3, radius * 0.34, height - base - 0.8, 6, scale(color, 0.7), 0.2);
  b.cone(height - 1.15, radius * 0.24 + 0.12, 1.25, 7, color, 0.8);
}

/** Сосна: голый рыжий ствол и крона из объёмных комьев на сучьях. */
function pine(b, far) {
  const h = 10;
  b.tube([[0, -0.2, 0], [0, 0.4, 0], [0.08, h * 0.45, 0.02], [0, h * 0.9, 0]], [0.38, 0.27, 0.19, 0.05], far ? 4 : 9, PINE_BARK);
  const clumps = far ? 3 : 11;
  for (let i = 0; i < clumps; i++) {
    const t = i / clumps;
    const a = i * 2.4;
    const spread = far ? 0.6 : 1.15;
    const at = [Math.cos(a) * spread * (1 - t), h * (0.66 + t * 0.34), Math.sin(a) * spread * (1 - t)];
    const size = (far ? 1.35 : 0.72) * (1 - t * 0.4);
    if (!far) b.tube([[0, at[1] - 0.45, 0], at], [0.07, 0.03], 4, PINE_BARK, { sway: 0.2 });
    const tone = scale(PINE, b.rnd(1.2, 1.55));
    if (far) {
      b.blob(at, size, 0.55, tone, { layer: 'crown', rough: 0.3, sway: 0.3 });
      continue;
    }
    b.blob(at, size * 0.55, 0.55, scale(tone, 1.15), { layer: 'crown', rough: 0.3, sway: 0.3 });
    // Объёмные лапки во все стороны вместо плоских картинок.
    for (let k = 0; k < 4; k++) {
      const turn = a + k * 1.57 + b.rnd(-0.3, 0.3);
      b.bough(at, [at[0] + Math.cos(turn) * size * 1.7, at[1] + b.rnd(-0.25, 0.2), at[2] + Math.sin(turn) * size * 1.7], size * 1.15, tone, 0.6);
    }
  }
}

/** Крона: объёмные комья листвы, а вокруг них редкие листья для рваного края. */
function canopy(b, far, center, rx, ry, count, color, size) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.399 + b.rnd(-0.3, 0.3);
    const up = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - up * up);
    const depth = b.rnd(0.55, 1);
    const at = [center[0] + Math.cos(a) * ring * rx * depth, center[1] + up * ry * depth, center[2] + Math.sin(a) * ring * rx * depth];
    const out = [Math.cos(a) * ring, up * 0.7 + 0.45, Math.sin(a) * ring];
    const tone = scale(color, b.rnd(0.85, 1.18));
    if (far) {
      b.blob(at, size * 0.43, 0.8, tone, { layer: 'crown', rough: 0.32, sway: 0.3 });
      continue;
    }
    // Небольшое плотное ядро даёт объём, а листья вокруг закрывают его грани.
    b.blob(at, size * 0.22, 0.8, scale(tone, 1.15), { layer: 'crown', rough: 0.3, sway: 0.3 });
    for (const turn of [a, a + 1.57]) {
      b.card([at[0], at[1] - size / 2, at[2]], [0, size, 0], dir(turn + 1.57), size, 'leaves', tone, out, 0.7);
    }
    b.card([at[0] - size / 2, at[1] + size * 0.08, at[2]], [size, 0, 0], [0, 0, 1], size * 0.9, 'leaves', tone, [0, 1, 0], 0.7);
  }
}

/** Ветвистое дерево: ствол, сучья и крона. */
function broad(b, far, { height, trunk, spread, clumps, color, bark = BARK, roots = 0 }) {
  const fork = height * 0.42;
  b.tube([[0, -0.2, 0], [0, 0.35, 0], [0.05, fork * 0.6, 0.03], [0, fork, 0]], [trunk * 1.6, trunk * 1.12, trunk, trunk * 0.85], far ? 5 : 10, bark);
  const limbs = far ? 0 : 5;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * TAU + b.rnd(-0.4, 0.4);
    const start = [0, fork * b.rnd(0.82, 1), 0];
    const middle = plus(start, scale(dir(a, b.rnd(0.5, 0.95)), spread * 0.55));
    const end = plus(middle, scale(dir(a + b.rnd(-0.6, 0.6), b.rnd(0.3, 1)), spread * 0.45));
    b.tube([start, middle, end], [trunk * 0.5, trunk * 0.28, 0.03], 5, bark, { sway: 0.15 });
  }
  if (far) b.tube([[0, fork, 0], [0, height * 0.78, 0]], [trunk * 0.7, 0.05], 4, bark);
  else b.tube([[0, fork, 0], [0.1, height * 0.8, -0.05]], [trunk * 0.75, 0.04], 6, bark);
  for (let i = 0; i < (far ? 0 : roots); i++) {
    const a = (i / roots) * TAU + 0.4;
    b.tube([[0, 0.55, 0], scale(dir(a), trunk * 2.2).map((v, n) => (n === 1 ? 0.14 : v)), scale(dir(a + 0.2), trunk * 4).map((v, n) => (n === 1 ? -0.08 : v))],
      [trunk * 0.55, trunk * 0.3, 0.04], 5, bark);
  }
  canopy(b, far, [0, height * 0.73, 0], spread * (far ? 0.75 : 1), height * 0.27, far ? 6 : clumps, color, far ? spread * 1.25 : spread * 0.82);
}

function birch(b, far) {
  b.tube([[0, -0.1, 0], [0.08, 2.8, 0], [-0.04, 6, 0.07]], [0.16, 0.11, 0.025], far ? 4 : 6, BIRCH);
  if (!far) {
    for (let i = 0; i < 4; i++) {
      const at = [0, 2.8 + i * 0.8, 0];
      b.tube([at, plus(at, scale(dir(i * 2.2, 0.7), 1.1))], [0.035, 0.01], 3, BIRCH, { sway: 0.4 });
    }
  }
  canopy(b, far, [0, 5, 0], far ? 0.8 : 1.3, 1.75, far ? 4 : 16, YOUNG, far ? 2 : 1.2);
}

/** Неровный, изогнутый ствол. */
function crooked(b, far) {
  const points = [[0, -0.2, 0], [0.3, 1.3, 0.05], [-0.15, 2.7, 0.3], [0.45, 4, 0.1], [0.35, 5.1, -0.1]];
  b.tube(points, [0.3, 0.23, 0.18, 0.11, 0.05], far ? 4 : 8, BARK);
  if (!far) {
    for (const [from, a] of [[2, 3.4], [3, 0.3], [2, 5.2]]) {
      const end = plus(points[from], scale(dir(a, 0.45), 1.5));
      b.tube([points[from], end], [0.1, 0.03], 5, BARK, { sway: 0.2 });
      canopy(b, false, plus(end, [0, 0.2, 0]), 0.75, 0.45, 5, OAK, 0.85);
    }
  }
  canopy(b, far, [0.35, 5.2, -0.1], 1.4, 0.9, far ? 5 : 12, OAK, far ? 1.8 : 1.1);
}

/** Сухостой: голые сучья. */
function dry(b, far) {
  b.tube([[0, -0.2, 0], [0.1, 2.6, 0], [0.02, 5.6, 0.1]], [0.27, 0.16, 0.02], far ? 4 : 8, DEAD);
  const limbs = far ? 4 : 11;
  for (let i = 0; i < limbs; i++) {
    const a = i * 2.3;
    const y = 1.7 + (i / limbs) * 3.4;
    const mid = [Math.cos(a) * 0.7, y + 0.35, Math.sin(a) * 0.7];
    const end = [Math.cos(a + 0.35) * 1.45, y + b.rnd(0.5, 1.1), Math.sin(a + 0.35) * 1.45];
    b.tube([[0, y, 0], mid, end], [0.08, 0.045, 0.008], far ? 3 : 5, DEAD, { sway: 0.2 });
    if (!far) b.tube([mid, plus(mid, scale(dir(a - 0.9, 0.7), 0.65))], [0.03, 0.006], 3, DEAD, { sway: 0.3 });
  }
}

/** Сломанное: обломанный ствол и упавшая рядом вершина. */
function broken(b, far) {
  b.tube([[0, -0.2, 0], [0.04, 1.4, 0], [0, 2.7, 0]], [0.36, 0.29, 0.25], far ? 5 : 9, BARK, { jag: 0.22, cap: CUT });
  b.tube([[0.15, 2.55, 0], [1.2, 0.95, 0.35], [3.1, 0.14, 0.95]], [0.2, 0.15, 0.05], far ? 4 : 7, DEAD);
  if (far) return;
  for (let i = 0; i < 5; i++) {
    const at = [1.2 + i * 0.4, 0.9 - i * 0.16, 0.35 + i * 0.12];
    b.tube([at, plus(at, scale(dir(i * 2.6, 0.5), 0.75))], [0.045, 0.008], 4, DEAD);
  }
  b.tube([[0, 1.5, 0], [-0.75, 2.1, 0.2]], [0.08, 0.02], 5, BARK);
}

function stump(b, far) {
  b.tube([[0, -0.15, 0], [0, 0.22, 0], [0, 0.55, 0]], [0.46, 0.34, 0.31], far ? 6 : 11, BARK, { cap: CUT });
  if (far) return;
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    b.tube([[0, 0.3, 0], [Math.cos(a) * 0.55, 0.07, Math.sin(a) * 0.55], [Math.cos(a) * 0.95, -0.08, Math.sin(a) * 0.95]], [0.15, 0.08, 0.02], 5, BARK);
  }
  b.blob([0.1, 0.55, -0.12], 0.14, 0.3, MOSS);
}

/** Поваленный ствол вдоль оси X, длиной 3 м. */
function fallen(b, far) {
  b.tube([[-1.5, 0.27, 0], [0, 0.3, 0.03], [1.5, 0.24, 0]], [0.3, 0.27, 0.22], far ? 5 : 10, BARK, { cap: CUT });
  b.tube([[-1.5, 0.27, 0], [-1.52, 0.27, 0]], [0.3, 0.29], far ? 5 : 10, BARK, { cap: CUT });
  if (far) return;
  b.tube([[0.4, 0.4, 0], [0.7, 0.95, 0.35]], [0.09, 0.02], 5, BARK);
  b.tube([[-0.5, 0.35, 0], [-0.8, 0.6, -0.55]], [0.08, 0.02], 5, BARK);
  for (const x of [-0.9, 0.15, 0.9]) b.blob([x, 0.54, 0.04], 0.2, 0.28, MOSS);
}

/** Три скрещённые карточки из одной точки. */
function tuft(b, kind, width, height, color, sway, cards = 3) {
  for (let i = 0; i < cards; i++) {
    const a = (i / cards) * Math.PI + 0.3;
    b.card([0, -0.04, 0], [Math.cos(a + 1.57) * 0.08, height, Math.sin(a + 1.57) * 0.08], dir(a), width, kind, color, [Math.cos(a + 1.57) * 0.4, 1, Math.sin(a + 1.57) * 0.4], sway);
  }
}

const MODELS = {
  spruceTall: (b, far) => spruce(b, far, { height: 11.5, radius: 2.3, tiers: 12, low: 0.28 }),
  spruceSmall: (b, far) => spruce(b, far, { height: 4.6, radius: 1.5, tiers: 7, color: rgb(0x5a8558) }),
  pine,
  oak: (b, far) => broad(b, far, { height: 7.4, trunk: 0.27, spread: 2.5, clumps: 22, color: OAK }),
  oldOak: (b, far) => broad(b, far, { height: 9, trunk: 0.58, spread: 3.3, clumps: 21, color: OLD, roots: 6 }),
  birch,
  crooked,
  dry,
  broken,
  stump,
  fallen,
  grass: (b) => tuft(b, 'grass', 0.62, 0.42, rgb(0x93a855), 0.5),
  tallGrass: (b) => tuft(b, 'grass', 0.85, 1.05, rgb(0xa3a85a), 1),
  dryGrass: (b) => tuft(b, 'grass', 0.75, 0.7, rgb(0xc3b068), 0.8),
  fern(b) {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      b.card([0, 0.04, 0], [Math.cos(a) * 0.62, 0.42 + b.rnd(-0.08, 0.1), Math.sin(a) * 0.62], dir(a + 1.57), 0.42, 'fern', scale(rgb(0x6f9a4a), b.rnd(0.85, 1.15)), [Math.cos(a) * 0.3, 1, Math.sin(a) * 0.3], 0.35);
    }
  },
  bush(b, far) {
    canopy(b, far, [0, 0.55, 0], 0.62, 0.42, far ? 3 : 9, rgb(0x5a7c40), far ? 1.05 : 0.72);
    if (!far) for (let i = 0; i < 4; i++) b.tube([[0, -0.05, 0], scale(dir(i * 1.7, 0.95), 0.75)], [0.03, 0.008], 3, BARK);
  },
  thicket(b, far) {
    for (const [x, z] of [[0, 0], [0.8, 0.3], [-0.6, 0.55], [0.1, -0.75]]) {
      canopy(b, far, [x, 0.6, z], 0.5, 0.5, far ? 2 : 6, rgb(0x4d6c3c), far ? 1.1 : 0.7);
    }
  },
  flowers(b) {
    tuft(b, 'grass', 0.4, 0.28, rgb(0x86a050), 0.5, 2);
    for (let i = 0; i < 5; i++) b.blob([b.rnd(-0.16, 0.16), b.rnd(0.2, 0.32), b.rnd(-0.16, 0.16)], 0.028, 0.6, rgb(i % 3 ? 0xe8e4d0 : 0xd8b84a), { sway: 0.3 });
  },
  mushroom(b) {
    for (const [x, z, k] of [[0, 0, 1], [0.13, 0.06, 0.65], [-0.07, 0.12, 0.5]]) {
      b.tube([[x, -0.02, z], [x, 0.11 * k, z]], [0.028 * k, 0.022 * k], 5, rgb(0xd9d0bc), { layer: 'solid' });
      b.blob([x, 0.12 * k, z], 0.075 * k, 0.5, k === 1 ? rgb(0xa8482e) : rgb(0xa9835a), { rough: 0.08 });
    }
  },
  litter(b) {
    // Опавшие листья лежат на земле.
    for (let i = 0; i < 5; i++) {
      const a = b.rnd(0, TAU);
      b.card([b.rnd(-0.6, 0.6), 0.025 + i * 0.004, b.rnd(-0.6, 0.6)], scale(dir(a), 0.55), dir(a + 1.57), 0.55, 'leaves', rgb([0x8a6a2e, 0x7a4e26, 0x9a7c34][i % 3]), [0, 1, 0], 0);
    }
  },
  twigs(b) {
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + b.rnd(-0.5, 0.5);
      const end = scale(dir(a), 0.55);
      b.tube([scale(end, -1).map((v, n) => (n === 1 ? 0.03 : v)), [0, 0.05 + i * 0.015, 0], end.map((v, n) => (n === 1 ? 0.03 : v))], [0.028, 0.022, 0.008], 4, DEAD);
    }
  },
  moss(b) {
    for (let i = 0; i < 4; i++) b.blob([b.rnd(-0.35, 0.35), 0.01, b.rnd(-0.35, 0.35)], b.rnd(0.18, 0.34), 0.16, MOSS);
  },
  rock(b) {
    b.blob([0, 0.2, 0], 0.55, 0.62, STONE, { rough: 0.3 });
    b.blob([0.1, 0.46, 0.05], 0.22, 0.25, MOSS);
  },
  boulder(b, far) {
    b.blob([0, 0.5, 0], 1.15, 0.75, STONE, { rough: 0.22, detail: far ? 0 : 1 });
    b.blob([1.05, 0.22, 0.4], 0.55, 0.7, STONE, { rough: 0.3 });
    b.blob([-0.8, 0.15, -0.7], 0.42, 0.65, STONE, { rough: 0.3 });
    if (!far) b.blob([-0.2, 1.3, 0.1], 0.6, 0.18, MOSS);
  },
};

export const KINDS = Object.keys(MODELS);
/** Деревья и крупное: у них есть дальняя модель и они видны до горизонта. */
export const BIG = new Set(['spruceTall', 'spruceSmall', 'pine', 'oak', 'oldOak', 'birch', 'crooked', 'dry', 'broken', 'stump', 'fallen', 'boulder']);

export function buildModel(kind, far = false) {
  const b = createBuilder(KINDS.indexOf(kind) * 97 + 11);
  MODELS[kind](b, far);
  return b.parts;
}
