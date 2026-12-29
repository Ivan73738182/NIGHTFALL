// Огонь в камине: языки пламени и мерцающий свет. Не зависит от электричества.
import * as THREE from 'three';

export function createFire() {
  const group = new THREE.Group();
  group.position.set(-7.28, 0.1, -11.5);
  const log = new THREE.MeshLambertMaterial({ color: 0x3a2618 });
  for (const [z, turn] of [[-0.12, 0.35], [0.14, -0.3]]) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.8, 7).rotateX(Math.PI / 2), log);
    mesh.position.set(0, 0.08, z);
    mesh.rotation.y = turn;
    group.add(mesh);
  }
  const cone = new THREE.ConeGeometry(0.13, 0.55, 6, 1, true).translate(0, 0.28, 0);
  const flames = [0xff4a10, 0xff7a18, 0xffa726, 0xffd36a, 0xff6a14].map((color, i) => {
    const mesh = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    mesh.position.set((i % 2) * 0.08, 0.1, (i - 2) * 0.15);
    group.add(mesh);
    return mesh;
  });
  const light = new THREE.PointLight(0xff8030, 0, 11, 1.6);
  light.position.set(0.7, 0.8, 0);
  group.add(light);

  return {
    object: group,
    showLight(on) {
      light.visible = on;
    },
    update(t, fuel) {
      const strength = fuel > 0 ? Math.min(1, 0.4 + fuel / 60) : 0;
      flames.forEach((f, i) => {
        f.visible = strength > 0;
        const wave = Math.sin(t * (9 + i * 1.7) + i * 2) * 0.5 + Math.sin(t * 5.3 + i) * 0.5;
        f.scale.set(1 + wave * 0.15, strength * (1 + wave * 0.35) * (i === 2 ? 1.3 : 0.9), 1 + wave * 0.15);
        f.rotation.y = t * (1 + i * 0.3);
      });
      light.intensity = strength * (13 + Math.sin(t * 11) * 1.5 + Math.sin(t * 27));
    },
  };
}
