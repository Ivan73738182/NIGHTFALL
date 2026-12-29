// Склеивает коробки одного материала в один меш: десятки вызовов отрисовки вместо сотен.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function boxGeometry(b) {
  const w = b.max.x - b.min.x;
  const h = b.max.y - b.min.y;
  const d = b.max.z - b.min.z;
  const geometry = new THREE.BoxGeometry(w, h, d);
  // Масштаб текстуры по реальному размеру грани (повтор раз в 2 метра).
  const uv = geometry.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [u, v] = faces[Math.floor(i / 4)];
    uv.setXY(i, (uv.getX(i) * u) / 2, (uv.getY(i) * v) / 2);
  }
  geometry.translate(b.min.x + w / 2, b.min.y + h / 2, b.min.z + d / 2);
  return geometry;
}

export function mergedBoxes(parts, materials) {
  const groups = new Map();
  for (const part of parts) {
    if (!groups.has(part.material)) groups.set(part.material, []);
    groups.get(part.material).push(boxGeometry(part));
  }
  return [...groups].map(([name, geometries]) => {
    const mesh = new THREE.Mesh(mergeGeometries(geometries), materials[name]);
    mesh.castShadow = name !== 'glass' && name !== 'lamp';
    mesh.receiveShadow = true;
    geometries.forEach((g) => g.dispose());
    return mesh;
  });
}
