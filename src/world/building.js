import * as THREE from 'three';
import { mergedBoxes } from './merge.js';
import { BUILDING, HOUSE } from './plan/building.js';

export function createBuilding(materials) {
  const group = new THREE.Group();
  group.add(...mergedBoxes(BUILDING, materials));

  const floor = mergedBoxes([{
    material: 'floorboard',
    min: { x: HOUSE.minX, y: -0.2, z: HOUSE.minZ },
    max: { x: HOUSE.maxX, y: 0.012, z: HOUSE.maxZ },
  }], materials);
  group.add(...floor);

  // Переплёты и обломки досок в окнах.
  const frames = [];
  const bar = (x, y, z, w, h, d) => frames.push({
    material: 'darkwood', min: { x: x - w / 2, y, z: z - d / 2 }, max: { x: x + w / 2, y: y + h, z: z + d / 2 },
  });
  for (const floorY of [0, 3.1]) {
    for (const x of [-3.8, floorY ? 4.2 : 3.8]) {
      bar(x, floorY + 1, -7.87, 0.06, 1.2, 0.04);
      bar(x, floorY + 1.55, -7.87, 1.3, 0.06, 0.04);
      bar(x, floorY + 0.95, -7.84, 1.45, 0.07, 0.12);
    }
  }
  group.add(...mergedBoxes(frames, materials));
  return group;
}
