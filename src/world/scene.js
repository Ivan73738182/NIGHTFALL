import * as THREE from 'three';
import { createBuilding } from './building.js';
import { createDaylight } from './daylight.js';
import { createDoorViews } from './doors.js';
import { createFire } from './fire.js';
import { createFog } from './fog.js';
import { createForest } from './forest.js';
import { createGround } from './ground.js';
import { createLighting } from './lighting.js';
import { createMaterials } from './materials.js';
import { createProps } from './props.js';
import { createSky } from './sky.js';
import { createRain } from './weather.js';

export function createScene(world, renderer) {
  const scene = new THREE.Scene();
  const materials = createMaterials();
  const forest = createForest();
  const doorViews = createDoorViews(world.doors, materials);
  scene.add(doorViews.object);
  scene.add(createGround(), forest.object, createBuilding(materials), createProps(materials));
  const lighting = createLighting(scene, renderer);
  const updateFog = createFog(scene);
  const daylight = createDaylight(scene, lighting.hemi, lighting.sun, renderer);
  const sky = createSky();
  scene.add(sky.object);
  const fire = createFire();
  const rain = createRain();
  scene.add(fire.object, rain.object);

  return {
    scene,
    flash: daylight.flash,
    update(t, dt, camera, home) {
      const on = home.powered();
      forest.update(t);
      doorViews.update();
      updateFog(t, camera);
      daylight.update(dt, home.data.time, home.data.weather);
      sky.update(dt, home.data.time, home.data.weather, camera, scene.background);
      lighting.setPower(on);
      materials.lamp.color.setHex(on ? 0xffd9a0 : 0x3a3630);
      materials.green.color.setHex(on ? 0x3ddc7a : 0x4a1414);
      fire.update(t, home.data.fuel);
      rain.update(dt, home.data.weather, camera);
    },
  };
}
