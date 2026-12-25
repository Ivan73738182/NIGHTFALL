import * as THREE from 'three';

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

  const lamps = [];
  const lamp = (x, y, z, color, power) => {
    const light = new THREE.PointLight(color, power, 9, 1.8);
    light.position.set(x, y, z);
    scene.add(light);
    lamps.push({ light, power });
  };
  // Пять ламп на весь дом: постоянное число, чтобы не перекомпилировать шейдеры.
  lamp(-4.7, 2.7, -12, 0xffc27a, 9);
  lamp(4.7, 2.7, -11, 0xffd9a8, 8);
  lamp(-1.2, 2.5, -16, 0xffb060, 7);
  lamp(0, 5.7, -12, 0xffc98a, 10);
  lamp(0, -0.6, -13, 0xdfe8ff, 10);

  return {
    hemi,
    sun: moon,
    /** Без энергии все электрические лампы гаснут. */
    setPower(on) {
      for (const l of lamps) l.light.intensity = on ? l.power : 0;
    },
  };
}
