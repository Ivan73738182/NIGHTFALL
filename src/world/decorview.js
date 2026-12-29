// Детали мира на экране: всё склеено по участкам 64 × 64 м, мелочь видна только вблизи.
import * as THREE from 'three';
import { boxGeometry, mergeNamed } from './merge.js';
import { DECOR, WIRES } from './plan/decor.js';

const CHUNK = 64;
const RADIUS = CHUNK * 0.71; // половина диагонали участка
const SMALL_FAR = 40; // метров: дальше мелочь не рисуем
const chunkOf = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;

export function createDecorView(materials, lite = false) {
  const group = new THREE.Group();
  const chunks = new Map();
  const chunk = (x, z) => {
    const key = chunkOf(x, z);
    if (!chunks.has(key)) {
      chunks.set(key, {
        x: (Math.floor(x / CHUNK) + 0.5) * CHUNK, z: (Math.floor(z / CHUNK) + 0.5) * CHUNK,
        big: [], small: [], wires: [], views: {},
      });
    }
    return chunks.get(key);
  };
  for (const o of DECOR) {
    const list = chunk(o.x, o.z)[o.small ? 'small' : 'big'];
    for (const part of o.parts) {
      const geometry = boxGeometry(part);
      geometry.rotateY(o.yaw);
      geometry.translate(o.x, o.y, o.z);
      list.push({ name: part.material, geometry });
    }
  }
  for (const wire of WIRES) chunk(wire[0], wire[2]).wires.push(...wire);

  const wireMaterial = new THREE.LineBasicMaterial({ color: 0x17181b });
  for (const c of chunks.values()) {
    for (const size of ['big', 'small']) {
      const own = new THREE.Group();
      for (const mesh of mergeNamed(c[size], materials, lite)) {
        if (size === 'small') mesh.castShadow = false;
        own.add(mesh);
      }
      c.views[size] = own;
      group.add(own);
    }
    if (c.wires.length) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(c.wires, 3));
      c.views.big.add(new THREE.LineSegments(geometry, wireMaterial));
    }
  }

  return {
    object: group,
    update(eye, far) {
      for (const c of chunks.values()) {
        const distance = Math.hypot(eye.x - c.x, eye.z - c.z) - RADIUS;
        c.views.big.visible = distance < far;
        c.views.small.visible = distance < Math.min(lite ? SMALL_FAR / 2 : SMALL_FAR, far);
      }
    },
  };
}
