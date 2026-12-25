// Маленькие процедурные текстуры: никаких тяжёлых файлов в APK.
import * as THREE from 'three';
import { createRandom } from './plan/random.js';

export function noiseTexture({ size = 128, base = 190, spread = 55, planks = 0, stains = 0, seed = 1 }) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const rnd = createRandom(seed);
  g.fillStyle = `rgb(${base},${base},${base})`;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < size * size * 0.3; i++) {
    const v = Math.round(base + rnd(-spread, spread));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(rnd(0, size), rnd(0, size), rnd(1, 3), rnd(1, 3));
  }
  for (let i = 0; i < stains; i++) {
    const x = rnd(0, size);
    const y = rnd(0, size);
    const r = rnd(6, 28);
    const gradient = g.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, 'rgba(30,22,14,0.45)');
    gradient.addColorStop(1, 'rgba(30,22,14,0)');
    g.fillStyle = gradient;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.fillStyle = 'rgba(10,8,6,0.6)';
  for (let i = 0; i < planks; i++) g.fillRect(0, (i * size) / planks, size, 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
