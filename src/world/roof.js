// Двускатная крыша, фронтоны и солнечные панели (только вид).
import * as THREE from 'three';
import { HOUSE } from './plan/building.js';

export function createRoof(materials) {
  const group = new THREE.Group();
  const midZ = (HOUSE.minZ + HOUSE.maxZ) / 2;
  const half = (HOUSE.maxZ - HOUSE.minZ) / 2 + 0.5;
  const rise = 2.3;
  const angle = Math.atan2(rise, half);
  const length = Math.hypot(half, rise);
  const width = HOUSE.maxX - HOUSE.minX + 0.8;

  for (const side of [1, -1]) {
    const slope = new THREE.Group();
    slope.position.set(0, 6.2 + rise / 2, midZ + (side * half) / 2);
    slope.rotation.x = side * angle;
    slope.add(new THREE.Mesh(new THREE.BoxGeometry(width, 0.16, length), materials.roof));
    if (side === 1) {
      const frame = new THREE.BoxGeometry(1.75, 0.06, 2.25);
      const cell = new THREE.BoxGeometry(1.63, 0.02, 2.13);
      for (let i = 0; i < 6; i++) {
        const x = -5 + i * 2;
        const metal = new THREE.Mesh(frame, materials.metal);
        metal.position.set(x, 0.14, 0);
        const panel = new THREE.Mesh(cell, materials.panel);
        panel.position.set(x, 0.19, 0);
        slope.add(metal, panel);
      }
    }
    group.add(slope);
  }

  for (const x of [HOUSE.minX + 0.05, HOUSE.maxX - 0.05]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(
      [x, 6.2, HOUSE.maxZ, x, 6.2 + rise - 0.15, midZ, x, 6.2, HOUSE.minZ], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 3, 1.2, 6, 0], 2));
    geometry.computeVertexNormals();
    const gable = materials.siding.clone();
    gable.side = THREE.DoubleSide;
    group.add(new THREE.Mesh(geometry, gable));
  }
  return group;
}
