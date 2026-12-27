import * as THREE from 'three';
import { createRandom } from './plan/random.js';
import { groundHeight, siteDistance } from './plan/terrain.js';

export const NIGHT = 0x0b111c;

function puff() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,0.8)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export function createFog(scene) {
  scene.background = new THREE.Color(NIGHT);
  scene.fog = new THREE.FogExp2(NIGHT, 0.042);

  const rnd = createRandom(41);
  const map = puff();
  const clouds = [];
  while (clouds.length < 26) {
    const x = rnd(-26, 26);
    const z = rnd(-26, 26);
    if (siteDistance(x, z) < 5) continue;
    const material = new THREE.SpriteMaterial({ map, color: 0x6c7f9c, transparent: true, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(rnd(6, 10), rnd(1.4, 2.4), 1);
    scene.add(sprite);
    clouds.push({ sprite, x, z, phase: rnd(0, 6.3), opacity: rnd(0.07, 0.14) });
  }

  let shown = clouds.length;

  const update = (t, camera) => {
    for (const [i, c] of clouds.entries()) {
      const x = c.x + Math.sin(t * 0.07 + c.phase) * 3;
      const z = c.z + Math.cos(t * 0.05 + c.phase) * 2;
      c.sprite.position.set(x, groundHeight(x, z) + 0.6, z);
      // Вблизи растворяем, чтобы туман не закрывал экран.
      const near = Math.hypot(x - camera.position.x, z - camera.position.z);
      c.sprite.material.opacity = c.opacity * THREE.MathUtils.smoothstep(near, 2, 9);
      c.sprite.visible = i < shown && siteDistance(x, z) > 2;
    }
  };
  /** Сколько клочьев тумана рисовать: прозрачные спрайты дороги для слабых телефонов. */
  update.setCount = (count) => { shown = count; };
  return update;
}
