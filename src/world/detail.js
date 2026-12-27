// Облегчение моделей на низком качестве: меньше памяти и проще шейдер.
import * as THREE from 'three';

const SIZE = 512;
let lite = false;
const made = new WeakMap(); // одна модель может делить материал между частями

/** Вызывается один раз при запуске, до загрузки моделей. */
export function setModelDetail(on) {
  lite = on;
}

function shrink(texture) {
  const image = texture?.image;
  if (!image || image.width <= SIZE) return texture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  canvas.getContext('2d').drawImage(image, 0, 0, SIZE, SIZE);
  texture.image = canvas;
  texture.needsUpdate = true;
  image.close?.();
  return texture;
}

/** Материал модели: как есть или лёгкий — только цветная текстура 512×512 и простой свет. */
export function detailed(material) {
  if (!lite) return material;
  if (made.has(material)) return made.get(material);
  for (const map of new Set([material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap])) {
    if (map && map !== material.map && map !== material.emissiveMap) map.image?.close?.();
  }
  const simple = new THREE.MeshLambertMaterial({
    map: shrink(material.map),
    color: material.color,
    emissive: material.emissive,
    emissiveMap: material.emissiveMap === material.map ? material.map : shrink(material.emissiveMap),
    emissiveIntensity: material.emissiveIntensity,
  });
  material.dispose();
  made.set(material, simple);
  made.set(simple, simple);
  return simple;
}
