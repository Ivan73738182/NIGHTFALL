// Расстановка леса. Только данные; коллизии берутся отсюда же.
import { box } from '../../player/collision.js';
import { createRandom } from './random.js';
import { roadAt } from './roads.js';
import { distanceToPath, distanceToRoad, groundHeight, onBuilding, siteDistance, CORE_HALF, SPAWN_XZ } from './terrain.js';

const rnd = createRandom(1307);

function scatter(count, { path, site, spacing = 0, edge = 0.8 }, extra) {
  const list = [];
  for (let tries = 0; list.length < count && tries < count * 30; tries++) {
    const x = rnd(-CORE_HALF + edge, CORE_HALF - edge);
    const z = rnd(-CORE_HALF + edge, CORE_HALF - edge);
    if (onBuilding(x, z) || distanceToPath(x, z) < path || siteDistance(x, z) < site) continue;
    if (Math.hypot(x - SPAWN_XZ.x, z - SPAWN_XZ.z) < 2.5) continue;
    if (spacing && list.some((o) => Math.hypot(o.x - x, o.z - z) < spacing)) continue;
    list.push({ x, z, y: groundHeight(x, z), rot: rnd(0, Math.PI * 2), ...extra() });
  }
  return list;
}

// Расставляем как раньше, а потом убираем то, что мешает дороге: остальной лес не меняется.
function offRoad(gap, list) {
  // Новые выезды с участка тоже расчищены.
  return list.filter((o) => distanceToRoad(o.x, o.z) > gap && roadAt(o.x, o.z).edge > gap - 2);
}

export const TREES = offRoad(2.7, scatter(390, { path: 2, site: 1.5, spacing: 2.1, edge: -6 }, () => ({
  scale: rnd(0.75, 1.45),
  variant: Math.floor(rnd(0, 3)), // 2 — мёртвое сухое дерево
})));

export const ROCKS = offRoad(2.6, scatter(60, { path: 1.6, site: 0.5, spacing: 2 }, () => ({ scale: rnd(0.25, 0.9) })));
export const BUSHES = offRoad(1.9, scatter(170, { path: 1.3, site: 0.3 }, () => ({ scale: rnd(0.4, 1) })));
export const GRASS = offRoad(1.3, scatter(2600, { path: 0.9, site: 0 }, () => ({ scale: rnd(0.6, 1.5) })));
export const TWIGS = scatter(260, { path: 0.3, site: 0 }, () => ({ scale: rnd(0.5, 1.4) }));
// Поваленные деревья лежат вдоль оси x или z: так коллизия совпадает с видом.
export const LOGS = offRoad(4.2, scatter(12, { path: 3, site: 3.5, spacing: 7, edge: 3 }, () => ({
  length: rnd(2.2, 4), radius: rnd(0.22, 0.34), alongX: rnd() > 0.5,
})));

export const FOREST_COLLIDERS = [
  ...TREES.map((t) => box(t.x, t.y - 0.6, t.z, 0.5 * t.scale, 6, 0.5 * t.scale)),
  ...ROCKS.map((r) => box(r.x, r.y - 0.5, r.z, r.scale * 1.3, 0.5 + r.scale * 0.6, r.scale * 1.3)),
  ...LOGS.map((l) => box(l.x, l.y - 0.4, l.z,
    l.alongX ? l.length : l.radius * 1.8, 0.4 + l.radius * 1.8, l.alongX ? l.radius * 1.8 : l.length)),
];
