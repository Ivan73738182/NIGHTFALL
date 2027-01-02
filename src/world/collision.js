import { createDoors } from '../interact/doors.js';
// Единый мир столкновений: лес, дом, мебель и граница участка.
import { box } from '../player/collision.js';
import { trunksIn } from './flora/plan.js';
import { BUNKERS, inBunker } from './plan/bunkers.js';
import { buildingBoxes } from './plan/buildings.js';
import { decorBoxes } from './plan/decor.js';
import { BUILDING, HOUSE, BASEMENT } from './plan/building.js';
import { FOREST_COLLIDERS } from './plan/forest.js';
import { FURNITURE } from './plan/props.js';
import { BRIDGE_RAILS, HALF_SIZE, surfaceHeight, waterDepth } from './plan/terrain.js';

const SIZE = HALF_SIZE * 2 + 2;
const BOUNDS = [
  box(-HALF_SIZE - 0.5, -3, 0, 1, 60, SIZE),
  box(HALF_SIZE + 0.5, -3, 0, 1, 60, SIZE),
  box(0, -3, -HALF_SIZE - 0.5, SIZE, 60, 1),
  box(0, -3, HALF_SIZE + 0.5, SIZE, 60, 1),
];

/** Под домом земли нет: там подвал. */
function floorAt(x, z) {
  if (inBunker(x)) return 0;
  const inside = x > HOUSE.minX && x < HOUSE.maxX && z > HOUSE.minZ && z < HOUSE.maxZ;
  return inside ? BASEMENT : surfaceHeight(x, z);
}

export function createWorld() {
  const doors = createDoors();
  const boxes = [
    ...BOUNDS, ...BUILDING, ...doors.boxes,
    ...FURNITURE.map((f) => f.coll).filter(Boolean), ...FOREST_COLLIDERS,
    ...BUNKERS.flatMap((b) => b.boxes),
  ];
  // Стволов большого мира тысячи: в общий список их не кладём, а берём только соседние.
  const solidsIn = (minX, minZ, maxX, maxZ) => trunksIn(minX, minZ, maxX, maxZ).concat(buildingBoxes(minX, minZ, maxX, maxZ), decorBoxes(minX, minZ, maxX, maxZ), BRIDGE_RAILS.filter(
    (b) => b.max.x >= minX && b.min.x <= maxX && b.max.z >= minZ && b.min.z <= maxZ));
  const trunks = (x, z, reach) => solidsIn(x - reach, z - reach, x + reach, z + reach);
  return {
    doors,
    boxes,
    trunks,
    /** Всё, во что можно упереться рядом с точкой. */
    around(pos, reach = 3) {
      // Из дома и участка тоже берём только соседнее: шаг игрока перебирает список много раз за кадр.
      const found = trunks(pos.x, pos.z, reach);
      const r = reach + 1;
      for (const b of boxes) {
        if (b.max.x >= pos.x - r && b.min.x <= pos.x + r && b.max.z >= pos.z - r && b.min.z <= pos.z + r) found.push(b);
      }
      return found;
    },
    /** Всё, что может заслонить вид от a до b. */
    between: (a, b) => boxes.concat(solidsIn(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z))),
    groundAt: floorAt,
    waterAt: waterDepth,
    spawn: { x: -3, y: 0.012, z: -11.5 }, // гостиная
  };
}
