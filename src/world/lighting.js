import * as THREE from 'three';
import { assignLights, lightPoint } from './plan/houselights.js';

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

  // Настоящих источников столько, сколько позволяет качество. Они стоят только в точках
  // ламп из общего списка (plan/houselights.js). Число меняется вместе с настройкой.
  const pool = [];
  const slots = [];
  function setLamps(count) {
    while (pool.length < count) {
      const light = new THREE.PointLight(0xffffff, 0, 9, 1.8);
      scene.add(light);
      pool.push(light);
      slots.push({ lamp: null, level: 0 });
    }
    while (pool.length > count) {
      scene.remove(pool.pop());
      slots.pop();
    }
  }
  setLamps(5);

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
    setPower(on, eye, dt) {
      assignLights(slots, eye, dt).forEach(({ lamp, level }, i) => {
        if (!lamp) {
          pool[i].intensity = 0;
          return;
        }
        const at = lightPoint(lamp);
        pool[i].position.set(at.x, at.y, at.z);
        pool[i].color.setHex(lamp.color);
        pool[i].intensity = on ? lamp.power * level : 0;
      });
    },
  };
}
