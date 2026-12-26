// Утренние следы на земле.
import * as THREE from 'three';

const MAX = 64;

export function createPrintsView(scene, groundAt) {
  const shape = new THREE.CircleGeometry(0.11, 10);
  shape.rotateX(-Math.PI / 2);
  shape.scale(1, 1, 1.9); // вытянутый след
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshBasicMaterial({
    color: 0x0a0705, transparent: true, opacity: 0.75, depthWrite: false,
  }), MAX);
  mesh.frustumCulled = false;
  mesh.count = 0;
  scene.add(mesh);
  const dummy = new THREE.Object3D();
  let shown = null;

  /** На крыльце следы лежат на досках, в остальных местах — на земле. */
  const height = (x, z) => (Math.abs(x) < 4 && z > -8 && z < -5.6 ? 0.1 : Math.max(0, groundAt(x, z))) + 0.025;

  return function sync(prints) {
    if (prints === shown) return;
    shown = prints;
    mesh.count = Math.min(MAX, prints.length);
    for (let i = 0; i < mesh.count; i++) {
      const p = prints[i];
      dummy.position.set(p.x, height(p.x, p.z), p.z);
      dummy.rotation.y = p.yaw;
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
