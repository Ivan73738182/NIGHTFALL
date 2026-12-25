import * as THREE from 'three';
import { LEVEL } from './level.js';

const COLORS = {
  floor: 0x24262b, wall: 0x3a3f47, beam: 0x4a3b30, crate: 0x6b5138, pillar: 0x50555e,
};

export function createScene() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05070a);
  scene.fog = new THREE.FogExp2(0x05070a, 0.055);

  scene.add(new THREE.HemisphereLight(0x8fa4c8, 0x1a1410, 0.9));
  for (const [x, y, z, color] of [[0, 3, 4, 0xffc27a], [-5, 3, -7, 0x6f8cff], [6, 3, -6, 0xff5a46]]) {
    const light = new THREE.PointLight(color, 22, 14, 2);
    light.position.set(x, y, z);
    scene.add(light);
  }

  const materials = {};
  for (const b of LEVEL) {
    materials[b.kind] ??= new THREE.MeshLambertMaterial({ color: COLORS[b.kind] });
    const size = [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
    const geometry = new THREE.BoxGeometry(...size);
    const mesh = new THREE.Mesh(geometry, materials[b.kind]);
    mesh.position.set(b.min.x + size[0] / 2, b.min.y + size[1] / 2, b.min.z + size[2] / 2);
    scene.add(mesh);
    if (b.kind !== 'floor') {
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(geometry),
        new THREE.LineBasicMaterial({ color: 0x0b0d11 }),
      );
      edges.position.copy(mesh.position);
      scene.add(edges);
    }
  }

  const grid = new THREE.GridHelper(20, 20, 0x3b4048, 0x30343b);
  grid.position.y = 0.002;
  scene.add(grid);
  return scene;
}
