// Свет уличных фонарей. Настоящих источников почти нет: плафон, ореол и пятно
// на земле стоят копейки, а пара точечных ламп у ближайших столбов — по качеству.
import * as THREE from 'three';
import { lampLit, STREET_LAMPS } from './plan/lamps.js';
import { surfaceHeight } from './plan/terrain.js';

const POOL = 4.6;  // радиус пятна света, м
const COLOR = 0xffd08a;

/** Круглое мягкое пятно для ореола. */
export function glowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const fade = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/** Пятно повторяет рельеф: кольца вершин от яркой середины к чёрному краю. */
function poolGeometry(lamp) {
  const around = 18;
  const rings = [[0, 1], [0.3, 0.8], [0.65, 0.32], [1, 0]];
  const positions = [];
  const colors = [];
  const index = [];
  rings.forEach(([radius, light]) => {
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2;
      const x = lamp.x + Math.cos(a) * radius * POOL;
      const z = lamp.z + Math.sin(a) * radius * POOL;
      positions.push(x, Math.max(surfaceHeight(x, z), lamp.ground - 0.4) + 0.09, z);
      colors.push(light, light, light);
    }
  });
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

export function createLampView() {
  const group = new THREE.Group();
  const glow = { blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false };
  const poolMaterial = new THREE.MeshBasicMaterial({ ...glow, color: COLOR, vertexColors: true, opacity: 0.3, side: THREE.DoubleSide });
  const haloMaterial = new THREE.SpriteMaterial({ ...glow, map: glowTexture(), color: COLOR, opacity: 0.7 });
  const bulbMaterial = new THREE.MeshBasicMaterial({ color: 0xfff1cf, fog: false });
  const bulbGeometry = new THREE.BoxGeometry(0.24, 0.07, 0.28);

  const views = STREET_LAMPS.map((lamp) => {
    const own = new THREE.Group();
    const halo = new THREE.Sprite(haloMaterial);
    halo.position.set(lamp.x, lamp.y - 0.05, lamp.z);
    halo.scale.setScalar(1.9);
    const bulb = new THREE.Mesh(bulbGeometry, bulbMaterial);
    bulb.position.set(lamp.x, lamp.y - 0.03, lamp.z);
    own.add(new THREE.Mesh(poolGeometry(lamp), poolMaterial), halo, bulb);
    own.visible = false;
    group.add(own);
    return own;
  });

  const lights = [];
  const lit = [];

  return {
    object: group,
    /** Сколько настоящих источников: от качества. Меняет шейдеры, поэтому только в настройках. */
    setLights(count) {
      while (lights.length < count) {
        const light = new THREE.PointLight(COLOR, 0, 13, 1.5);
        group.add(light);
        lights.push(light);
      }
      while (lights.length > count) group.remove(lights.pop());
    },
    update(t, eye, far, home) {
      lit.length = 0;
      STREET_LAMPS.forEach((lamp, i) => {
        const distance = Math.hypot(eye.x - lamp.x, eye.z - lamp.z);
        const on = distance < far + POOL && lampLit(lamp, home, t);
        views[i].visible = on;
        if (on && lights.length) lit.push({ lamp, distance });
      });
      lit.sort((a, b) => a.distance - b.distance);
      lights.forEach((light, i) => {
        const near = lit[i];
        light.intensity = near ? 22 : 0;
        if (near) light.position.set(near.lamp.x, near.lamp.y - 0.25, near.lamp.z);
      });
    },
  };
}
