// Дождь: короткие штрихи вокруг камеры. Под крышей капель нет.
import * as THREE from 'three';
import { inSafeZone } from '../monster/nav.js';
import { inBunker } from './plan/bunkers.js';
import { shelterAt } from './plan/sites.js';
import { createRandom } from './plan/random.js';

const DROPS = 500;
const AREA = 18;
const HEIGHT = 12;

export function createRain() {
  const rnd = createRandom(99);
  const drops = Array.from({ length: DROPS }, () => ({ x: rnd(0, AREA), y: rnd(0, HEIGHT), z: rnd(0, AREA) }));
  const positions = new Float32Array(DROPS * 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  const lines = new THREE.LineSegments(geometry,
    new THREE.LineBasicMaterial({ color: 0x9fb4cc, transparent: true, opacity: 0.45, depthWrite: false }));
  lines.frustumCulled = false;
  lines.visible = false;
  const wrap = (v, center) => center + ((((v - center) % AREA) + AREA * 1.5) % AREA) - AREA / 2;

  let count = DROPS;

  return {
    object: lines,
    setCount(next) {
      count = Math.min(DROPS, next);
      geometry.setDrawRange(0, count * 2);
    },
    update(dt, weather, camera) {
      lines.visible = (weather === 'rain' || weather === 'storm') && camera.position.y > -0.5;
      if (!lines.visible) return;
      const speed = weather === 'storm' ? 16 : 11;
      for (let i = 0; i < count; i++) {
        const d = drops[i];
        d.y -= speed * dt;
        if (d.y < 0) d.y += HEIGHT;
        const x = wrap(d.x, camera.position.x);
        const z = wrap(d.z, camera.position.z);
        const covered = (inBunker(x) || inSafeZone(x, z) || shelterAt(x, z)) && d.y < 8;
        const y = covered ? -10 : d.y;
        positions.set([x, y, z, x + 0.03, y + 0.35, z], i * 6);
      }
      geometry.attributes.position.needsUpdate = true;
    },
  };
}
