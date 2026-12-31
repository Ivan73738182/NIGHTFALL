// 3D-модели предметов. Геометрии и материалы общие на все копии.
import * as THREE from 'three';
import { pistolMesh } from './pistolshape.js';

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
  plank: 0x9a7248, iron: 0x7d8894, blue: 0x3f7fa8, rag: 0x8c7a9c, brass: 0xc29a3c,
};

let pistol = null;
function pistolGeometry() {
  if (pistol) return pistol;
  const { positions, colors: shades } = pistolMesh();
  pistol = new THREE.BufferGeometry();
  pistol.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pistol.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  pistol.computeVertexNormals();
  return pistol;
}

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
  } else if (kind === 'branch') {
    const bark = material(colors.bark);
    for (const [z, turn] of [[-0.05, 0.12], [0.03, -0.18], [0.07, 0.3]]) {
      const twig = add('log', bark, 0, 0.03 + z * 0.1, z, 0.28, 1.15, 0.28);
      twig.rotation.set(0, turn, Math.PI / 2);
    }
  } else if (kind === 'planks') {
    for (let i = 0; i < 3; i++) add('box', material(i === 1 ? colors.cut : colors.plank), i * 0.012, 0.018 + i * 0.033, 0, 0.44, 0.03, 0.11);
  } else if (kind === 'metal') {
    add('box', material(colors.iron), 0, 0.015, 0, 0.26, 0.025, 0.18);
    add('box', material(colors.steel), 0.03, 0.045, 0.01, 0.2, 0.025, 0.07).rotation.y = 0.5;
    add('box', material(colors.iron), -0.06, 0.06, -0.02, 0.05, 0.05, 0.14);
  } else if (kind === 'plastic') {
    add('box', material(colors.blue), 0, 0.09, 0, 0.11, 0.18, 0.11);
    add('box', material(colors.white), 0, 0.2, 0, 0.05, 0.04, 0.05);
  } else if (kind === 'cloth') {
    add('box', material(colors.rag), 0, 0.03, 0, 0.26, 0.055, 0.2);
    add('box', material(colors.white), 0.02, 0.075, 0, 0.2, 0.035, 0.16).rotation.y = 0.25;
  } else if (kind === 'parts') {
    add('box', material(colors.rubber), 0, 0.025, 0, 0.24, 0.045, 0.18);
    add('grip', material(colors.brass), -0.05, 0.075, 0, 1.3, 0.3, 1.3);
    add('grip', material(colors.iron), 0.06, 0.07, 0.02, 0.9, 0.28, 0.9);
  } else if (kind === 'battery') {
    for (const x of [-0.035, 0.035]) {
      add('grip', material(colors.brass), x, 0.06, 0, 0.9, 0.55, 0.9);
      add('grip', material(colors.steel), x, 0.125, 0, 0.35, 0.1, 0.35);
    }
  } else if (kind === 'pistol') {
    group.add(new THREE.Mesh(pistolGeometry(), material(0xffffff, true)));
  } else if (kind === 'ammo') {
    add('box', material(colors.jerry), 0, 0.035, 0.02, 0.16, 0.07, 0.09);
    add('box', material(colors.cut), 0, 0.074, 0.02, 0.165, 0.008, 0.095);
    for (const x of [-0.045, 0, 0.045]) add('grip', material(colors.brass), x, 0.022, -0.055, 0.45, 0.22, 0.45);
  } else if (kind === 'club') {
    add('grip', material(colors.plank), 0, 0.045, 0.06, 0.8, 1.1, 0.8).rotation.x = Math.PI / 2;
    add('log', material(colors.bark), 0, 0.045, -0.13, 0.62, 0.55, 0.62).rotation.x = Math.PI / 2;
    add('grip', material(colors.rag), 0, 0.045, 0.1, 0.95, 0.35, 0.95).rotation.x = Math.PI / 2;
  } else if (kind === 'pipe') {
    add('grip', material(colors.iron), 0, 0.035, -0.04, 0.7, 2.4, 0.7).rotation.x = Math.PI / 2;
    add('grip', material(colors.steel), 0, 0.035, -0.27, 0.95, 0.3, 0.95).rotation.x = Math.PI / 2;
    add('grip', material(colors.rubber), 0, 0.035, 0.14, 0.85, 0.5, 0.85).rotation.x = Math.PI / 2;
  } else if (kind === 'axe') {
    add('grip', material(colors.plank), 0, 0.035, -0.03, 0.7, 2.3, 0.7).rotation.x = Math.PI / 2;
    add('box', material(colors.steel), 0, 0.035, -0.22, 0.05, 0.04, 0.06);
    add('box', material(colors.iron), 0.055, 0.035, -0.22, 0.07, 0.025, 0.085);
    add('box', material(colors.white), 0.095, 0.035, -0.22, 0.012, 0.022, 0.1);
    add('box', material(colors.case), 0, 0.035, 0.15, 0.05, 0.05, 0.03);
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
export function worldMaterial(color, painted = false) {
  const key = painted ? 'painted' : color;
  if (!cache.has(key)) {
    // Чуть светится, чтобы вещь можно было найти в темноте.
    cache.set(key, new THREE.MeshLambertMaterial({
      color, vertexColors: painted, emissive: new THREE.Color(color).multiplyScalar(painted ? 0.05 : 0.12),
    }));
  }
  return cache.get(key);
}
