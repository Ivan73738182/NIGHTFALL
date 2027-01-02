// Комнаты бункеров и люки. Свет внутри «нарисован» в цветах вершин: ни одной лишней лампы
// для телефона, по мешу на комнату.
import * as THREE from 'three';
import { BUNKERS, ROOM } from './plan/bunkers.js';

const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
const CELL = 0.7; // метров: на такие клетки делим грани, чтобы свет ложился пятнами

/** parts: [{ x, y, z, w, h, d, color, glow }]. light(точка, нормаль) → яркость. */
function build(parts, light) {
  const positions = [];
  const colors = [];
  const color = new THREE.Color();
  const shaded = new THREE.Color();
  for (const p of parts) {
    const size = [p.w, p.h, p.d];
    const centre = [p.x, p.y, p.z];
    color.setHex(p.color);
    for (const [n, u, v] of FACES) {
      const span = (axis) => Math.abs(axis[0] * size[0] + axis[1] * size[1] + axis[2] * size[2]);
      const [wide, tall] = [span(u), span(v)];
      const [cols, rows] = [Math.max(1, Math.ceil(wide / CELL)), Math.max(1, Math.ceil(tall / CELL))];
      const at = (i, j) => centre.map((c, k) => c + (n[k] * size[k]) / 2 + u[k] * wide * (i / cols - 0.5) + v[k] * tall * (j / rows - 0.5));
      for (let i = 0; i < cols; i++) {
        for (let j = 0; j < rows; j++) {
          const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          for (const k of [0, 1, 2, 0, 2, 3]) {
            positions.push(...q[k]);
            shaded.copy(color).multiplyScalar(p.glow ? 1 : light(q[k], n));
            colors.push(shaded.r, shaded.g, shaded.b);
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

const roomLight = (lamps) => (point, n) => {
  let sum = 0.16 + n[1] * 0.04 + n[2] * 0.02;
  for (const lamp of lamps) {
    const to = lamp.map((v, k) => v - point[k]);
    const dist = Math.hypot(...to) || 1;
    const facing = Math.max(0.15, (to[0] * n[0] + to[1] * n[1] + to[2] * n[2]) / dist);
    sum += (0.95 * facing) / (1 + dist * dist * 0.16);
  }
  return Math.min(1.25, sum);
};

/** Люк: крышка, рама, петли и кольцо. В лесу присыпан листьями и дёрном. */
function hatchParts(b) {
  const wood = b.kind === 'cellar';
  const list = [];
  const put = (color, x, y, z, w, h, d) => list.push({ color, x, y, z, w, h, d });
  put(wood ? 0x4a3626 : 0x3b4148, 0, 0.012, 0, 1.06, 0.024, 1.06);
  if (wood) for (let i = 0; i < 4; i++) put(i % 2 ? 0x6e5034 : 0x7c5b3b, -0.34 + i * 0.227, 0.03, 0, 0.215, 0.02, 0.92);
  else put(0x59626c, 0, 0.032, 0, 0.88, 0.024, 0.88);
  for (const x of [-0.28, 0.28]) put(0x22262c, x, 0.05, -0.46, 0.14, 0.02, 0.1);
  for (const [x, z, w, d] of [[0, 0.22, 0.2, 0.03], [0, 0.34, 0.2, 0.03], [-0.1, 0.28, 0.03, 0.15], [0.1, 0.28, 0.03, 0.15]]) put(0x9aa3ad, x, 0.056, z, w, 0.02, d);
  if (!wood) {
    const leaves = [0x4c5a2a, 0x6b5a2c, 0x3f4d26, 0x7a5230];
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4;
      const r = 0.38 + ((i * 7) % 5) * 0.09;
      put(leaves[i % 4], Math.cos(a) * r, 0.055 + (i % 3) * 0.006, Math.sin(a) * r, 0.13 + (i % 3) * 0.05, 0.012, 0.09 + (i % 2) * 0.05);
    }
  }
  return list;
}

export function createBunkerView() {
  const object = new THREE.Group();
  const baked = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const outside = new THREE.MeshLambertMaterial({ vertexColors: true });
  const rooms = BUNKERS.map((b) => {
    const room = new THREE.Mesh(build(b.parts, roomLight(b.lamps)), baked);
    room.position.set(b.origin.x, b.origin.y, b.origin.z);
    const hatch = new THREE.Mesh(build(hatchParts(b), () => 1), outside);
    hatch.position.set(b.hatch.x, b.hatch.y, b.hatch.z);
    object.add(room, hatch);
    return { room, hatch, at: b };
  });
  return {
    object,
    /** Рисуем только то, что рядом с камерой. */
    update(pos) {
      for (const { room, hatch, at } of rooms) {
        room.visible = Math.abs(pos.x - at.origin.x) < ROOM.w * 2 && Math.abs(pos.z - at.origin.z) < ROOM.d * 1.5;
        hatch.visible = Math.hypot(pos.x - at.hatch.x, pos.z - at.hatch.z) < 45;
      }
    },
  };
}
