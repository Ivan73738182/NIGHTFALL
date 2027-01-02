// Небо, солнце/луна и туман по времени суток и погоде.
import * as THREE from 'three';
import { season, snowy } from './season.js';
import { orbit } from './sky.js';

const NIGHT = new THREE.Color(0x0b111c);
const DAY = new THREE.Color(0x8fa6b4);
const DUSK = new THREE.Color(0x6a4a4a);
const GREY = new THREE.Color(0x56616c);
const SKY_NIGHT = new THREE.Color(0x8aa2d6);
const SKY_DAY = new THREE.Color(0xf2efe4);
const DIM = { clear: 1, cloudy: 0.75, rain: 0.6, storm: 0.42 };

export function createDaylight(scene, hemi, sun, renderer) {
  const day = new THREE.Color(season().sky ?? DAY.getHex());
  // Снег сам светлый: ночью приглушаем, чтобы темнота оставалась темнотой.
  const snowNight = snowy() ? 0.28 : 0;
  const direction = new THREE.Vector3();
  let shadowIn = 0;
  const center = new THREE.Vector3();
  // Тени считаются вокруг камеры, а не только у дома.
  sun.parent?.add(sun.target);
  const sky = new THREE.Color();
  let flash = 0;
  let dim = 1;
  let fogMin = 0;
  let gloom = 0; // 0 — свет в доме есть, 1 — нет: ночь чернее

  return {
    /** Плотнее туман — можно ближе обрезать горизонт, и край не виден. */
    setFogMin(value) {
      fogMin = value;
    },
    flash() {
      flash = 1;
    },
    /** Время резко сменилось (меню, загрузка) — тени пересчитать сразу. */
    refresh() {
      shadowIn = 0;
    },
    update(dt, hour, weather, focus, dark = false) {
      const up = THREE.MathUtils.smoothstep(hour, 5, 7.5) - THREE.MathUtils.smoothstep(hour, 18.5, 20.5);
      dim += (DIM[weather] - dim) * Math.min(1, dt * 0.6);
      sky.copy(NIGHT).lerp(day, up).lerp(DUSK, up * (1 - up) * 2);
      if (weather !== 'clear') sky.lerp(GREY, up * (1 - dim));
      sky.multiplyScalar(weather === 'storm' ? 0.7 : 1);
      flash = Math.max(0, flash - dt * 4);
      const bolt = flash * (0.5 + 0.5 * Math.sin(flash * 25));
      gloom += ((dark ? 1 : 0) - gloom) * Math.min(1, dt * 2.5);
      const night = gloom * (1 - up); // днём солнце светит и без электричества
      sky.multiplyScalar(1 - 0.6 * night);
      scene.background.copy(sky).lerp(SKY_DAY, bolt * 0.7);
      scene.fog.color.copy(scene.background);
      scene.fog.density = Math.max(fogMin, THREE.MathUtils.lerp(0.042, 0.018, up) + (1 - dim) * 0.015 + night * 0.012);
      hemi.color.copy(SKY_NIGHT).lerp(SKY_DAY, up);
      hemi.intensity = THREE.MathUtils.lerp(3.2, 2.6, up) * THREE.MathUtils.lerp(1, dim, up * 0.6) * (1 - 0.55 * night - 0.12 * gloom) * (1 - snowNight * (1 - up)) + bolt * 6;
      sun.color.setHex(0xa9c1ff).lerp(SKY_DAY, up);
      sun.intensity = THREE.MathUtils.lerp(2.6, 2.4, up) * dim * (1 - 0.65 * night);
      // Тени пересчитываем редко: солнце движется медленно.
      const moved = Math.hypot(focus.x - center.x, focus.z - center.z) > 12;
      if ((shadowIn -= dt) <= 0 || moved) {
        shadowIn = 6;
        orbit(hour, direction);
        direction.y = Math.max(direction.y, 0.35);
        center.set(focus.x, 0, focus.z);
        sun.target.position.copy(center);
        sun.position.copy(direction).multiplyScalar(45).add(center);
        renderer.shadowMap.needsUpdate = true;
      }
    },
  };
}
