// Форма земли и тропинки. Чистые функции: общие для физики и рендера.
import { relief, WATER_LEVEL } from './geography.js';
import { bridgeRails, createGrading, roadAt } from './roads.js';
import { PLOTS } from './sites.js';

/** Половина стороны всего мира: карта 480 × 480 м. */
export const HALF_SIZE = 240;
/** Участок вокруг дома: его лес, тропинки и дорога расставлены в этих пределах. */
export const CORE_HALF = 30;
export const SPAWN_XZ = { x: 0, z: 22 };
/** Участок вокруг здания выровнен. */
export const SITE = { minX: -11, maxX: 16.5, minZ: -23, maxZ: -3 };
/** Пятна застройки: здесь не растёт трава и не лежат ветки. */
const FOOTPRINTS = [[-8.8, 8.1, -20.1, -5.5], [8.3, 14.4, -17.3, -8.7]];
export const onBuilding = (x, z) =>
  FOOTPRINTS.some(([a, b, c, d]) => x > a && x < b && z > c && z < d);

const PATH = [[0, 26], [0, 22], [-3, 15], [2.5, 8], [1, 1], [0, -4], [0, -5.5]];

/** Грунтовая дорога: из гаража и по кругу через лес. */
export const ROAD = [
  [11.25, -9], [11.25, 1], [13, 9], [10, 18], [1, 22], [-10, 20],
  [-17, 11], [-16, 2], [-8, 1], [2, 1.5], [11.25, 1],
];

export const distanceToPath = (x, z) => distanceToLine(PATH, x, z);
export const distanceToRoad = (x, z) => distanceToLine(ROAD, x, z);

function distanceToLine(line, x, z) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1];
    const [bx, bz] = line[i];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

const smooth = (t) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};

export function siteDistance(x, z) {
  return Math.hypot(
    Math.max(SITE.minX - x, 0, x - SITE.maxX),
    Math.max(SITE.minZ - z, 0, z - SITE.maxZ),
  );
}

/** Земля без дорог. */
function landHeight(x, z) {
  const hills =
    Math.sin(x * 0.21) * Math.cos(z * 0.17) * 0.55 +
    Math.sin(x * 0.53 + z * 0.41) * 0.16 +
    Math.cos(z * 0.77 - x * 0.29) * 0.07;
  const path = 0.35 + 0.65 * smooth((distanceToPath(x, z) - 0.8) / 3);
  return relief(x, z, hills * path * smooth(siteDistance(x, z) / 5));
}

const grading = createGrading(landHeight);
export const BRIDGES = grading.bridges;
export const BRIDGE_RAILS = bridgeRails(BRIDGES);
/** Высота настила моста в точке или null. */
export const deckAt = grading.deckAt;

const graded = (x, z) => grading.height(x, z, landHeight(x, z));

const PAD_FLAT = 4; // метров ровной земли вокруг здания
const PAD_SLOPE = 8;
/** Высота пола каждого участка: между его серединой и дорогой, но не ниже берега. */
export const PADS = new Map(PLOTS.map((s) => [s.id, Math.max(WATER_LEVEL + 0.6, (graded(s.x, s.z) + s.road.h) / 2)]));

export function groundHeight(x, z) {
  let h = graded(x, z);
  // Под самим зданием пол задаёт только его участок: соседние площадки не мешают.
  const own = PLOTS.find((s) => Math.abs(x - s.x) <= s.hw + 1.5 && Math.abs(z - s.z) <= s.hd + 1.5);
  if (own) return h + (PADS.get(own.id) - h) * smooth(roadAt(x, z).edge / 3);
  for (const s of PLOTS) {
    const dx = Math.abs(x - s.x) - s.hw - PAD_FLAT;
    if (dx >= PAD_SLOPE) continue;
    const dz = Math.abs(z - s.z) - s.hd - PAD_FLAT;
    if (dz >= PAD_SLOPE) continue;
    let k = 1 - smooth(Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) / PAD_SLOPE);
    k *= smooth(roadAt(x, z).edge / 3); // дорогу площадка не трогает
    h += (PADS.get(s.id) - h) * k;
  }
  return h;
}

/** То, по чему идут и едут: настил моста или земля. */
export function surfaceHeight(x, z) {
  const ground = groundHeight(x, z);
  const deck = deckAt(x, z);
  return deck === null ? ground : Math.max(deck, ground);
}

/** Сколько воды над землёй в этой точке (0 — сухо). */
export function waterDepth(x, z) {
  if (Math.max(Math.abs(x), Math.abs(z)) < 34) return 0; // у дома воды нет, а под ним подвал
  if (deckAt(x, z) !== null) return 0; // на мосту сухо
  return Math.max(0, WATER_LEVEL - groundHeight(x, z));
}

/** Точка внутри дома или на самой его кромке: там ничего не должно уходить под пол. */
export const underHouse = (x, z) => x > -8.2 && x < 8.2 && z > -20.2 && z < -7.8;
