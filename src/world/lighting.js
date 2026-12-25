import * as THREE from 'three';

export function createLighting(scene, renderer) {
  scene.add(new THREE.HemisphereLight(0x8aa2d6, 0x3a2f22, 3.2));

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

  const bulb = new THREE.SphereGeometry(0.07, 8, 6);
  const lamp = (x, y, z, color, power) => {
    const light = new THREE.PointLight(color, power, 9, 1.8);
    light.position.set(x, y, z);
    const glow = new THREE.Mesh(bulb, new THREE.MeshBasicMaterial({ color, fog: false }));
    glow.position.copy(light.position);
    scene.add(light, glow);
    return light;
  };
  const hall = lamp(0, 2.6, -11.5, 0xffb060, 9);
  lamp(-3.5, 2.5, -15, 0xff8a45, 7);
  lamp(2.8, 5.2, -11, 0xffc98a, 7);

  return (t) => {
    // Неровное мерцание лампы в коридоре.
    const flicker = Math.sin(t * 13) * Math.sin(t * 7.3) * Math.sin(t * 2.1);
    hall.intensity = flicker > 0.45 ? 3 : 9 + flicker;
  };
}
