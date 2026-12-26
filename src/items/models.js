// 3D-модели предметов. Геометрии и материалы общие на все копии.
import * as THREE from 'three';

const geometry = {
  box: new THREE.BoxGeometry(1, 1, 1),
  log: new THREE.CylinderGeometry(0.065, 0.072, 0.42, 9),
  grip: new THREE.CylinderGeometry(0.032, 0.032, 0.2, 10),
  head: new THREE.CylinderGeometry(0.052, 0.036, 0.07, 12),
  lens: new THREE.CircleGeometry(0.045, 12),
};

const colors = {
  bark: 0x5a3c24, cut: 0xb98d58, case: 0x9c2b2b, lid: 0xc23b38, white: 0xece9e2,
  steel: 0x4b535e, rubber: 0x23262c, lens: 0xfff0c0, jerry: 0x4f6b32,
};

/** material(color) задаёт вид: освещаемый в мире или свой для рук. */
export function createItemModel(kind, material) {
  const group = new THREE.Group();
  const add = (shape, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
    const mesh = new THREE.Mesh(geometry[shape], mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    group.add(mesh);
    return mesh;
  };
  if (kind === 'wood') {
    const bark = material(colors.bark);
    const cut = material(colors.cut);
    add('log', [bark, cut, cut], 0, 0.07, 0).rotation.z = Math.PI / 2;
  } else if (kind === 'medkit') {
    add('box', material(colors.case), 0, 0.075, 0, 0.32, 0.15, 0.22);
    add('box', material(colors.lid), 0, 0.165, 0, 0.33, 0.035, 0.23);
    add('box', material(colors.white), 0, 0.185, 0, 0.14, 0.008, 0.045);
    add('box', material(colors.white), 0, 0.186, 0, 0.045, 0.008, 0.14);
    add('box', material(colors.rubber), 0, 0.2, -0.09, 0.12, 0.035, 0.02);
  } else if (kind === 'fuel') {
    add('box', material(colors.jerry), 0, 0.19, 0, 0.3, 0.36, 0.16);
    add('box', material(colors.rubber), -0.04, 0.4, 0, 0.14, 0.04, 0.05);
    add('box', material(colors.steel), 0.1, 0.4, 0, 0.06, 0.07, 0.06);
  } else {
    // Фонарик лежит и смотрит в -z.
    add('grip', material(colors.rubber), 0, 0.05, 0).rotation.x = Math.PI / 2;
    add('head', material(colors.steel), 0, 0.05, -0.135).rotation.x = -Math.PI / 2;
    add('lens', material(colors.lens), 0, 0.05, -0.172).rotation.y = Math.PI;
    add('box', material(colors.case), 0, 0.085, 0, 0.018, 0.012, 0.045);
  }
  return group;
}

const cache = new Map();
/** Освещаемый материал для предметов, лежащих в мире. */
export function worldMaterial(color) {
  if (!cache.has(color)) {
    // Чуть светится, чтобы вещь можно было найти в темноте.
    cache.set(color, new THREE.MeshLambertMaterial({
      color, emissive: new THREE.Color(color).multiplyScalar(0.12),
    }));
  }
  return cache.get(color);
}
