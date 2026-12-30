// Форма машины: внедорожник из плоских граней. Без Three.js — только списки треугольников,
// поэтому размеры проверяются тестами, а вид — отрисовкой вне игры.
// Оси модели: -z — вперёд, +x — вправо, y — вверх, 0 — земля под машиной.
import { SEATS } from './car.js';

export const COLORS = {
  paint: 0x7a2027, trim: 0x1d2025, chrome: 0xaab2bd, tyre: 0x111214, rim: 0x8b929c,
  dark: 0x26292f, leather: 0x6b4a30, stitch: 0x3d2b1d, skin: 0xc99470, sleeve: 0x34465c,
  olive: 0x4f6b32, wood: 0x8a6540, plate: 0xd8d6cc, amber: 0xc97b22,
  glass: 0x9fc0d8, head: 0x55534a, tail: 0x5a1412, screen: 0x2f7f78,
};
/** Эти материалы светятся сами и не склеиваются с остальными. */
export const GLOWING = ['head', 'tail', 'screen'];
export const WHEELS = [[-0.83, -1.3], [0.83, -1.3], [-0.83, 1.3], [0.83, 1.3]];
export const WHEEL_RADIUS = 0.36;
export const STEERING = { x: -0.42, y: 0.98, z: -0.43, tilt: -0.42 };

/** Набор треугольников по материалам. */
export function createMesh() {
  const parts = {};
  const tri = (mat, a, b, c) => (parts[mat] ??= []).push(...a, ...b, ...c);
  const quad = (mat, a, b, c, d) => {
    tri(mat, a, b, c);
    tri(mat, a, c, d);
  };

  /** Восемь углов: нижние 0–3 по кругу, над ними 4–7. */
  function hexa(mat, p) {
    quad(mat, p[0], p[3], p[2], p[1]);
    quad(mat, p[4], p[5], p[6], p[7]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      quad(mat, p[i], p[j], p[j + 4], p[i + 4]);
    }
  }

  /** Брусок: центр x, низ y, центр z, размеры. */
  function box(mat, x, y, z, w, h, d) {
    const [l, r, f, b, t] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2, y + h];
    hexa(mat, [[l, y, f], [r, y, f], [r, y, b], [l, y, b], [l, t, f], [r, t, f], [r, t, b], [l, t, b]]);
  }

  /** Балка из точки a в точку b сечением w × h. */
  function beam(mat, a, b, w, h = w) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const unit = (v) => {
      const n = Math.hypot(...v) || 1;
      return v.map((c) => c / n);
    };
    const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const dir = unit(d);
    const side = unit(cross(dir, Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(side, dir);
    const corner = (p, i, j) => p.map((c, k) => c + side[k] * i * (w / 2) + up[k] * j * (h / 2));
    hexa(mat, [a, b].flatMap((p) => [corner(p, -1, -1), corner(p, 1, -1), corner(p, 1, 1), corner(p, -1, 1)]));
  }

  /** Плоский многоугольник [[z, y], …] (можно невыпуклый), выдавленный по x от x0 до x1. */
  function panel(mat, outline, x0, x1) {
    for (const [i, j, k] of triangulate(outline)) {
      for (const x of [x0, x1]) tri(mat, ...[i, j, k].map((n) => [x, outline[n][1], outline[n][0]]));
    }
    outline.forEach(([z, y], n) => {
      const [z2, y2] = outline[(n + 1) % outline.length];
      quad(mat, [x0, y, z], [x1, y, z], [x1, y2, z2], [x0, y2, z2]);
    });
  }

  /** Диск или шайба: ось вдоль axis ('x' | 'z'), толщина width; inner > 0 — кольцо. */
  function disc(mat, [x, y, z], radius, width, axis, segments, inner = 0) {
    const at = (angle, r, side) => {
      const c = Math.cos(angle) * r;
      const s = Math.sin(angle) * r;
      return axis === 'x' ? [x + side * width / 2, y + s, z + c] : [x + c, y + s, z + side * width / 2];
    };
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const b = ((i + 1) / segments) * Math.PI * 2;
      for (const side of [-1, 1]) {
        if (inner) quad(mat, at(a, inner, side), at(a, radius, side), at(b, radius, side), at(b, inner, side));
        else tri(mat, at(a, 0, side), at(a, radius, side), at(b, radius, side));
      }
      quad(mat, at(a, radius, -1), at(b, radius, -1), at(b, radius, 1), at(a, radius, 1));
      if (inner) quad(mat, at(a, inner, -1), at(b, inner, -1), at(b, inner, 1), at(a, inner, 1));
    }
  }

  return { parts, tri, quad, hexa, box, beam, panel, disc };
}

/** Разрезание многоугольника «по ушам»: возвращает тройки номеров вершин. */
export function triangulate(points) {
  const area = points.reduce((s, [x, y], i) => {
    const [x2, y2] = points[(i + 1) % points.length];
    return s + x * y2 - x2 * y;
  }, 0);
  const sign = area > 0 ? 1 : -1;
  const turn = (a, b, c) => sign * ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  const left = points.map((_, i) => i);
  const out = [];
  let guard = points.length * points.length;
  while (left.length > 3 && guard-- > 0) {
    for (let n = 0; n < left.length; n++) {
      const [i, j, k] = [left[(n + left.length - 1) % left.length], left[n], left[(n + 1) % left.length]];
      const [a, b, c] = [points[i], points[j], points[k]];
      if (turn(a, b, c) <= 0) continue;
      const blocked = left.some((m) => m !== i && m !== j && m !== k
        && turn(a, b, points[m]) >= 0 && turn(b, c, points[m]) >= 0 && turn(c, a, points[m]) >= 0);
      if (blocked) continue;
      out.push([i, j, k]);
      left.splice(n, 1);
      break;
    }
  }
  out.push([...left]);
  return out;
}

/** Колесо вокруг начала координат, ось вдоль x; side: -1 — левое, 1 — правое. */
export function wheelShape(side, lite = false) {
  const m = createMesh();
  const seg = lite ? 10 : 20;
  m.disc('tyre', [0, 0, 0], WHEEL_RADIUS, 0.22, 'x', seg, 0.23);
  m.disc('trim', [side * -0.02, 0, 0], 0.23, 0.12, 'x', seg);
  m.disc('rim', [side * 0.09, 0, 0], 0.235, 0.03, 'x', seg, 0.19);
  const spokes = lite ? 3 : 5;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    m.beam('rim', [side * 0.09, 0, 0], [side * 0.09, Math.sin(a) * 0.2, Math.cos(a) * 0.2], 0.03, 0.06);
  }
  m.disc('chrome', [side * 0.11, 0, 0], 0.065, 0.04, 'x', lite ? 6 : 10);
  // Грунтозацепы: по ним видно, что колесо крутится.
  if (!lite) {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const at = (r, x) => [x, Math.sin(a) * r, Math.cos(a) * r];
      m.beam('tyre', at(WHEEL_RADIUS + 0.008, -0.11), at(WHEEL_RADIUS + 0.008, 0.11), 0.055, 0.022);
    }
  }
  return m.parts;
}

/** Руль в своих осях: лежит в плоскости xy. С руками водителя — отдельным набором. */
export function steeringShape(lite = false) {
  const wheel = createMesh();
  const seg = lite ? 12 : 24;
  const R = 0.17;
  const at = (i) => [Math.cos((i / seg) * Math.PI * 2) * R, Math.sin((i / seg) * Math.PI * 2) * R, 0];
  for (let i = 0; i < seg; i++) wheel.beam('trim', at(i), at(i + 1), 0.036);
  for (const end of [[-R, 0, 0], [R, 0, 0], [0, -R, 0]]) wheel.beam('dark', [0, 0, 0], end, 0.04, 0.022);
  wheel.box('dark', 0, -0.045, 0.008, 0.11, 0.09, 0.028);
  wheel.box('chrome', 0, -0.013, 0.026, 0.026, 0.026, 0.008);
  const hands = createMesh();
  for (const side of [-1, 1]) {
    const x = side * 0.148;
    hands.box('skin', x, 0.035, 0.018, 0.055, 0.085, 0.06);
    hands.beam('sleeve', [x + side * 0.012, 0.03, 0.04], [side * 0.24, -0.16, 0.27], 0.075);
  }
  return { wheel: wheel.parts, hands: hands.parts };
}

/** Дворник: растёт вверх от оси в начале координат. */
export function wiperShape() {
  const m = createMesh();
  m.beam('trim', [0, 0, 0], [0, 0.4, 0], 0.014);
  m.beam('dark', [0.016, 0.1, 0], [0.016, 0.46, 0], 0.014);
  return m.parts;
}

/** Всё неподвижное: кузов, стёкла, фары, салон. */
export function bodyShape(lite = false) {
  const m = createMesh();
  const { box, beam, panel, quad, tri, disc, hexa } = m;
  const arc = (cz, r, from, to, n) => Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [cz + Math.cos(a) * r, 0.36 + Math.sin(a) * r];
  });
  const arches = lite ? 5 : 8;

  // Борта с вырезами под колёса: капот понижается к носу.
  const side = [
    [-1.92, 0.5], ...arc(-1.3, 0.45, Math.PI - 0.22, 0.22, arches), ...arc(1.3, 0.45, Math.PI - 0.22, 0.22, arches),
    [1.92, 0.5], [1.92, 1.04], [-0.78, 1.04], [-1.76, 0.97], [-1.92, 0.86],
  ];
  for (const s of [-1, 1]) {
    panel('paint', side, s * 0.8, s * 0.9);
    // Расширители арок.
    for (const cz of [-1.3, 1.3]) {
      const rim = arc(cz, 0.46, Math.PI - 0.2, 0.2, arches);
      for (let i = 1; i < rim.length; i++) {
        beam('trim', [s * 0.905, rim[i - 1][1], rim[i - 1][0]], [s * 0.905, rim[i][1], rim[i][0]], 0.07, 0.08);
      }
    }
    box('trim', s * 0.91, 0.33, 0, 0.1, 0.07, 1.62);                  // подножка
    for (const z of [-0.74, 0.42, 1.36]) box('trim', s * 0.902, 0.52, z, 0.004, 0.5, 0.012); // щели дверей
    for (const z of [0.18, 1.12]) box('chrome', s * 0.91, 0.9, z, 0.02, 0.035, 0.16);       // ручки
    box('chrome', s * 0.902, 0.995, 0.57, 0.006, 0.022, 2.68);        // молдинг под стёклами
    beam('trim', [s * 0.88, 1.06, -0.66], [s * 0.99, 1.1, -0.68], 0.03);
    box('paint', s * 1.02, 1.05, -0.69, 0.08, 0.15, 0.1);             // зеркала
    box('chrome', s * 1.02, 1.065, -0.636, 0.06, 0.12, 0.006);
  }

  // Капот с продольными рёбрами.
  hexa('paint', [
    [-0.82, 0.86, -1.9], [0.82, 0.86, -1.9], [0.82, 0.93, -0.76], [-0.82, 0.93, -0.76],
    [-0.8, 0.9, -1.9], [0.8, 0.9, -1.9], [0.8, 1.06, -0.76], [-0.8, 1.06, -0.76],
  ]);
  for (const x of [-0.42, 0.42]) beam('paint', [x, 0.91, -1.82], [x, 1.065, -0.82], 0.16, 0.035);

  // Морда: решётка, фары, поворотники, бампер, дуги.
  box('paint', 0, 0.5, -1.86, 1.62, 0.4, 0.08);
  box('trim', 0, 0.6, -1.905, 0.82, 0.27, 0.03);
  for (let i = 0; i < 4; i++) box('chrome', 0, 0.63 + i * 0.062, -1.925, 0.76, 0.018, 0.012);
  for (const x of [-0.6, 0.6]) {
    disc('chrome', [x, 0.735, -1.915], 0.135, 0.04, 'z', lite ? 8 : 16, 0.1);
    disc('head', [x, 0.735, -1.92], 0.102, 0.025, 'z', lite ? 8 : 16);
    box('amber', x, 0.54, -1.915, 0.2, 0.05, 0.02);
  }
  box('trim', 0, 0.42, -1.94, 1.84, 0.16, 0.14);
  box('plate', 0, 0.455, -2.015, 0.42, 0.09, 0.006);
  if (!lite) {
    for (const x of [-0.34, 0.34]) beam('dark', [x, 0.5, -2.02], [x, 0.93, -1.98], 0.05);
    beam('dark', [-0.62, 0.91, -1.985], [0.62, 0.91, -1.985], 0.05);
  }

  // Корма: дверь багажника, фонари, бампер, запаска.
  box('paint', 0, 0.5, 1.87, 1.62, 0.54, 0.08);
  box('trim', 0, 0.42, 1.95, 1.84, 0.16, 0.13);
  for (const x of [-0.74, 0.74]) box('tail', x, 0.7, 1.918, 0.14, 0.28, 0.02);
  box('plate', -0.45, 0.62, 1.916, 0.34, 0.09, 0.006);
  disc('tyre', [0.14, 0.86, 2.0], 0.29, 0.16, 'z', lite ? 10 : 20, 0.15);
  disc('rim', [0.14, 0.86, 2.0], 0.15, 0.1, 'z', lite ? 8 : 14);

  // Днище, арки изнутри, моторный щит.
  box('trim', 0, 0.36, 0, 1.6, 0.1, 2.0);
  box('trim', 0, 0.36, -1.86, 1.2, 0.1, 0.1);
  box('trim', 0, 0.36, 1.86, 1.2, 0.1, 0.1);
  box('dark', 0, 0.46, -0.79, 1.62, 0.56, 0.06);
  for (const z of [-1.3, 1.3]) box('trim', 0, 0.56, z, 1.3, 0.28, 0.7);
  box('dark', 0, 0.6, 1.62, 1.6, 0.14, 0.44); // пол багажника

  // Кабина: стойки, крыша, стёкла.
  const belt = 1.04;
  const roof = 1.73;
  for (const s of [-1, 1]) {
    const low = s * 0.86;
    const high = s * 0.8;
    beam('paint', [low, belt, -0.76], [high, roof, -0.46], 0.075);
    beam('paint', [low, belt, 0.42], [high, roof, 0.42], 0.085);
    beam('paint', [low, belt, 1.36], [high, roof, 1.34], 0.075);
    beam('paint', [low, belt, 1.88], [high, roof, 1.74], 0.1);
    beam('paint', [high, roof, -0.46], [high, roof, 1.74], 0.09, 0.07);
    quad('glass', [low, belt, -0.72], [low, belt, 1.86], [high, roof, 1.72], [high, roof, -0.45]);
    box('dark', s * 0.8, 0.5, 0.32, 0.03, 0.52, 2.1);                 // обшивка дверей
    for (const z of [-0.1, 0.9]) box('leather', s * 0.775, 0.78, z, 0.05, 0.06, 0.42); // подлокотники
  }
  quad('glass', [-0.85, belt, -0.76], [0.85, belt, -0.76], [0.79, roof, -0.46], [-0.79, roof, -0.46]);
  quad('glass', [-0.85, belt, 1.88], [0.85, belt, 1.88], [0.79, roof, 1.74], [-0.79, roof, 1.74]);
  beam('trim', [-0.84, belt, -0.77], [0.84, belt, -0.77], 0.05, 0.04);
  beam('paint', [-0.82, roof, -0.46], [0.82, roof, -0.46], 0.07, 0.07);
  beam('paint', [-0.82, roof, 1.74], [0.82, roof, 1.74], 0.07, 0.07);
  hexa('paint', [
    [-0.84, roof, -0.48], [0.84, roof, -0.48], [0.84, roof, 1.77], [-0.84, roof, 1.77],
    [-0.74, roof + 0.09, -0.38], [0.74, roof + 0.09, -0.38], [0.74, roof + 0.09, 1.68], [-0.74, roof + 0.09, 1.68],
  ]);

  // Багажник на крыше с грузом.
  for (const x of [-0.66, 0.66]) {
    beam('trim', [x, 1.9, -0.25], [x, 1.9, 1.55], 0.035);
    for (const z of [-0.2, 0.65, 1.5]) box('trim', x, 1.8, z, 0.035, 0.1, 0.035);
  }
  for (const z of [-0.25, 1.55]) beam('trim', [-0.66, 1.9, z], [0.66, 1.9, z], 0.035);
  if (!lite) {
    beam('trim', [-0.66, 1.9, 0.65], [0.66, 1.9, 0.65], 0.03);
    box('olive', -0.32, 1.84, 1.18, 0.3, 0.22, 0.46);
    box('trim', -0.32, 2.06, 1.1, 0.12, 0.03, 0.18);
    box('wood', 0.26, 1.84, 1.14, 0.48, 0.16, 0.5);
    for (const z of [0.99, 1.29]) box('trim', 0.26, 1.838, z, 0.492, 0.17, 0.035);
    for (const x of [-0.45, -0.15, 0.15, 0.45]) {
      disc('chrome', [x, 1.86, -0.3], 0.055, 0.07, 'z', 10);
      disc('head', [x, 1.86, -0.34], 0.042, 0.012, 'z', 10);
    }
  }

  // Салон: сиденья с боковой поддержкой.
  SEATS.forEach((seat) => {
    const { x, z } = seat;
    box('leather', x, 0.52, z + 0.02, 0.52, 0.12, 0.48);
    beam('leather', [x, 0.62, z + 0.31], [x, 1.14, z + 0.38], 0.46, 0.11);
    for (const s of [-1, 1]) {
      box('stitch', x + s * 0.26, 0.52, z + 0.02, 0.06, 0.16, 0.48);
      beam('stitch', [x + s * 0.24, 0.62, z + 0.3], [x + s * 0.23, 1.08, z + 0.36], 0.06, 0.13);
    }
    for (const s of [-1, 1]) box('chrome', x + s * 0.06, 1.12, z + 0.385, 0.018, 0.1, 0.018);
    box('leather', x, 1.18, z + 0.39, 0.25, 0.15, 0.09);
    box('trim', x, 0.44, z + 0.05, 0.4, 0.08, 0.36);
  });

  // Панель: скошенный верх, козырёк приборов, дефлекторы, магнитола, бардачок.
  hexa('dark', [
    [-0.82, 0.78, -0.76], [0.82, 0.78, -0.76], [0.82, 0.8, -0.56], [-0.82, 0.8, -0.56],
    [-0.82, 1.03, -0.76], [0.82, 1.03, -0.76], [0.82, 0.99, -0.58], [-0.82, 0.99, -0.58],
  ]);
  box('trim', -0.42, 1.135, -0.63, 0.54, 0.028, 0.12);
  for (const s of [-1, 1]) box('trim', -0.42 + s * 0.26, 0.99, -0.62, 0.024, 0.15, 0.09);
  for (const x of [-0.75, -0.1, 0.1, 0.75]) {
    box('chrome', x, 0.91, -0.567, 0.12, 0.06, 0.008);
    for (const y of [0.922, 0.946]) box('trim', x, y, -0.562, 0.11, 0.01, 0.006);
  }
  box('trim', 0, 0.62, -0.57, 0.34, 0.27, 0.05);
  box('screen', 0, 0.81, -0.543, 0.22, 0.062, 0.006);
  for (const x of [-0.11, 0, 0.11]) disc('chrome', [x, 0.75, -0.54], 0.022, 0.018, 'z', 8);
  box('trim', 0.45, 0.82, -0.556, 0.42, 0.008, 0.006);
  box('chrome', 0.45, 0.8, -0.552, 0.07, 0.014, 0.008);
  box('trim', 0, 0.46, -0.25, 0.22, 0.16, 0.6);                          // тоннель
  beam('chrome', [0, 0.6, -0.33], [0.01, 0.82, -0.27], 0.022);           // рычаг
  box('leather', 0.01, 0.81, -0.268, 0.06, 0.05, 0.06);
  beam('trim', [0.09, 0.62, -0.02], [0.09, 0.69, -0.2], 0.035);          // ручник
  beam('trim', [STEERING.x, 0.9, -0.62], [STEERING.x, STEERING.y, STEERING.z - 0.02], 0.07); // колонка
  // Зеркало заднего вида.
  beam('trim', [0, roof - 0.02, -0.44], [0, 1.62, -0.47], 0.018);
  box('trim', 0, 1.55, -0.47, 0.24, 0.08, 0.035);
  box('chrome', 0, 1.557, -0.45, 0.22, 0.066, 0.004);
  return m.parts;
}
