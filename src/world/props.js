import * as THREE from 'three';
import { mergedBoxes } from './merge.js';
import { DEBRIS, FIXTURES, FURNITURE } from './plan/props.js';

export function createProps(materials) {
  const group = new THREE.Group();
  group.add(...mergedBoxes([...FURNITURE.flatMap((f) => f.parts), ...FIXTURES, ...DEBRIS], materials));
  return group;
}
