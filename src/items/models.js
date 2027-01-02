// 3D-модели предметов. Геометрии и материалы общие на все копии.
import * as THREE from 'three';
import { pistolMesh } from './pistolshape.js';
import { hasToolShape, toolMesh } from './toolshapes.js';

const geometry = {
  box: new THREE.BoxGeometry(1, 1, 1),
  log: new THREE.CylinderGeometry(0.065, 0.072, 0.42, 9),
  grip: new THREE.CylinderGeometry(0.032, 0.032, 0.2, 10),
};

const colors = {
  bark: 0x5a3c24, cut: 0xb98d58, case: 0x9c2b2b, lid: 0xc23b38, white: 0xece9e2,
  steel: 0x4b535e, rubber: 0x23262c, jerry: 0x4f6b32,
  plank: 0x9a7248, iron: 0x7d8894, blue: 0x3f7fa8, rag: 0x8c7a9c, brass: 0xc29a3c,
};

// Пистолет, фонарик и оружие — по одному мешу с цветами в вершинах.
const painted = new Map();
function paintedGeometry(kind) {
  if (!painted.has(kind)) {
    const { positions, colors: shades } = kind === 'pistol' ? pistolMesh() : toolMesh(kind);
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    shape.setAttribute('color', new THREE.BufferAttribute(shades, 3));
    shape.computeVertexNormals();
    painted.set(kind, shape);
  }
  return painted.get(kind);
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
  } else if (kind === 'pistol' || hasToolShape(kind)) {
    group.add(new THREE.Mesh(paintedGeometry(kind), material(0xffffff, true)));
  } else if (kind === 'ammo') {
    add('box', material(colors.jerry), 0, 0.035, 0.02, 0.16, 0.07, 0.09);
    add('box', material(colors.cut), 0, 0.074, 0.02, 0.165, 0.008, 0.095);
    for (const x of [-0.045, 0, 0.045]) add('grip', material(colors.brass), x, 0.022, -0.055, 0.45, 0.22, 0.45);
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
