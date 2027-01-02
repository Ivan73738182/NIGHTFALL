// 3D-модели предметов. Геометрии и материалы общие на все копии.
import * as THREE from 'three';
import { hasToolShape, toolMesh } from './toolshapes.js';

// Каждый предмет — один меш с цветами в вершинах.
const painted = new Map();
function paintedGeometry(kind) {
  if (!painted.has(kind)) {
    const { positions, colors } = toolMesh(kind);
    const shape = new THREE.BufferGeometry();
    shape.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    shape.computeVertexNormals();
    painted.set(kind, shape);
  }
  return painted.get(kind);
}

/** material(color) задаёт вид: освещаемый в мире или свой для рук. */
export function createItemModel(kind, material) {
  const group = new THREE.Group();
  if (hasToolShape(kind)) group.add(new THREE.Mesh(paintedGeometry(kind), material(0xffffff, true)));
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
