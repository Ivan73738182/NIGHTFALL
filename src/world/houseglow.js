// Видимый свет домашних ламп: ореол у плафона и мягкое пятно на полу под ним.
// Это дёшево, поэтому светится каждая лампа, даже если настоящий источник ей не достался.
import * as THREE from 'three';
import { glowTexture } from './lampview.js';
import { bulbPoint, HOUSE_LAMPS } from './plan/houselights.js';

/** Пятно обрезано по стенам своей комнаты. */
function poolGeometry(lamp) {
  const [x0, x1, z0, z1] = lamp.pool;
  const radius = lamp.kind === 'wall' ? 0.7 : 1.7;
  const centre = lamp.kind === 'wall' ? lamp.x + lamp.side * 0.3 : lamp.x;
  const around = 20;
  const rings = [[0, 1], [0.4, 0.7], [0.75, 0.25], [1, 0]];
  const positions = [];
  const colors = [];
  const index = [];
  for (const [r, light] of rings) {
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      positions.push(
        Math.max(x0, Math.min(x1, centre + Math.cos(a) * r * radius)),
        lamp.floor + 0.022,
        Math.max(z0, Math.min(z1, lamp.z + Math.sin(a) * r * radius)),
      );
      colors.push(light, light, light);
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < around; i++) {
      const a = r * around + i;
      const b = r * around + ((i + 1) % around);
      index.push(a, b, a + around, b, b + around, a + around);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export function createHouseGlow() {
  const group = new THREE.Group();
  const glow = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false };
  const map = glowTexture();
  const views = HOUSE_LAMPS.map((lamp) => {
    const own = new THREE.Group();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...glow, map, color: lamp.color, opacity: 0.55 }));
    const at = bulbPoint(lamp);
    halo.position.set(at.x, at.y, at.z);
    halo.scale.setScalar(lamp.kind === 'wall' ? 0.55 : 1.05);
    const pool = new THREE.Mesh(poolGeometry(lamp), new THREE.MeshBasicMaterial({
      ...glow, color: lamp.color, vertexColors: true, opacity: 0.13, side: THREE.DoubleSide,
    }));
    own.add(pool, halo);
    group.add(own);
    return own;
  });

  return {
    object: group,
    update(on, eye) {
      HOUSE_LAMPS.forEach((lamp, i) => {
        views[i].visible = on && Math.hypot(eye.x - lamp.x, eye.z - lamp.z) < 22;
      });
    },
  };
}
