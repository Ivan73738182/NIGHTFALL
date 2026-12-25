// Единый мир столкновений: лес, дом, мебель и граница участка.
import { box } from '../player/collision.js';
import { BUILDING } from './plan/building.js';
import { FOREST_COLLIDERS } from './plan/forest.js';
import { FURNITURE } from './plan/props.js';
import { groundHeight, HALF_SIZE, SPAWN_XZ } from './plan/terrain.js';

const SIZE = HALF_SIZE * 2 + 2;
const BOUNDS = [
  box(-HALF_SIZE - 0.5, -3, 0, 1, 12, SIZE),
  box(HALF_SIZE + 0.5, -3, 0, 1, 12, SIZE),
  box(0, -3, -HALF_SIZE - 0.5, SIZE, 12, 1),
  box(0, -3, HALF_SIZE + 0.5, SIZE, 12, 1),
];

export function createWorld() {
  return {
    boxes: [...BOUNDS, ...BUILDING, ...FURNITURE.map((f) => f.coll), ...FOREST_COLLIDERS],
    groundAt: groundHeight,
    spawn: { ...SPAWN_XZ, y: groundHeight(SPAWN_XZ.x, SPAWN_XZ.z) },
  };
}
