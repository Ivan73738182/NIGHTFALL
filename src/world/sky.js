// Солнце, луна, звёзды и облака. Купол движется вместе с камерой.
import * as THREE from 'three';
import { createRandom } from './plan/random.js';

const R = 58;

function disc(inner, outer, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const c = size / 2;
  const gradient = g.createRadialGradient(c, c, 0, c, c, c);
  for (const [stop, color] of inner) gradient.addColorStop(stop, color);
  gradient.addColorStop(1, outer);
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Направление на солнце (day) или луну по часу. */
export function orbit(hour, out = new THREE.Vector3()) {
  const day = hour >= 6 && hour < 20;
  const t = day ? (hour - 6) / 14 : ((hour - 20 + 24) % 24) / 10;
  const a = t * Math.PI;
  return out.set(Math.cos(a), Math.sin(a) * 0.85, 0.45).normalize();
}

export function createSky() {
  const group = new THREE.Group();
  const sprite = (map, size, color = 0xffffff) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color, transparent: true, depthWrite: false, fog: false }));
    s.scale.setScalar(size);
    s.renderOrder = -1;
    group.add(s);
    return s;
  };
  const sun = sprite(disc([[0, '#fffbe8'], [0.28, '#ffe7a8'], [0.34, 'rgba(255,200,110,0.35)']], 'rgba(255,190,90,0)'), 15);
  const moon = sprite(disc([[0, '#eef3ff'], [0.34, '#c9d6f0'], [0.38, 'rgba(150,175,230,0.25)']], 'rgba(150,175,230,0)'), 9);

  const rnd = createRandom(314);
  const stars = new Float32Array(600 * 3);
  for (let i = 0; i < 600; i++) {
    const a = rnd(0, Math.PI * 2);
    const y = rnd(0.05, 1);
    const r = Math.sqrt(1 - y * y);
    stars.set([Math.cos(a) * r * R, y * R, Math.sin(a) * r * R], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  const starMaterial = new THREE.PointsMaterial({
    color: 0xdfe8ff, size: 1.6, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false,
  });
  const field = new THREE.Points(geometry, starMaterial);
  field.renderOrder = -2;
  group.add(field);

  const puff = disc([[0, 'rgba(255,255,255,0.75)'], [0.5, 'rgba(255,255,255,0.35)']], 'rgba(255,255,255,0)');
  const clouds = Array.from({ length: 18 }, () => {
    const s = sprite(puff, 1);
    s.scale.set(rnd(18, 30), rnd(5, 9), 1);
    return { s, angle: rnd(0, Math.PI * 2), height: rnd(13, 30), speed: rnd(0.004, 0.012) };
  });
  const cover = { clear: 0.18, cloudy: 0.6, rain: 0.75, storm: 0.9 };
  let amount = cover.clear;
  const direction = new THREE.Vector3();
  const tint = new THREE.Color();

  return {
    object: group,
    /** cloudCount — сколько облаков; купол сжимается, чтобы помещаться в дальность камеры. */
    setDetail(cloudCount, far) {
      clouds.forEach((c, i) => { c.s.visible = i < cloudCount; });
      group.scale.setScalar(Math.min(1, (far - 2) / 66));
    },
    update(dt, hour, weather, camera, skyColor) {
      group.position.copy(camera.position);
      amount += (cover[weather] - amount) * Math.min(1, dt * 0.3);
      const day = hour >= 6 && hour < 20;
      orbit(hour, direction).multiplyScalar(R * 0.95);
      (day ? sun : moon).position.copy(direction);
      sun.visible = day;
      moon.visible = !day;
      sun.material.opacity = moon.material.opacity = 1 - amount * 0.85;
      const daylight = THREE.MathUtils.smoothstep(hour, 5, 7) - THREE.MathUtils.smoothstep(hour, 19, 21);
      starMaterial.opacity = (1 - daylight) * (1 - amount);
      field.rotation.y = hour * 0.03;
      tint.copy(skyColor).offsetHSL(0, 0, 0.04 + daylight * 0.16);
      for (const c of clouds) {
        c.angle += c.speed * dt;
        c.s.position.set(Math.cos(c.angle) * 45, c.height, Math.sin(c.angle) * 45);
        c.s.material.color.copy(tint);
        c.s.material.opacity = amount;
      }
    },
  };
}
