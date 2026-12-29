import * as THREE from 'three';
import { nearestLamps } from '../quality.js';

export function createLighting(scene, renderer) {
  const hemi = new THREE.HemisphereLight(0x8aa2d6, 0x3a2f22, 3.2);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xa9c1ff, 2.6);
  moon.position.set(-22, 34, 18);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  Object.assign(moon.shadow.camera, { left: -44, right: 44, top: 44, bottom: -44, near: 1, far: 100 });
  moon.shadow.bias = -0.0008;
  moon.shadow.normalBias = 0.04;
  scene.add(moon);

  // Тени статичные: считаем один раз и не тратим FPS.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  // Пять мест для ламп в доме. Источников света в сцене столько, сколько позволяет качество:
  // они стоят у ближайших к камере ламп. Число меняется только вместе с настройкой.
  const LAMPS = [
    { x: -4.7, y: 2.7, z: -12, color: 0xffc27a, power: 9 },
    { x: 4.7, y: 2.7, z: -11, color: 0xffd9a8, power: 8 },
    { x: -1.2, y: 2.5, z: -16, color: 0xffb060, power: 7 },
    { x: 0, y: 5.7, z: -12, color: 0xffc98a, power: 10 },
    { x: 0, y: -0.6, z: -13, color: 0xdfe8ff, power: 10 },
  ];
  const pool = [];
  function setLamps(count) {
    while (pool.length < count) {
      const light = new THREE.PointLight(0xffffff, 0, 9, 1.8);
      scene.add(light);
      pool.push(light);
    }
    while (pool.length > count) scene.remove(pool.pop());
  }
  setLamps(LAMPS.length);

  return {
    hemi,
    sun: moon,
    setLamps,
    showLamps(on) {
      for (const light of pool) light.visible = on;
    },
    /** size — сторона карты теней, 0 — без теней. */
    setShadows(size) {
      moon.castShadow = size > 0;
      if (size && moon.shadow.mapSize.x !== size) {
        moon.shadow.mapSize.set(size, size);
        moon.shadow.map?.dispose();
        moon.shadow.map = null;
      }
    },
    /** Без энергии все электрические лампы гаснут. */
    setPower(on, eye) {
      nearestLamps(LAMPS, eye, pool.length).forEach((lamp, i) => {
        pool[i].position.set(lamp.x, lamp.y, lamp.z);
        pool[i].color.setHex(lamp.color);
        pool[i].intensity = on ? lamp.power : 0;
      });
    },
  };
}
