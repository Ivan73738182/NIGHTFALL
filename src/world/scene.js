import * as THREE from 'three';
import { createBuilding } from './building.js';
import { createDoorViews } from './doors.js';
import { createFog } from './fog.js';
import { createForest } from './forest.js';
import { createGround } from './ground.js';
import { createLighting } from './lighting.js';
import { createMaterials } from './materials.js';
import { createProps } from './props.js';

export function createScene(world, renderer) {
  const scene = new THREE.Scene();
  const materials = createMaterials();
  const forest = createForest();
  const doorViews = createDoorViews(world.doors, materials);
  scene.add(doorViews.object);
  scene.add(createGround(), forest.object, createBuilding(materials), createProps(materials));
  createLighting(scene, renderer);
  const updateFog = createFog(scene);

  return {
    scene,
    update(t, camera) {
      forest.update(t);
      doorViews.update();
      updateFog(t, camera);
    },
  };
}
