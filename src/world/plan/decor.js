// Точки интереса и придорожные детали. Без Three.js: что стоит, где и во что можно упереться.
// Предмет описан в своих координатах и повёрнут на yaw вокруг вертикали.
import { LAKES, noise, WATER_LEVEL, waterAt } from './geography.js';
import { part } from './parts.js';
import { createRandom } from './random.js';
import { ROAD_PATHS, roadAt } from './roads.js';
import { SITES, siteAt, SPOTS } from './sites.js';
import { BRIDGES, groundHeight, HALF_SIZE } from './terrain.js';

const CORE = 37; // участок у дома не трогаем
const TAU = Math.PI * 2;

export const DECOR = [];
/** Провода: отрезки [x1, y1, z1, x2, y2, z2]. */
export const WIRES = [];

/** Местная точка предмета → мир. */
export function toWorld(o, x, z) {
  const c = Math.cos(o.yaw);
  const s = Math.sin(o.yaw);
  return [o.x + x * c + z * s, o.z - x * s + z * c];
}

/** Коробка столкновения: местный брусок после поворота, обведённый по осям мира. */
function collider(o, [x, y, z, w, h, d]) {
  const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]].map(([a, b]) => toWorld(o, x + a, z + b));
  const xs = corners.map((p) => p[0]);
  const zs = corners.map((p) => p[1]);
  return { min: { x: Math.min(...xs), y: o.y + y, z: Math.min(...zs) }, max: { x: Math.max(...xs), y: o.y + y + h, z: Math.max(...zs) } };
}

/** model: { parts, solids, small }. small — мелочь, видна только вблизи. */
function place(kind, x, z, yaw, model, y = groundHeight(x, z)) {
  const o = { kind, x, y, z, yaw, parts: model.parts, small: Boolean(model.small) };
  o.boxes = (model.solids ?? []).map((s) => collider(o, s));
  DECOR.push(o);
  return o;
}

/** Брусок, который и виден, и твёрдый. */
function hard(m, material, x, y, z, w, h, d) {
  m.parts.push(part(material, x, y, z, w, h, d));
  m.solids.push([x, y, z, w, h, d]);
}
const soft = (m, material, x, y, z, w, h, d) => m.parts.push(part(material, x, y, z, w, h, d));
const model = (small = false) => ({ parts: [], solids: [], small });

// ——— Предметы ———

/** Брошенная машина: смотрит вдоль своей оси z. */
function wreck(paint, rnd) {
  const m = model();
  soft(m, paint, 0, 0.34, 0, 1.78, 0.56, 4.1);
  soft(m, paint, 0, 1.48, -0.3, 1.62, 0.08, 1.7);
  for (const x of [-0.77, 0.77]) for (const z of [-1.12, 0.52]) soft(m, paint, x, 0.9, z, 0.08, 0.58, 0.08);
  soft(m, 'black', 0, 0.9, -0.3, 1.5, 0.03, 1.6); // салон
  soft(m, paint, 0, 0.9, -1.11, 1.46, 0.3, 0.06); // задняя стенка и двери
  for (const x of [-0.79, 0.79]) soft(m, paint, x, 0.9, -0.3, 0.04, 0.2, 1.56);
  for (const x of [-0.45, 0.45]) soft(m, 'fabric', x, 0.93, -0.5, 0.55, 0.42, 0.16);
  if (rnd() < 0.5) soft(m, 'glass', 0, 0.92, 0.55, 1.46, 0.52, 0.03);
  for (const [x, z] of [[-0.86, 1.35], [0.86, 1.35], [-0.86, -1.35], [0.86, -1.35]]) {
    if (rnd() < 0.2) soft(m, 'metal', x * 0.95, 0.22, z, 0.12, 0.14, 0.3); // колесо снято
    else soft(m, 'black', x, 0, z, 0.24, 0.66, 0.66);
  }
  for (let i = 0; i < 4; i++) { // ржавчина
    soft(m, 'brick', (i % 2 ? 1 : -1) * (0.896 + i * 0.001), rnd(0.4, 0.6), rnd(-1.6, 1.6), 0.012, rnd(0.12, 0.28), rnd(0.25, 0.8));
  }
  soft(m, 'trim', -0.6, 0.6, 2.056, 0.24, 0.14, 0.02);
  soft(m, 'black', 0.6, 0.6, 2.056, 0.24, 0.14, 0.02);
  if (rnd() < 0.4) soft(m, 'darkwood', 0, 0.9, 1.5, 1.5, 0.05, 0.9);
  for (const z of [-1.3, 0, 1.3]) m.solids.push([0, 0, z, 1.5, 1.4, 1.45]);
  return m;
}

function crate(size = 0.8) {
  const m = model();
  hard(m, 'wood', 0, 0, 0, size, size, size);
  for (const y of [0.06, size - 0.14]) soft(m, 'darkwood', 0, y, 0, size + 0.04, 0.08, size + 0.04);
  return m;
}

function barrel(mat = 'metal') {
  const m = model();
  hard(m, mat, 0, 0, 0, 0.62, 0.95, 0.62);
  for (const y of [0.18, 0.7]) soft(m, 'black', 0, y, 0, 0.66, 0.06, 0.66);
  return m;
}

function container(mat) {
  const m = model();
  hard(m, mat, 0, 0, 0, 2.4, 2.5, 6);
  for (let z = -2.6; z <= 2.6; z += 0.65) for (const x of [-1.22, 1.22]) soft(m, 'black', x, 0.15, z, 0.05, 2.2, 0.08);
  soft(m, 'black', 0, 0.15, 3.02, 0.06, 2.2, 0.04);
  return m;
}

function oldLamp() {
  const m = model();
  hard(m, 'metal', 0, 0, 0, 0.16, 3.8, 0.16);
  soft(m, 'metal', 0, 3.72, 0.35, 0.08, 0.08, 0.7);
  soft(m, 'black', 0, 3.6, 0.72, 0.3, 0.18, 0.34);
  soft(m, 'glass', 0, 3.52, 0.72, 0.22, 0.08, 0.26);
  return m;
}

function sign(plate) {
  const m = model();
  hard(m, 'metal', 0, 0, 0, 0.09, 2.2, 0.09);
  soft(m, plate, 0, 1.65, 0.06, 0.8, 0.6, 0.04);
  soft(m, plate === 'white' ? 'black' : 'white', 0, 1.88, 0.086, 0.52, 0.09, 0.01);
  soft(m, 'brick', 0.24, 1.68, 0.087, 0.16, 0.14, 0.01);
  return m;
}

function pole(rnd) {
  const m = model();
  hard(m, 'darkwood', 0, 0, 0, 0.26, 7, 0.26);
  soft(m, 'darkwood', 0, 6.6, 0, 1.6, 0.12, 0.12);
  for (const x of [-0.7, 0.7]) soft(m, 'white', x, 6.72, 0, 0.08, 0.14, 0.08);
  if (rnd() < 0.2) soft(m, 'metal', 0, 4.6, 0.2, 0.34, 0.5, 0.18);
  return m;
}

/** Звено забора длиной length вдоль местной оси x. */
function fence(length, mat, rnd, solidity = true) {
  const m = model();
  for (const x of [-length / 2 + 0.07, 0]) hard(m, mat, x, 0, 0, 0.12, 1.05, 0.12);
  for (const y of [0.45, 0.85]) {
    if (rnd() < 0.15) continue; // выломанная перекладина
    soft(m, mat, 0, y, 0.07, length - 0.02, 0.1, 0.04);
  }
  if (solidity) for (let x = -length / 2 + 0.2; x < length / 2; x += 0.4) m.solids.push([x, 0, 0, 0.4, 1.05, 0.14]);
  return m;
}

/** Помятый дорожный отбойник. */
function guard(rnd) {
  const m = model();
  for (const x of [-0.9, 0.9]) hard(m, 'metal', x, 0, 0, 0.12, 0.75, 0.12);
  if (rnd() < 0.7) soft(m, 'metal', 0, 0.45, 0.08, 1.96, 0.22, 0.05);
  else soft(m, 'metal', 0.3, 0.04, 0.3, 1.9, 0.06, 0.22); // оторванный лист на земле
  for (let x = -0.7; x <= 0.7; x += 0.35) m.solids.push([x, 0, 0, 0.35, 0.75, 0.14]);
  return m;
}

function stone(size) {
  const m = model(true);
  soft(m, 'concrete', 0, -0.08, 0, size, size * 0.6, size * 0.8);
  soft(m, 'concrete', size * 0.1, -0.08 + size * 0.6, 0, size * 0.55, size * 0.22, size * 0.5);
  if (size > 0.55) m.solids.push([0, 0, 0, size * 0.8, size * 0.6, size * 0.7]);
  return m;
}

/** Мусор и упавшие ветки: под ногами, ни во что не упираются. */
function scatter(rnd, count, radius) {
  const m = model(true);
  for (let i = 0; i < count; i++) {
    const x = rnd(-radius, radius);
    const z = rnd(-radius, radius);
    const y = 0.008 + i * 0.0016;
    if (i % 3 === 0) {
      const long = rnd(0.5, 1.3);
      soft(m, 'darkwood', x, y, z, long, 0.05, 0.06);
      soft(m, 'darkwood', x + long * 0.2, y + 0.002, z + 0.16, 0.05, 0.045, 0.34);
    } else {
      soft(m, ['paper', 'cardboard', 'metal', 'white'][i % 4], x, y, z, rnd(0.1, 0.3), 0.02, rnd(0.08, 0.24));
    }
  }
  return m;
}

/** Следы шин: пара полос. */
function tracks() {
  const m = model(true);
  for (const x of [-0.75, 0.75]) {
    for (let z = -1.6; z <= 1.6; z += 0.8) soft(m, 'black', x, 0.004, z, 0.22, 0.012, 0.62);
  }
  return m;
}

// ——— Точки интереса ———

const PLACES = {
  /** Поляна: кольцо камней, большой пень и поваленное дерево. */
  glade(m) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      soft(m, 'concrete', Math.cos(a) * 3.2, -0.05, Math.sin(a) * 3.2, 0.5 + (i % 3) * 0.1, 0.24, 0.42);
    }
    hard(m, 'darkwood', 0, 0, 0, 1.3, 0.55, 1.3);
    soft(m, 'wood', 0, 0.55, 0, 1.15, 0.03, 1.15);
    hard(m, 'darkwood', -4.6, 0, 1.5, 0.6, 0.55, 4.2);
  },
  /** Заброшенный лагерь: две палатки, кострище, брёвна и ящики. */
  camp(m, rnd) {
    for (const [cx, cz, mat] of [[-2.8, -2.2, 'fabric'], [2.8, -2.4, 'cloth']]) {
      for (let i = 0; i < 6; i++) soft(m, mat, cx, i * 0.22, cz, 2.3 - i * 0.38, 0.22, 2.6 - i * 0.02);
      soft(m, 'black', cx, 0.004, cz + 1.3, 0.7, 0.8, 0.02);
      m.solids.push([cx, 0, cz, 1.9, 1.2, 2.6]);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      soft(m, 'concrete', Math.cos(a) * 0.7, 0, 1.2 + Math.sin(a) * 0.7, 0.3, 0.2, 0.3);
    }
    soft(m, 'black', 0, 0.02, 1.2, 0.9, 0.06, 0.16);
    soft(m, 'black', 0, 0.03, 1.2, 0.16, 0.07, 0.9);
    hard(m, 'darkwood', -2.2, 0, 1.4, 0.45, 0.4, 2);
    hard(m, 'darkwood', 0, 0, 3.4, 2, 0.4, 0.45);
    hard(m, 'wood', 3.6, 0, 1, 0.8, 0.6, 0.8);
    hard(m, 'metal', 4.2, 0, 2.2, 0.55, 0.75, 0.55);
    soft(m, 'red', 1.9, 0, 3, 0.5, 0.25, 0.35); // брошенный рюкзак
    for (let i = 0; i < 10; i++) soft(m, i % 2 ? 'paper' : 'metal', rnd(-4, 4), 0.008 + i * 0.001, rnd(-0.5, 4.5), 0.14, 0.02, 0.1);
  },
  /** Лесная вышка: площадка на 4,2 м, лестница сбоку. */
  tower(m) {
    const UP = 4.2;
    for (const x of [-1.65, 1.65]) for (const z of [-1.65, 1.65]) hard(m, 'darkwood', x, 0, z, 0.24, UP + 2.4, 0.24);
    hard(m, 'wood', 0, UP - 0.16, 0, 3.6, 0.16, 3.6);
    hard(m, 'darkwood', -1.74, UP, 0, 0.1, 1.05, 3.6);
    hard(m, 'darkwood', 0, UP, -1.74, 3.6, 1.05, 0.1);
    hard(m, 'darkwood', 0, UP, 1.74, 3.6, 1.05, 0.1);
    hard(m, 'darkwood', 1.74, UP, 0.75, 0.1, 1.05, 2.1); // у лестницы перила с проходом
    soft(m, 'roof', 0, UP + 2.4, 0, 4.4, 0.16, 4.4);
    const steps = 18;
    for (let i = 0; i < steps; i++) {
      const top = (UP * (i + 1)) / steps;
      hard(m, 'wood', 2.45, top - 0.12, 3.6 - 0.3 * i - 0.15, 1.2, 0.12, 0.3);
      if (i % 4 === 3) soft(m, 'darkwood', 3.0, 0, 3.6 - 0.3 * i - 0.15, 0.1, top + 0.9, 0.1);
    }
    hard(m, 'darkwood', 2.45, UP, -1.86, 1.2, 1.05, 0.1);
    for (const y of [1.4, 2.8]) soft(m, 'darkwood', 0, y, -1.65, 3.3, 0.1, 0.1);
  },
  /** Небольшое кладбище за оградой; вход со стороны дороги. */
  cemetery(m, rnd) {
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 5; col++) {
        const x = -4.4 + col * 2.2 + rnd(-0.15, 0.15);
        const z = -3.4 + row * 2.4;
        if (rnd() < 0.18) continue;
        soft(m, 'darkwood', x, 0, z + 0.55, 0.8, 0.09, 1.3);
        if (rnd() < 0.5) hard(m, 'concrete', x, 0, z - 0.25, 0.6, rnd(0.6, 1), 0.16);
        else {
          hard(m, 'wood', x, 0, z - 0.25, 0.1, 1.1, 0.1);
          soft(m, 'wood', x, 0.72, z - 0.25, 0.6, 0.1, 0.08);
        }
      }
    }
    for (const x of [-6.3, 6.3]) for (let z = -5.3; z <= 5.3; z += 0.53) hard(m, 'metal', x, 0, z, 0.06, 1, 0.06);
    for (let x = -6.3; x <= 6.3; x += 0.525) {
      hard(m, 'metal', x, 0, -5.3, 0.06, 1, 0.06);
      if (Math.abs(x) > 1.2) hard(m, 'metal', x, 0, 5.3, 0.06, 1, 0.06);
    }
    for (const x of [-6.3, 6.3]) soft(m, 'metal', x, 0.82, 0, 0.04, 0.05, 10.6);
    soft(m, 'metal', 0, 0.82, -5.3, 12.6, 0.05, 0.04);
    for (const x of [-1.3, 1.3]) hard(m, 'brick', x, 0, 5.3, 0.4, 1.5, 0.4);
  },
  /** Старая парковка: плита, разметка и будка сторожа. */
  parking(m) {
    soft(m, 'concrete', 0, -0.1, 0, 15.4, 0.115, 11.4);
    for (let x = -6; x <= 6; x += 3) soft(m, 'white', x, 0.016, -3, 0.12, 0.004, 4.4);
    for (const [x, w] of [[-7.6, 0.2], [7.6, 0.2]]) hard(m, 'yellow', x, 0, 3.5, w, 0.18, 3);
    hard(m, 'siding', 5.8, 0, 3.6, 1.8, 2.3, 1.6);
    soft(m, 'roof', 5.8, 2.3, 3.6, 2.2, 0.12, 2);
    soft(m, 'glass', 5.8, 1.1, 2.78, 1.1, 0.7, 0.03);
    hard(m, 'red', 2.6, 0, 4.6, 0.16, 1, 0.16);
    soft(m, 'white', 0.9, 0.86, 4.6, 3.4, 0.12, 0.1); // шлагбаум
  },
  /** Разрушенная кирпичная постройка у дороги. */
  ruin(m, rnd) {
    const run = (x0, z0, x1, z1) => {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0));
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const along = x0 === x1;
        const h = rnd(0.3, 2.6);
        if (rnd() < 0.22) continue; // пролом
        hard(m, 'brick', x0 + (x1 - x0) * t, 0, z0 + (z1 - z0) * t, along ? 0.3 : 1, h, along ? 1 : 0.3);
      }
    };
    run(-3.8, -3.2, 3.8, -3.2);
    run(-3.8, -3, -3.8, 3);
    run(3.8, -3, 3.8, 3);
    run(-3.8, 3.2, -1, 3.2);
    hard(m, 'brick', 2.2, 0, -2.2, 0.9, 3.4, 0.9); // печная труба
    for (let i = 0; i < 16; i++) {
      soft(m, i % 3 ? 'brick' : 'darkwood', rnd(-3, 3), 0.005 + i * 0.002, rnd(-2.4, 2.6), rnd(0.2, 0.7), rnd(0.06, 0.18), rnd(0.15, 0.4));
    }
    soft(m, 'darkwood', 0.2, 0.5, -0.8, 5.5, 0.18, 0.2); // упавшая балка
  },
  /** Остановка: навес, скамья и знак. Открыта к дороге. */
  busStop(m) {
    hard(m, 'concrete', 0, 0, -0.9, 3.6, 2.4, 0.14);
    for (const x of [-1.8, 1.8]) hard(m, 'siding', x, 0, -0.35, 0.1, 2.4, 1.1);
    soft(m, 'roof', 0, 2.4, -0.25, 4, 0.12, 1.8);
    hard(m, 'wood', 0, 0.35, -0.6, 2.6, 0.1, 0.4);
    for (const x of [-1.1, 1.1]) soft(m, 'metal', x, 0, -0.6, 0.08, 0.35, 0.3);
    soft(m, 'paper', 0.8, 1.2, -0.822, 0.6, 0.8, 0.012);
    hard(m, 'metal', 2.3, 0, 0.6, 0.09, 2.5, 0.09);
    soft(m, 'yellow', 2.3, 2.05, 0.66, 0.5, 0.45, 0.04);
  },
};

SPOTS.forEach((spot, index) => {
  const m = model();
  PLACES[spot.type](m, createRandom(500 + index));
  place(spot.type, spot.x, spot.z, (spot.rot * Math.PI) / 2, m);
});

// ——— Расстановка по миру ———

const inMap = (x, z) => Math.max(Math.abs(x), Math.abs(z)) < HALF_SIZE - 5;
const nearBridge = (x, z, gap) => BRIDGES.some((b) => b.samples.some((s) => Math.hypot(s.x - x, s.z - z) < gap));

/** Свободное сухое место вне дорог, участков и дома. */
function open(x, z, { road = 0.6, plot = 1.5, water = 2 } = {}) {
  return inMap(x, z) && Math.max(Math.abs(x), Math.abs(z)) > CORE && roadAt(x, z).edge > road &&
    siteAt(x, z).distance > plot && waterAt(x, z).distance > water;
}

/** Точка на дороге: доля пути t и смещение вбок (плюс — вправо по ходу). */
function beside(id, t, off) {
  const road = ROAD_PATHS.find((r) => r.id === id);
  const i = Math.max(0, Math.min(road.samples.length - 2, Math.round(t * (road.samples.length - 1))));
  const a = road.samples[i];
  const b = road.samples[i + 1];
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const dx = (b.x - a.x) / length;
  const dz = (b.z - a.z) / length;
  const side = off >= 0 ? road.half + off : -road.half + off;
  return { x: a.x - dz * side, z: a.z + dx * side, yaw: Math.atan2(dx, dz) };
}

/** Ставит на обочине; если занято, сдвигается вдоль дороги. */
function roadside(kind, id, t, off, make, turnBy = 0, room = {}) {
  for (let k = 0; k < 30; k++) {
    const p = beside(id, t + (k % 2 ? -1 : 1) * Math.ceil(k / 2) * 0.012, off);
    if (!open(p.x, p.z, room)) continue;
    const clash = DECOR.some((o) => o.boxes.length && Math.hypot(o.x - p.x, o.z - p.z) < 3.2);
    if (!clash) return place(kind, p.x, p.z, p.yaw + turnBy, make);
  }
  return null;
}

const rnd = createRandom(9001);

// Брошенные машины на обочинах.
[['highway', 0.1], ['highway', 0.33], ['highway', 0.78], ['highway', 0.93], ['north', 0.45], ['south', 0.3],
  ['waste', 0.2], ['waste', 0.55], ['farm', 0.25], ['west', 0.4], ['camp', 0.6]].forEach(([id, t], i) => {
  const paint = ['red', 'metal', 'white', 'siding', 'cardboard'][i % 5];
  const car = roadside('wreck', id, t, (i % 2 ? -1 : 1) * 1.4, wreck(paint, rnd), rnd(-0.35, 0.35), { road: 1.2 });
  if (car) {
    place('litter', car.x + rnd(-1, 1), car.z + rnd(-1, 1), rnd(0, TAU), scatter(rnd, 9, 2.4));
    const [x, z] = toWorld(car, 0, -4);
    if (open(x, z, { road: -5 })) place('tracks', x, z, car.yaw, tracks());
  }
});

// Указатели и знаки.
[['highway', 0.22, 'white'], ['highway', 0.6, 'yellow'], ['highway', 0.86, 'white'], ['north', 0.08, 'yellow'],
  ['north', 0.8, 'white'], ['south', 0.1, 'white'], ['waste', 0.08, 'red'], ['farm', 0.08, 'white'],
  ['camp', 0.12, 'yellow'], ['west', 0.06, 'yellow'], ['home', 0.8, 'white']].forEach(([id, t, plate]) => {
  roadside('sign', id, t, 1.1, sign(plate), Math.PI);
});

// Столбы и провода вдоль шоссе и дороги в промзону.
for (const [id, off] of [['highway', 3], ['waste', -3]]) {
  const road = ROAD_PATHS.find((r) => r.id === id);
  let last = null;
  for (let i = 4; i < road.samples.length - 4; i += 13) {
    const p = beside(id, i / (road.samples.length - 1), off);
    if (!open(p.x, p.z, { road: 1.5 })) {
      if (!nearBridge(p.x, p.z, 12)) last = null;
      continue;
    }
    const post = place('pole', p.x, p.z, p.yaw, pole(rnd));
    if (last && Math.hypot(post.x - last.x, post.z - last.z) < 58 && rnd() > 0.12) {
      for (const x of [-0.7, 0.7]) {
        const [ax, az] = toWorld(last, x, 0);
        const [bx, bz] = toWorld(post, x, 0);
        const mid = [(ax + bx) / 2, (last.y + post.y) / 2 + 6.3, (az + bz) / 2];
        WIRES.push([ax, last.y + 6.85, az, ...mid], [...mid, bx, post.y + 6.85, bz]);
      }
    }
    last = post;
  }
}

// Камни у дорог.
for (const road of ROAD_PATHS) {
  if (road.type === 'trail') continue;
  for (let i = 2; i < road.samples.length - 2; i += 5) {
    if (rnd() > 0.42) continue;
    const p = beside(road.id, i / (road.samples.length - 1), (rnd() < 0.5 ? -1 : 1) * rnd(0.8, 2.8));
    const size = rnd(0.25, 0.8);
    if (open(p.x, p.z, { road: 0.7 })) place('stone', p.x, p.z, rnd(0, TAU), stone(size));
    if (rnd() < 0.3 && open(p.x + 1.2, p.z + 0.8)) place('litter', p.x + 1.2, p.z + 0.8, rnd(0, TAU), scatter(rnd, 6, 1.4));
  }
}

// Отбойники у въездов на мосты; у старого деревянного — ещё фонарь и знак.
BRIDGES.forEach((bridge, index) => {
  const { samples, road } = bridge;
  for (const [a, b] of [[samples[0], samples[1]], [samples[samples.length - 1], samples[samples.length - 2]]]) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const dx = (b.x - a.x) / length;
    const dz = (b.z - a.z) / length;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) {
        const x = a.x - dx * (1.4 + k * 2.1) - dz * side * (road.half + 0.55);
        const z = a.z - dz * (1.4 + k * 2.1) + dx * side * (road.half + 0.55);
        if (rnd() < 0.25 || !open(x, z, { road: 0.3, water: 0.5 })) continue;
        place('guard', x, z, Math.atan2(dx, dz) + Math.PI / 2, guard(rnd));
      }
    }
    if (index < 2) {
      const x = a.x - dx * 3 - dz * (road.half + 1.8);
      const z = a.z - dz * 3 + dx * (road.half + 1.8);
      if (open(x, z, { road: 0.8, water: 0.5 })) place('lamp', x, z, Math.atan2(-dz, dx) + Math.PI, oldLamp());
    }
  }
});

/** Предмет рядом со зданием: местные координаты участка (фасад на +z). */
function yard(siteId, x, z, make, kind, yaw = 0) {
  const site = SITES.find((s) => s.id === siteId);
  const base = { x: site.x, z: site.z, yaw: (site.rot * Math.PI) / 2 };
  const [wx, wz] = toWorld(base, x, z);
  if (roadAt(wx, wz).edge < 0.4 || waterAt(wx, wz).distance < 1) return null;
  return place(kind, wx, wz, base.yaw + yaw, make);
}

// Заправка, магазин и посёлок.
yard('gas', -9, 1, barrel('red'), 'barrel');
yard('gas', -9.2, 2, barrel('metal'), 'barrel', 0.4);
yard('gas', 9.4, 4.5, oldLamp(), 'lamp', -Math.PI / 2);
yard('gas', -8, -3, scatter(rnd, 14, 2), 'litter');
yard('shop', -7, 3, oldLamp(), 'lamp');
yard('shop', 7, -1, crate(0.9), 'crate', 0.3);
yard('shop', 7.1, -2.2, crate(0.7), 'crate', -0.2);
yard('shop', -7.4, -2, scatter(rnd, 16, 1.8), 'litter');
yard('garage1', -5.2, 1, barrel('metal'), 'barrel');
yard('garage1', 6.2, -2.8, wreck('siding', rnd), 'wreck', 0.15);
// Промзона.
yard('warehouse', -11, -3, container('red'), 'container');
yard('warehouse', -11, 5, container('siding'), 'container', 0.12);
yard('warehouse', 10, 4, crate(1.1), 'crate');
yard('warehouse', 10.2, 5.4, crate(0.9), 'crate', 0.5);
yard('warehouse', 10, -4, barrel('metal'), 'barrel');
yard('factory', -11, 0, container('metal'), 'container', Math.PI / 2);
yard('factory', 10.5, 3, barrel('red'), 'barrel');
yard('factory', 10.6, 2.1, barrel('red'), 'barrel', 1);
yard('factory', 10.4, -2, scatter(rnd, 18, 2), 'litter');
yard('pump', 0, -5, barrel('metal'), 'barrel');
yard('admin', -10.5, 4, oldLamp(), 'lamp');
yard('admin', 10.5, 4, sign('white'), 'sign');
// Заброшенная ферма: загон, стога и поилка.
for (let i = 0; i < 6; i++) yard('barn', -14.5, -6 + i * 2.5, fence(2.5, 'wood', rnd), 'fence', Math.PI / 2);
for (let i = 0; i < 4; i++) {
  yard('barn', -13.2 + i * 2.5, -7.4, fence(2.5, 'wood', rnd), 'fence');
  if (i !== 1) yard('barn', -13.2 + i * 2.5, 8.6, fence(2.5, 'wood', rnd), 'fence');
}
for (const [x, z] of [[-11.5, -5], [-9.8, -5.6], [-11.2, -3.5]]) {
  const bale = model();
  hard(bale, 'cardboard', 0, 0, 0, 1.3, 0.8, 0.9);
  for (const b of [-0.35, 0.35]) soft(bale, 'darkwood', b, 0, 0, 0.05, 0.82, 0.92);
  yard('barn', x, z, bale, 'hay', rnd(-0.4, 0.4));
}
{
  const trough = model();
  hard(trough, 'darkwood', 0, 0, 0, 2, 0.45, 0.6);
  soft(trough, 'black', 0, 0.45, 0, 1.85, 0.012, 0.45);
  yard('barn', -10, 5, trough, 'trough');
}
yard('bighouse', 9.5, 4, barrel('metal'), 'barrel');
yard('shed1', 4, 1, crate(0.8), 'crate');
// Лес: поленницы у лесника и у одинокой хижины.
for (const [id, x] of [['ranger', -6.2], ['cabin2', 5.2], ['cabin1', -5.2], ['house2', 7.2]]) {
  const pile = model();
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 5 - row; i++) soft(pile, 'wood', 0, row * 0.2, -0.5 + i * 0.25 + row * 0.12, 0.8 + i * 0.01, 0.19, 0.22);
  }
  pile.solids.push([0, 0, 0, 0.85, 0.6, 1.3]);
  yard(id, x, -1, pile, 'woodpile');
}
// Покосившиеся заборы у домов.
for (const id of ['house1', 'house2']) {
  for (let i = 0; i < 5; i++) if (i !== 2) yard(id, -5 + i * 2.5, -7, fence(2.5, 'darkwood', rnd), 'fence');
}

// Парковка: брошенные машины и фонари.
{
  const lot = DECOR.find((o) => o.kind === 'parking');
  for (const [x, z, paint] of [[-4.5, -2.8, 'white'], [-1.5, -3, 'red'], [4.5, -2.6, 'metal']]) {
    const [wx, wz] = toWorld(lot, x, z);
    place('wreck', wx, wz, lot.yaw + rnd(-0.12, 0.12), wreck(paint, rnd), lot.y + 0.015);
  }
  for (const x of [-7.4, 7.4]) {
    const [wx, wz] = toWorld(lot, x, -5.2);
    place('lamp', wx, wz, lot.yaw, oldLamp());
  }
  place('tracks', ...toWorld(lot, 1, 1.5), lot.yaw + 1.2, tracks(), lot.y + 0.015);
}
// Фонари у остановок.
for (const stop of DECOR.filter((o) => o.kind === 'busStop')) {
  const [x, z] = toWorld(stop, -3.4, 0);
  if (open(x, z, { road: 0.4, plot: -1 })) place('lamp', x, z, stop.yaw, oldLamp());
  const [lx, lz] = toWorld(stop, 0.8, 0.5);
  if (roadAt(lx, lz).edge > 0.2) place('litter', lx, lz, stop.yaw, scatter(rnd, 7, 1.1));
}

// Мостки и лодка на пруду у поляны.
{
  const pond = LAKES.find((l) => l.name === 'Пруд у поляны');
  // Ищем берег: идём от середины пруда к поляне, пока не выйдем из воды.
  const dir = [-0.7071, -0.7071];
  let r = 0;
  while (waterAt(pond.x + dir[0] * r, pond.z + dir[1] * r).distance < 0 && r < 20) r += 0.25;
  const edge = [pond.x + dir[0] * (r + 0.6), pond.z + dir[1] * (r + 0.6)];
  const yaw = Math.atan2(-dir[0], -dir[1]);
  const deck = WATER_LEVEL + 0.22;
  const pier = model();
  for (let i = 0; i < 10; i++) {
    if (i === 7) continue; // выломанная доска
    hard(pier, i % 3 ? 'wood' : 'darkwood', 0, -0.1, i * 0.5, 1.5, 0.1, 0.46);
  }
  for (const z of [0.2, 2.4, 4.4]) for (const x of [-0.72, 0.72]) soft(pier, 'darkwood', x, -1.2, z, 0.16, 1.45, 0.16);
  place('pier', edge[0], edge[1], yaw, pier, deck);
  const boat = model();
  soft(boat, 'darkwood', 0, 0, 0, 1, 0.1, 2.4);
  for (const x of [-0.55, 0.55]) soft(boat, 'wood', x, 0, 0, 0.1, 0.4, 2.4);
  for (const z of [-1.25, 1.25]) soft(boat, 'wood', 0, 0, z, 1.2, 0.4, 0.1);
  soft(boat, 'wood', 0, 0.24, 0.2, 1, 0.06, 0.24);
  boat.solids.push([0, 0, 0, 1.2, 0.4, 2.5]);
  const at = toWorld({ x: edge[0], z: edge[1], yaw }, 1.9, 3.4);
  place('boat', at[0], at[1], yaw + 0.25, boat, WATER_LEVEL - 0.14);
}

// Упавшие ветки в лесу рядом с тропами.
for (const road of ROAD_PATHS) {
  if (road.type !== 'trail') continue;
  for (let i = 4; i < road.samples.length - 4; i += 11) {
    const p = beside(road.id, i / (road.samples.length - 1), (rnd() < 0.5 ? -1 : 1) * rnd(1, 3));
    if (open(p.x, p.z) && noise(p.x / 7, p.z / 7) > 0.4) place('branches', p.x, p.z, rnd(0, TAU), scatter(rnd, 3, 1.2));
  }
}

// ——— Коллизии: раскладываем по клеткам и берём только соседние ———

const GRID = 16;
// Уличные фонари: у дома и там, где раньше жили люди. Ставятся последними,
// чтобы не сдвигать номера предметов в списке.
const LAMP_PLACES = ['shop', 'house1', 'house1', 'garage1', 'cabin1', 'gas', 'house2', 'workshop', 'warehouse', 'factory',
  'admin', 'ranger', 'parking', 'parking', 'stop1', 'stop2'];

/** Фонарь на ближайшей свободной обочине, плечом к дороге. */
function streetLamp(target) {
  const spots = [];
  for (const road of ROAD_PATHS) {
    if (road.type === 'trail') continue;
    for (let i = 0; i < road.samples.length - 1; i++) {
      const a = road.samples[i];
      const d = Math.hypot(a.x - target.x, a.z - target.z);
      if (d > 45) continue;
      const b = road.samples[i + 1];
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      for (const side of [-1, 1]) {
        const off = side * ((road.half ?? 3) + 1.1);
        spots.push({ x: a.x - ((b.z - a.z) / length) * off, z: a.z + ((b.x - a.x) / length) * off, road: a, d });
      }
    }
  }
  spots.sort((p, q) => p.d - q.d);
  const spot = spots.find((p) => open(p.x, p.z, { road: 0.5, plot: 0.6, water: 1.5 })
    && !DECOR.some((o) => o.boxes.length && Math.hypot(o.x - p.x, o.z - p.z) < (o.kind === 'lamp' ? 16 : 2.6)));
  if (spot) place('lamp', spot.x, spot.z, Math.atan2(spot.road.x - spot.x, spot.road.z - spot.z), oldLamp());
}
for (const id of LAMP_PLACES) streetLamp(SITES.find((s) => s.id === id) ?? SPOTS.find((s) => s.id === id));
// Два фонаря перед воротами дома: они питаются от домашнего аккумулятора.
for (const [x, z] of [[-4.6, -1.4], [4.6, -1.4]]) place('lamp', x, z, 0, oldLamp()).home = true;

// Камень или отбойник, попавший внутрь машины, убираем. Место в списке остаётся:
// по номерам в нём названы тайники в сохранениях.
const overlap = (a, b) => ['x', 'y', 'z'].every((k) => a.min[k] < b.max[k] - 0.1 && a.max[k] > b.min[k] + 0.1);
for (const o of DECOR) {
  if (o.kind !== 'stone' && o.kind !== 'guard') continue;
  if (DECOR.some((w) => w.kind === 'wreck' && w.boxes.some((a) => o.boxes.some((b) => overlap(a, b))))) {
    o.parts = [];
    o.boxes = [];
  }
}

const cells = new Map();
const keyOf = (i, j) => (i + 512) * 4096 + (j + 512);
for (const o of DECOR) {
  for (const b of o.boxes) {
    for (let i = Math.floor(b.min.x / GRID); i <= Math.floor(b.max.x / GRID); i++) {
      for (let j = Math.floor(b.min.z / GRID); j <= Math.floor(b.max.z / GRID); j++) {
        const key = keyOf(i, j);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(b);
      }
    }
  }
}

export function decorBoxes(minX, minZ, maxX, maxZ) {
  const found = new Set();
  for (let i = Math.floor(minX / GRID); i <= Math.floor(maxX / GRID); i++) {
    for (let j = Math.floor(minZ / GRID); j <= Math.floor(maxZ / GRID); j++) {
      for (const b of cells.get(keyOf(i, j)) ?? []) {
        if (b.max.x >= minX && b.min.x <= maxX && b.max.z >= minZ && b.min.z <= maxZ) found.add(b);
      }
    }
  }
  return [...found];
}
