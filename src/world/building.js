import * as THREE from 'three';
import { mergedBoxes } from './merge.js';
import { BUILDING, GROUND_FLOOR, WINDOW_FRAMES } from './plan/building.js';

export function createBuilding(materials) {
  const group = new THREE.Group();
  group.add(...mergedBoxes(BUILDING, materials));

  group.add(...mergedBoxes([GROUND_FLOOR, ...WINDOW_FRAMES], materials));
  return group;
}
