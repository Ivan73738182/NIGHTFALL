import * as THREE from 'three';
import { inSafeZone } from '../monster/nav.js';
import { createBuilding } from './building.js';
import { createBuildingsView } from './buildingview.js';
import { createBunkerView } from './bunkerview.js';
import { inBunker } from './plan/bunkers.js';
import { shelterAt } from './plan/sites.js';
import { createDaylight } from './daylight.js';
import { createDoorViews } from './doors.js';
import { createFire } from './fire.js';
import { createFog } from './fog.js';
import { createDecorView } from './decorview.js';
import { createForest } from './forest.js';
import { createGround } from './ground.js';
import { createIndicators } from './indicators.js';
import { createHouseGlow } from './houseglow.js';
import { createLampView } from './lampview.js';
import { createLighting } from './lighting.js';
import { createMaterials } from './materials.js';
import { createProps } from './props.js';
import { createRoadView } from './roadview.js';
import { createSky } from './sky.js';
import { createRain } from './weather.js';

const HOUSE_LIGHT = 26; // метров от дома, дальше его свет не считаем

/** lite — облегчённая сцена для слабых телефонов; выбирается при запуске. */
export function createScene(world, renderer, lite = false) {
  const scene = new THREE.Scene();
  const materials = createMaterials();
  const forest = createForest();
  const doorViews = createDoorViews(world.doors, materials, lite);
  scene.add(doorViews.object);
  const ground = createGround();
  const roads = createRoadView();
  const buildings = createBuildingsView(materials, lite);
  scene.add(buildings.object);
  const decor = createDecorView(materials, lite);
  scene.add(decor.object);
  const bunkers = createBunkerView();
  scene.add(bunkers.object);
  scene.add(roads.object);
  scene.add(ground.object, forest.object, createBuilding(materials), createProps(materials));
  const lighting = createLighting(scene, renderer);
  const lamps = createLampView();
  const houseGlow = createHouseGlow();
  scene.add(lamps.object, houseGlow.object);
  const updateFog = createFog(scene);
  const daylight = createDaylight(scene, lighting.hemi, lighting.sun, renderer);
  const sky = createSky();
  scene.add(sky.object);
  const fire = createFire();
  const indicators = createIndicators();
  scene.add(indicators.object);
  let indoorLight = 1;
  const rain = createRain();
  scene.add(fire.object, rain.object);

  return {
    scene,
    flash: daylight.flash,
    refresh: daylight.refresh,
    setQuality(q) {
      forest.setDetail(q);
      lighting.setLamps(q.lamps);
      lamps.setLights(q.streetLights);
      lighting.setShadows(q.shadows);
      updateFog.setCount(q.mist);
      sky.setDetail(q.clouds, q.far);
      rain.setCount(q.rain);
      daylight.setFogMin(q.fogMin);
      renderer.shadowMap.enabled = q.shadows > 0;
      renderer.shadowMap.needsUpdate = true;
      scene.traverse((node) => {
        for (const material of [node.material].flat()) if (material) material.needsUpdate = true;
      });
    },
    update(t, dt, camera, home, flicker = 0, boost = 1) {
      // Мигание: свет есть, но на мгновения пропадает.
      const on = home.powered() && !(flicker > 0 && Math.sin(t * 43) + Math.sin(t * 17) < -0.3);
      forest.update(t, camera, home.data.weather);
      doorViews.update(camera.position, home.data.braced);
      buildings.update(camera.position, camera.far);
      decor.update(camera.position, camera.far);
      bunkers.update(camera.position);
      updateFog(t, camera);
      ground.update(camera.position, camera.far);
      roads.update(dt, home.data.weather, camera.position, camera.far);
      daylight.update(dt, home.skyHour(), home.data.weather, camera.position, !home.powered());
      sky.update(dt, home.skyHour(), home.data.weather, camera, scene.background);
      lighting.setPower(on, camera.position, dt);
      houseGlow.update(on, camera.position);
      // Внутри дома небо почти не светит: без ламп по-настоящему темно.
      const { x, y, z } = camera.position;
      const inside = inBunker(x) ? 0.6 : inSafeZone(x, z) ? (on ? 0.75 : 0.24) * (y < 0 ? 0.7 : 1)
        : shelterAt(x, z) ? (on ? 0.5 : 0.28) : 1;
      indoorLight += (inside - indoorLight) * Math.min(1, dt * 4);
      lighting.hemi.intensity *= indoorLight * boost;
      indicators.update(t, home);
      lamps.update(t, camera.position, camera.far, home);
      materials.lamp.color.setHex(on ? 0xffd9a0 : 0x3a3630);
      materials.green.color.setHex(on ? 0x3ddc7a : 0x4a1414);
      fire.update(t, home.data.fuel, camera.position, home.data.weather === 'rain' || home.data.weather === 'storm');
      // Далеко от дома лампы и камин ничего не освещают, а считаются в каждом пикселе.
      if (lite) {
        const near = Math.hypot(x, z + 12) < HOUSE_LIGHT;
        lighting.showLamps(near);
        fire.showLight(near);
      }
      rain.update(dt, home.data.weather, camera);
    },
  };
}
