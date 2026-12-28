import { createDoors } from '../interact/doors.js';
// Единый мир столкновений: лес, дом, мебель и граница участка.
import { box } from '../player/collision.js';
import { BUILDING, HOUSE, BASEMENT } from './plan/building.js';
import { FOREST_COLLIDERS } from './plan/forest.js';
import { FURNITURE } from './plan/props.js';
import { groundHeight, HALF_SIZE, waterDepth } from './plan/terrain.js';

const SIZE = HALF_SIZE * 2 + 2;
const BOUNDS = [
  box(-HALF_SIZE - 0.5, -3, 0, 1, 60, SIZE),
  box(HALF_SIZE + 0.5, -3, 0, 1, 60, SIZE),
  box(0, -3, -HALF_SIZE - 0.5, SIZE, 60, 1),
  box(0, -3, HALF_SIZE + 0.5, SIZE, 60, 1),
];

/** Под домом земли нет: там подвал. */
function floorAt(x, z) {
  const inside = x > HOUSE.minX && x < HOUSE.maxX && z > HOUSE.minZ && z < HOUSE.maxZ;
  return inside ? BASEMENT : groundHeight(x, z);
}

export function createWorld() {
  const doors = createDoors();
  return {
    doors,
    boxes: [
      ...BOUNDS, ...BUILDING, ...doors.boxes,
      ...FURNITURE.map((f) => f.coll).filter(Boolean), ...FOREST_COLLIDERS,
    ],
    groundAt: floorAt,
    waterAt: waterDepth,
    spawn: { x: -3, y: 0.012, z: -11.5 }, // гостиная
  };
}
