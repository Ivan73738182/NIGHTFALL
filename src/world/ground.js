import * as THREE from 'three';
import { createRandom } from './plan/random.js';
import { distanceToPath, groundHeight, HALF_SIZE } from './plan/terrain.js';
import { noiseTexture } from './textures.js';

export function createGround() {
  const size = HALF_SIZE * 2 + 16;
  const geometry = new THREE.PlaneGeometry(size, size, 152, 152);
  geometry.rotateX(-Math.PI / 2);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const soil = new THREE.Color(0x4b5640);
  const path = new THREE.Color(0x88715a);
  const color = new THREE.Color();
  const rnd = createRandom(9);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // Внутри дома земля чуть ниже дощатого пола.
    const inside = Math.abs(x) < 5.9 && z > -17.9 && z < -8.1;
    pos.setY(i, inside ? -0.05 : groundHeight(x, z));
    const t = THREE.MathUtils.smoothstep(distanceToPath(x, z), 0.5, 1.6);
    color.copy(path).lerp(soil, t).multiplyScalar(rnd(0.8, 1.15));
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const map = noiseTexture({ base: 200, spread: 55, seed: 11 });
  map.repeat.set(30, 30);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map, vertexColors: true }));
  mesh.receiveShadow = true;
  return mesh;
}
