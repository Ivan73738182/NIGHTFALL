import * as THREE from 'three';
import { mergedBoxes } from './merge.js';
import { BUILDING } from './plan/building.js';
import { createRoof } from './roof.js';

export function createBuilding(materials) {
  const group = new THREE.Group();
  group.add(...mergedBoxes(BUILDING, materials), createRoof(materials));
  return group;
}
