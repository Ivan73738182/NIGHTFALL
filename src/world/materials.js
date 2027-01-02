import * as THREE from 'three';
import { season } from './season.js';
import { noiseTexture } from './textures.js';

export function createMaterials() {
  const plaster = noiseTexture({ base: 215, spread: 22, stains: 5, seed: 3 });
  const wood = noiseTexture({ base: 190, spread: 40, planks: 6, stains: 2, seed: 5 });
  const siding = noiseTexture({ base: 200, spread: 28, planks: 10, stains: 3, seed: 8 });
  const brick = noiseTexture({ base: 185, spread: 60, planks: 14, seed: 13 });
  const stone = noiseTexture({ base: 190, spread: 35, stains: 8, seed: 21 });
  const lambert = (color, map, extra = {}) => new THREE.MeshLambertMaterial({ color, map, ...extra });
  return {
    plaster: lambert(0xb5ac98, plaster),
    wood: lambert(0x8a6642, wood),
    darkwood: lambert(0x553c29, wood),
    floorboard: lambert(0x7d6248, wood),
    siding: lambert(0x6d7a70, siding),
    trim: lambert(0xc9c2b0, plaster),
    brick: lambert(0x8a4a38, brick),
    concrete: lambert(0x77797a, stone),
    tile: lambert(0x9aa3a0, plaster),
    roof: lambert(season().roof ?? 0x3c3a42, siding),
    metal: lambert(0x6a7078, plaster),
    black: lambert(0x1c1e22, plaster),
    white: lambert(0xd5d8d6, plaster),
    cloth: lambert(0x7f8a92, plaster),
    fabric: lambert(0x5c4a3c, stone),
    red: lambert(0x6e2a26, stone),
    paper: lambert(0xb8b09a, plaster),
    cardboard: lambert(0x8d7048, stone),
    yellow: lambert(0xd8b020, plaster),
    green: new THREE.MeshBasicMaterial({ color: 0x3ddc7a }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xffd9a0 }),
    panel: new THREE.MeshPhongMaterial({ color: 0x0d1c3d, specular: 0x6f8cc8, shininess: 60 }),
    glass: new THREE.MeshLambertMaterial({
      color: 0x9fc0d8, transparent: true, opacity: 0.16, depthWrite: false,
    }),
  };
}
