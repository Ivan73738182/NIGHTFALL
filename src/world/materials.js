import * as THREE from 'three';
import { noiseTexture } from './textures.js';

export function createMaterials() {
  const plaster = noiseTexture({ base: 205, spread: 35, stains: 14, seed: 3 });
  const wood = noiseTexture({ base: 180, spread: 50, planks: 6, stains: 4, seed: 5 });
  const lambert = (color, map) => new THREE.MeshLambertMaterial({ color, map });
  return {
    plaster: lambert(0x8d8a7c, plaster),
    wood: lambert(0x7a5a3c, wood),
    darkwood: lambert(0x4a3526, wood),
    floorboard: lambert(0x6b5440, wood),
    roof: lambert(0x33343a, wood),
    metal: lambert(0x50555c, plaster),
    cloth: lambert(0x6e6a5c, plaster),
    paper: lambert(0xb8b09a, plaster),
  };
}
