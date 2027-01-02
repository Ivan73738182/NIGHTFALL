// Дождь (зимой снег): капли или хлопья вокруг камеры. Под крышей их нет.
import * as THREE from 'three';
import { inSafeZone } from '../monster/nav.js';
import { inBunker } from './plan/bunkers.js';
import { shelterAt } from './plan/sites.js';
import { createRandom } from './plan/random.js';
import { snowy } from './season.js';

const DROPS = 500;
const AREA = 18;
const HEIGHT = 12;

export function createRain() {
  const rnd = createRandom(99);
  const drops = Array.from({ length: DROPS }, () => ({ x: rnd(0, AREA), y: rnd(0, HEIGHT), z: rnd(0, AREA) }));
  const snow = snowy();
  const size = snow ? 3 : 6; // хлопье — одна точка, капля — отрезок из двух
  const positions = new Float32Array(DROPS * size);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const lines = snow
    ? new THREE.Points(geometry, new THREE.PointsMaterial({ color: 0xe8f0fa, size: 0.07, transparent: true, opacity: 0.85, depthWrite: false }))
    : new THREE.LineSegments(geometry,
      new THREE.LineBasicMaterial({ color: 0x9fb4cc, transparent: true, opacity: 0.45, depthWrite: false }));
  lines.frustumCulled = false;
  lines.visible = false;
  const wrap = (v, center) => center + ((((v - center) % AREA) + AREA * 1.5) % AREA) - AREA / 2;

  let count = DROPS;
  let time = 0;

  return {
    object: lines,
    setCount(next) {
      count = Math.min(DROPS, next);
      geometry.setDrawRange(0, count * (snow ? 1 : 2));
    },
    update(dt, weather, camera) {
      lines.visible = (weather === 'rain' || weather === 'storm') && camera.position.y > -0.5;
      if (!lines.visible) return;
      const storm = weather === 'storm';
      const speed = snow ? (storm ? 4 : 1.4) : storm ? 16 : 11;
      time += dt;
      for (let i = 0; i < count; i++) {
        const d = drops[i];
        d.y -= speed * dt;
        if (d.y < 0) d.y += HEIGHT;
        if (snow) {
          // Хлопья качаются, а в метель их несёт вбок.
          d.x += (Math.sin(time * 1.3 + i) * 0.35 + (storm ? 5 : 0)) * dt;
          d.z += Math.cos(time + i * 1.7) * 0.35 * dt;
        }
        const x = wrap(d.x, camera.position.x);
        const z = wrap(d.z, camera.position.z);
        const covered = (inBunker(x) || inSafeZone(x, z) || shelterAt(x, z)) && d.y < 8;
        const y = covered ? -10 : d.y;
        positions.set(snow ? [x, y, z] : [x, y, z, x + 0.03, y + 0.35, z], i * size);
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}
