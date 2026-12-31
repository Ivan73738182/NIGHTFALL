import * as THREE from 'three';
import { mergedBoxes } from './merge.js';
import { INTERIOR } from './plan/interior.js';
import { DEBRIS, FIXTURES, FURNITURE } from './plan/props.js';

export function createProps(materials) {
  const group = new THREE.Group();
  group.add(...mergedBoxes([...FURNITURE.flatMap((f) => f.parts), ...FIXTURES, ...INTERIOR, ...DEBRIS], materials));
  return group;
}
