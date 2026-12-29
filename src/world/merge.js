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

// Один общий материал с цветом в вершинах на весь набор материалов.
const tinted = new WeakMap();
const GRAIN = 0.8; // текстуры чуть затемняют цвет: без них делаем то же самое

/**
 * Склеивает геометрии [{ name, geometry }] в меши по материалам.
 * lite — все непрозрачные в один меш с цветом в вершинах: на слабых телефонах вызовов в разы меньше.
 */
export function mergeNamed(list, materials, lite = false) {
  const groups = new Map();
  for (const { name, geometry } of list) {
    let key = name;
    if (lite && name !== 'glass' && name !== 'lamp') {
      const { color } = materials[name];
      const count = geometry.attributes.position.count;
      const data = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) data.set([color.r * GRAIN, color.g * GRAIN, color.b * GRAIN], i * 3);
      geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
      key = '';
    }
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(geometry);
  }
  return [...groups].map(([name, geometries]) => {
    if (!name && !tinted.has(materials)) tinted.set(materials, new THREE.MeshLambertMaterial({ vertexColors: true }));
    const mesh = new THREE.Mesh(mergeGeometries(geometries), name ? materials[name] : tinted.get(materials));
    mesh.castShadow = name !== 'glass' && name !== 'lamp';
    mesh.receiveShadow = true;
    geometries.forEach((g) => g.dispose());
    return mesh;
  });
}

export function mergedBoxes(parts, materials, lite = false) {
  return mergeNamed(parts.map((part) => ({ name: part.material, geometry: boxGeometry(part) })), materials, lite);
}
