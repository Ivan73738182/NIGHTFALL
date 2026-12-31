// Огонь: камни, скрещённые поленья, угли, языки пламени, искры и отсвет на полу.
// Камин в доме не зависит от электричества; во дворе — костёр, который гасит дождь.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { flamePixels, glowPixels, SPARKS, sparkAt, TONGUES } from './plan/flames.js';

export const CAMPFIRE = { x: -5.5, y: 0, z: -4.3 };
const CAMPFIRE_FAR = 45;

let shared = null;

/** Геометрии и материалы общие для обоих огней. */
function parts() {
  if (shared) return shared;
  const picture = (pixels, size) => {
    const texture = new THREE.DataTexture(pixels, size, size);
    texture.magFilter = texture.minFilter = THREE.LinearFilter;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  };
  const flame = picture(flamePixels(64), 64);
  const glow = picture(glowPixels(32), 32);
  const additive = (color, map, opacity) => new THREE.MeshBasicMaterial({
    color, map, opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  // Три пересекающиеся плоскости: пламя объёмное с любой стороны.
  const tongue = mergeGeometries([0, 1, 2].map((i) =>
    new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateY((i * Math.PI) / 3)));

  const stones = mergeGeometries(Array.from({ length: 11 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2;
    return new THREE.DodecahedronGeometry(0.085 + (i % 3) * 0.014).scale(1, 0.72, 1).rotateY(i * 1.3)
      .translate(Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.46);
  }));
  const log = (i) => new THREE.CylinderGeometry(0.055, 0.07, 0.62, 8).rotateZ(Math.PI / 2 - 0.34)
    .translate(0.17, 0.15, 0).rotateY((i / 5) * Math.PI * 2 + 0.4);
  const logs = mergeGeometries([0, 1, 2, 3, 4].map(log));
  const embers = mergeGeometries(Array.from({ length: 14 }, (_, i) =>
    new THREE.DodecahedronGeometry(0.028 + (i % 4) * 0.008)
      .translate(Math.sin(i * 2.4) * 0.14 * ((i % 3) + 1) * 0.5, 0.035, Math.cos(i * 2.4) * 0.26 * ((i % 3) + 1) * 0.4)));
  shared = {
    tongue, stones, logs, embers,
    floor: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    flames: TONGUES.map((f) => additive(f.color, flame, 0.82)),
    glow: additive(0xff7a22, glow, 0.5),
    stone: new THREE.MeshLambertMaterial({ color: 0x77716a, emissive: 0x1a0c04, flatShading: true }),
    bark: new THREE.MeshLambertMaterial({ color: 0x3a2414, emissive: 0x2a0d02 }),
    ember: new THREE.MeshBasicMaterial({ color: 0xff6a1a }),
    spark: new THREE.PointsMaterial({
      color: 0xffb04a, map: glow, size: 0.05, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  };
  return shared;
}

/** glowSize — ширина отсвета на полу. */
function createPit(glowSize) {
  const p = parts();
  const group = new THREE.Group();
  const add = (geometry, material) => {
    const mesh = new THREE.Mesh(geometry, material);
    group.add(mesh);
    return mesh;
  };
  add(p.stones, p.stone);
  add(p.logs, p.bark);
  const embers = add(p.embers, p.ember);
  const floor = add(p.floor, p.glow);
  floor.position.y = 0.012;
  floor.scale.set(glowSize, 1, glowSize);
  const flames = TONGUES.map((f, i) => {
    const mesh = add(p.tongue, p.flames[i]);
    mesh.position.set(f.x, 0.08, f.z);
    return mesh;
  });
  const positions = new Float32Array(SPARKS * 3);
  const sparkGeometry = new THREE.BufferGeometry();
  sparkGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const sparks = new THREE.Points(sparkGeometry, p.spark);
  sparks.frustumCulled = false;
  group.add(sparks);
  const point = [0, 0, 0];

  return {
    group,
    /** strength: 0 — прогорел (камни и чёрные поленья остаются), 1 — горит в полную силу. */
    update(t, strength) {
      const lit = strength > 0;
      embers.visible = floor.visible = sparks.visible = lit;
      flames.forEach((mesh, i) => {
        const { width, height, speed } = TONGUES[i];
        mesh.visible = lit;
        const wave = Math.sin(t * speed + i * 2) * 0.6 + Math.sin(t * speed * 0.57 + i) * 0.4;
        mesh.scale.set(width * (1 - wave * 0.1), height * (0.45 + strength * 0.55) * (1 + wave * 0.18), width * (1 - wave * 0.1));
        mesh.rotation.y = i * 0.5 + Math.sin(t * 1.7 + i) * 0.25;
        mesh.rotation.z = Math.sin(t * speed * 0.31 + i * 3) * 0.07;
      });
      if (!lit) return;
      for (let i = 0; i < SPARKS; i++) positions.set(sparkAt(i, t, point), i * 3);
      sparkGeometry.getAttribute('position').needsUpdate = true;
    },
  };
}

export function createFire() {
  const group = new THREE.Group();
  const hearth = createPit(1.5);
  hearth.group.position.set(-7.22, 0.08, -11.5);
  const yard = createPit(3.4);
  yard.group.position.set(CAMPFIRE.x, CAMPFIRE.y, CAMPFIRE.z);
  group.add(hearth.group, yard.group);
  const light = new THREE.PointLight(0xff8030, 0, 11, 1.6);
  light.position.set(-6.5, 0.9, -11.5);
  group.add(light);

  return {
    object: group,
    showLight(on) {
      light.visible = on;
    },
    /** eye — камера: дальний костёр не рисуем; rain — идёт дождь. */
    update(t, fuel, eye, rain = false) {
      const strength = fuel > 0 ? Math.min(1, 0.4 + fuel / 60) : 0;
      hearth.update(t, strength);
      light.intensity = strength * (13 + Math.sin(t * 11) * 1.5 + Math.sin(t * 27));
      yard.group.visible = !eye || Math.hypot(eye.x - CAMPFIRE.x, eye.z - CAMPFIRE.z) < CAMPFIRE_FAR;
      if (yard.group.visible) yard.update(t + 3, rain ? 0 : 0.9);
    },
  };
}
