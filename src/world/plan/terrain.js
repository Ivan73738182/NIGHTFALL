// Форма земли и тропинки. Чистые функции: общие для физики и рендера.
import { relief, WATER_LEVEL } from './geography.js';
import { bridgeRails, createGrading } from './roads.js';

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

export function groundHeight(x, z) {
  return grading.height(x, z, landHeight(x, z));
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
