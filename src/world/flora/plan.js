// Где что растёт. Мир разбит на клетки; содержимое клетки выводится из её номера,
// поэтому лес одинаков на всех телефонах и его не нужно хранить в сохранении.
import { decorBoxes } from '../plan/decor.js';
import { box } from '../../player/collision.js';
import { BUSHES, GRASS, LOGS, ROCKS, TREES, TWIGS } from '../plan/forest.js';
import { FORDS, noise, waterAt, zoneAt } from '../plan/geography.js';
import { createRandom } from '../plan/random.js';
import { roadAt } from '../plan/roads.js';
import { siteAt } from '../plan/sites.js';
import { groundHeight, HALF_SIZE } from '../plan/terrain.js';

export const CELL = 16;
/** Ближе этого к дому расставлено вручную (plan/forest.js). */
const CORE = 37;
const TAU = Math.PI * 2;

/** Половина толщины ствола при масштабе 1. Чего здесь нет — проходится насквозь. */
export const TRUNK = {
  spruceTall: 0.34, spruceSmall: 0.17, pine: 0.24, oak: 0.3, oldOak: 0.62, birch: 0.14,
  crooked: 0.27, dry: 0.23, broken: 0.31, stump: 0.34, boulder: 1.05,
};

const FOREST = {
  dense: { chance: 0.82, kinds: { spruceTall: 30, spruceSmall: 18, pine: 16, oak: 14, oldOak: 4, birch: 5, crooked: 4, dry: 3, broken: 2, stump: 2, fallen: 4 } },
  sparse: { chance: 0.27, kinds: { birch: 22, oak: 22, pine: 16, spruceSmall: 14, spruceTall: 8, oldOak: 4, crooked: 6, stump: 4, fallen: 3 } },
  hills: { chance: 0.2, kinds: { pine: 45, spruceSmall: 20, spruceTall: 15, crooked: 10, dry: 6, stump: 4 } },
  waste: { chance: 0.13, kinds: { dry: 40, broken: 20, stump: 20, fallen: 12, crooked: 8 } },
  field: { chance: 0.012, kinds: { oldOak: 45, oak: 30, dry: 15, stump: 10 } },
  tall: { chance: 0.045, kinds: { birch: 45, oak: 20, crooked: 20, dry: 15 } },
};

const GROUND = {
  dense: { grass: 0.3, blades: { grass: 1 }, extra: { fern: 0.1, bush: 0.025, thicket: 0.012, mushroom: 0.012, litter: 0.09, twigs: 0.04, moss: 0.04, rock: 0.008 } },
  sparse: { grass: 0.66, blades: { grass: 8, tallGrass: 1 }, extra: { fern: 0.022, bush: 0.028, flowers: 0.022, litter: 0.02, twigs: 0.012, rock: 0.007, mushroom: 0.004 } },
  field: { grass: 0.8, blades: { dryGrass: 6, grass: 4 }, extra: { flowers: 0.04, bush: 0.006, rock: 0.003 } },
  tall: { grass: 0.92, blades: { tallGrass: 8, grass: 2 }, extra: { bush: 0.014, flowers: 0.016 } },
  hills: { grass: 0.42, blades: { grass: 6, dryGrass: 4 }, extra: { rock: 0.035, bush: 0.014, moss: 0.018, flowers: 0.008 } },
  waste: { grass: 0.2, blades: { dryGrass: 1 }, extra: { rock: 0.028, twigs: 0.04, bush: 0.005, litter: 0.01 } },
};

const GRASSY = new Set(['grass', 'dryGrass', 'flowers']);

function pick(weights, roll) {
  const entries = Object.entries(weights);
  let at = roll * entries.reduce((n, [, w]) => n + w, 0);
  for (const [name, w] of entries) if ((at -= w) <= 0) return name;
  return entries[entries.length - 1][0];
}

const cellOf = (v) => Math.floor(v / CELL);
const keyOf = (i, j) => (i + 512) * 4096 + (j + 512);
const seeded = (i, j, salt) => createRandom(Math.imul(i + 1000, 73856093) ^ Math.imul(j + 1000, 19349663) ^ salt);

/** Мокро или на броде: тут ничего крупного. */
function watery(x, z, gap) {
  return waterAt(x, z).distance < gap || FORDS.some((f) => Math.hypot(x - f.x, z - f.z) < 10);
}
const wild = (x, z) => Math.max(Math.abs(x), Math.abs(z)) >= CORE && Math.max(Math.abs(x), Math.abs(z)) < HALF_SIZE - 2;

function item(kind, x, z, rot, scale, extra) {
  return { kind, x, z, y: groundHeight(x, z), rot, scale, ...extra };
}

// Боковые камни модели валуна: x, z, радиус, высота.
const BOULDER_SIDES = [[1.05, 0.4, 0.55, 0.6], [-0.8, -0.7, 0.42, 0.42]];

/** Коллизия ствола или лежащего бревна. */
function withBox(o) {
  if (o.kind === 'fallen') {
    const along = Math.abs(Math.cos(o.rot)) > 0.5;
    o.box = box(o.x, o.y - 0.4, o.z, along ? 3 * o.scale : 0.55 * o.scale, 0.4 + 0.5 * o.scale, along ? 0.55 * o.scale : 3 * o.scale);
  } else if (TRUNK[o.kind]) {
    const size = TRUNK[o.kind] * o.scale * 2;
    const tall = o.kind === 'stump' ? 0.5 * o.scale : o.kind === 'boulder' ? 1.2 * o.scale : 5;
    o.box = box(o.x, o.y - 0.6, o.z, size, 0.6 + tall, size);
    // У валуна по бокам ещё два камня: они тоже твёрдые.
    if (o.kind === 'boulder') o.more = BOULDER_SIDES.map(([dx, dz, r, h]) => box(
      o.x + (dx * Math.cos(o.rot) + dz * Math.sin(o.rot)) * o.scale, o.y - 0.6,
      o.z + (dz * Math.cos(o.rot) - dx * Math.sin(o.rot)) * o.scale, r * 1.7 * o.scale, 0.6 + h * o.scale, r * 1.7 * o.scale));
  }
  return o;
}

// ——— Участок у дома: прежние места и прежние коллизии, новые модели ———

const coreSolids = new Map();
const corePlants = new Map();
function put(map, o) {
  const key = keyOf(cellOf(o.x), cellOf(o.z));
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(o);
}

{
  const rnd = createRandom(4021);
  // Только тонкие стволы: коллизии участка остались прежними.
  const alive = { spruceTall: 0.66, spruceSmall: 1.15, pine: 0.75, oak: 0.8, birch: 0.95, crooked: 0.85 };
  for (const t of TREES) {
    const kind = t.variant === 2 ? (rnd() < 0.75 ? 'dry' : 'broken') : Object.keys(alive)[Math.floor(rnd(0, 6))];
    put(coreSolids, { kind, x: t.x, y: t.y, z: t.z, rot: t.rot, scale: t.scale * (alive[kind] ?? 0.8) });
    if (rnd() < 0.3) put(corePlants, item('litter', t.x + rnd(-1, 1), t.z + rnd(-1, 1), rnd(0, TAU), rnd(0.8, 1.3)));
    if (rnd() < 0.06) put(corePlants, item('mushroom', t.x + rnd(-0.8, 0.8), t.z + rnd(-0.8, 0.8), rnd(0, TAU), rnd(0.8, 1.4)));
  }
  for (const r of ROCKS) put(coreSolids, { kind: 'rock', x: r.x, y: r.y, z: r.z, rot: r.rot, scale: r.scale * 1.15 });
  for (const l of LOGS) {
    put(coreSolids, {
      kind: 'fallen', x: l.x, y: l.y, z: l.z, rot: l.alongX ? 0 : Math.PI / 2,
      scale: l.radius / 0.28, long: l.length / 3,
    });
  }
  for (const b of BUSHES) put(corePlants, { kind: 'bush', x: b.x, y: b.y, z: b.z, rot: b.rot, scale: b.scale * 1.15 });
  for (const g of GRASS) {
    const roll = rnd();
    const kind = roll < 0.04 ? 'fern' : roll < 0.06 ? 'flowers' : roll < 0.13 ? 'tallGrass' : 'grass';
    put(corePlants, { kind, x: g.x, y: g.y, z: g.z, rot: g.rot, scale: g.scale * (kind === 'tallGrass' ? 0.7 : 0.9) });
  }
  for (const w of TWIGS) put(corePlants, { kind: 'twigs', x: w.x, y: w.y, z: w.z, rot: w.rot, scale: w.scale });
}

// ——— Большой мир ———

const solids = new Map();
const plants = new Map();

/** Деревья, пни, брёвна и камни клетки. */
export function cellSolids(i, j) {
  const key = keyOf(i, j);
  let list = solids.get(key);
  if (list) return list;
  list = [...(coreSolids.get(key) ?? [])];
  const rnd = seeded(i, j, 11);
  const x0 = i * CELL;
  const z0 = j * CELL;
  if (Math.abs(x0 + CELL / 2) < HALF_SIZE + CELL && Math.abs(z0 + CELL / 2) < HALF_SIZE + CELL) {
    // Валуны ставим первыми: деревья их обходят.
    const zone = zoneAt(x0 + CELL / 2, z0 + CELL / 2);
    if (rnd() < (zone === 'hills' ? 0.45 : zone === 'waste' ? 0.22 : 0.06)) {
      const x = x0 + rnd(2, CELL - 2);
      const z = z0 + rnd(2, CELL - 2);
      if (wild(x, z) && !watery(x, z, 2) && roadAt(x, z).edge > 3 && siteAt(x, z).distance > 4) list.push(withBox(item('boulder', x, z, rnd(0, TAU), rnd(0.6, 1.5))));
    }
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        // Числа берём всегда одинаково, чтобы клетка не зависела от отсева.
        const x = x0 + a * 4 + rnd(0.5, 3.5);
        const z = z0 + b * 4 + rnd(0.5, 3.5);
        const roll = rnd();
        const which = rnd();
        const rot = rnd(0, TAU);
        const scale = rnd(0.78, 1.28);
        if (!wild(x, z) || watery(x, z, 1.8) || roadAt(x, z).edge < 2 || siteAt(x, z).distance < 3.5) continue;
        const forest = FOREST[zoneAt(x, z)];
        if (!forest) continue;
        // Поляны и рощицы: густота плавает.
        const glade = noise(x / 23 + 9, z / 23) > 0.68 ? 0.08 : 1;
        if (roll > forest.chance * glade * (0.55 + noise(x / 9, z / 9) * 0.9)) continue;
        if (list.some((o) => o.kind === 'boulder' && Math.hypot(o.x - x, o.z - z) < 1.6 * o.scale + 0.5)) continue;
        const kind = pick(forest.kinds, which);
        list.push(withBox(item(kind, x, z, kind === 'fallen' ? (rot > Math.PI ? Math.PI / 2 : 0) : rot, scale)));
      }
    }
  }
  // Камни и деревья не растут сквозь столбы, машины и прочие предметы.
  list = list.filter((o) => !o.box || !decorBoxes(o.box.min.x, o.box.min.z, o.box.max.x, o.box.max.z)
    .some((d) => d.min.y < o.box.max.y && d.max.y > o.box.min.y));
  solids.set(key, list);
  return list;
}

/** Трава, кусты и прочая мелочь клетки: только для отрисовки, поэтому кэш небольшой. */
export function cellPlants(i, j) {
  const key = keyOf(i, j);
  let list = plants.get(key);
  if (list) return list;
  list = [...(corePlants.get(key) ?? [])];
  const rnd = seeded(i, j, 29);
  const N = 13;
  const step = CELL / N;
  for (let a = 0; a < N; a++) {
    for (let b = 0; b < N; b++) {
      const x = i * CELL + (a + rnd(0.05, 0.95)) * step;
      const z = j * CELL + (b + rnd(0.05, 0.95)) * step;
      const roll = rnd();
      const which = rnd();
      const rot = rnd(0, TAU);
      const scale = rnd(0.7, 1.35);
      const rank = rnd(); // порядок прореживания на слабых телефонах
      if (!wild(x, z)) continue;
      const water = waterAt(x, z).distance;
      if (water < 0.3 || FORDS.some((f) => Math.hypot(x - f.x, z - f.z) < 8)) continue;
      // На полотне не растёт ничего, на обочине только трава.
      const { edge } = roadAt(x, z);
      const plot = siteAt(x, z);
      // На лугу, поляне и кладбище трава остаётся.
      if (edge < 0.25 || (plot.distance < 1 && !plot.site.grass)) continue;
      if (edge < 1.2) {
        if (roll < 0.35) list.push(item('grass', x, z, rot, scale * 0.8, { rank }));
        continue;
      }
      // Камыши вдоль берега.
      if (water < 3.5) {
        if (roll < 0.6) list.push(item('tallGrass', x, z, rot, scale, { rank }));
        continue;
      }
      const ground = GROUND[zoneAt(x, z)];
      if (!ground) continue;
      let at = 0;
      let kind = null;
      for (const [name, chance] of Object.entries(ground.extra)) {
        if (roll < (at += chance)) {
          kind = name;
          break;
        }
      }
      if (!kind && roll < at + ground.grass) kind = pick(ground.blades, which);
      // На площадках трава низкая и без кустов, чтобы было видно, что там стоит.
      const low = plot.distance < 1 && plot.site.grass;
      // Камни твёрдые: у построек их нет, чтобы не загородить дверь.
      if (kind === 'rock' && plot.distance < 3.5) kind = null;
      if (kind && !(low && kind !== 'tallGrass' && !GRASSY.has(kind))) {
        list.push(low ? item('grass', x, z, rot, scale * 0.55, { rank }) : item(kind, x, z, rot, scale, { rank }));
      }
    }
  }
  if (plants.size > 260) plants.delete(plants.keys().next().value);
  plants.set(key, list);
  return list;
}

const pebbles = new Map();

/** Камни среди травы: рисуются вместе с мелочью, но пройти сквозь них нельзя. */
export function cellRocks(i, j) {
  const key = keyOf(i, j);
  let list = pebbles.get(key);
  if (!list) {
    list = cellPlants(i, j).filter((o) => o.kind === 'rock' && wild(o.x, o.z))
      .map((o) => box(o.x, o.y - 0.4, o.z, 0.9 * o.scale, 0.4 + 0.52 * o.scale, 0.9 * o.scale));
    pebbles.set(key, list);
  }
  return list;
}

/** Коллизии стволов и камней большого мира в прямоугольнике (участок у дома уже в world.boxes). */
export function trunksIn(minX, minZ, maxX, maxZ) {
  const found = [];
  // Запас на самые широкие валуны и брёвна у края клетки.
  for (let i = cellOf(minX - 2.5); i <= cellOf(maxX + 2.5); i++) {
    for (let j = cellOf(minZ - 2.5); j <= cellOf(maxZ + 2.5); j++) {
      const take = (b) => {
        if (b && b.max.x >= minX && b.min.x <= maxX && b.max.z >= minZ && b.min.z <= maxZ) found.push(b);
      };
      for (const o of cellSolids(i, j)) {
        take(o.box);
        o.more?.forEach(take);
      }
      cellRocks(i, j).forEach(take);
    }
  }
  return found;
}
