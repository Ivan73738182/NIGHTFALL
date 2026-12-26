// Планировка: дом x[-8,8] z[-20,-8], вход смотрит на +z. Этажи: -3, 0, 3.2.
import { opening } from './doors.js';
import { part, slab, wall } from './parts.js';

export const HOUSE = { minX: -8, maxX: 8, minZ: -20, maxZ: -8 };
export const GARAGE = { minX: 8.5, maxX: 14, minZ: -17, maxZ: -9 };
export const BASEMENT = -3;
export const UP = 3.2;
// Внутренние стены кончаются под перекрытием: иначе их верх мерцает на полу этажа выше.
const CEIL = 3.0;
// Стены комнат стоят на досках, а не внутри них.
const FLOOR = 0.012;
const INNER = { minX: -7.75, maxX: 7.75, minZ: -19.75, maxZ: -8.25 };

const pane = (at, w = 1.6) => ({ at, w, sill: 1, top: 2.3, glass: true });
const doorOpening = (id) => opening(id);
// Вход к лестницам — арка: распахнутая дверь здесь перекрывала бы марши.
const arch = { at: -17.6, w: 1.4, sill: 0, top: 2.45 };

/** Наружная стена: снаружи обшивка, изнутри штукатурка, в окнах стекло и переплёт. */
function outer(axis, side, y, height, openings) {
  const edge = side > 0 ? (axis === 'x' ? HOUSE.maxZ : HOUSE.maxX) : (axis === 'x' ? HOUSE.minZ : HOUSE.minX);
  const sidingAt = edge - side * 0.05;
  const plasterAt = edge - side * 0.175;
  const [a, b] = axis === 'x' ? [HOUSE.minX, HOUSE.maxX] : [HOUSE.minZ + 0.1, HOUSE.maxZ - 0.1];
  const [c, d] = axis === 'x' ? [a + 0.1, b - 0.1] : [INNER.minZ, INNER.maxZ];
  const parts = [
    ...wall(axis, sidingAt, a, b, y, height, openings, 'siding', 0.1),
    ...wall(axis, plasterAt, c, d, y, height, openings, 'plaster', 0.15),
  ];
  const mid = edge - side * 0.125;
  for (const o of openings.filter((p) => p.glass)) {
    const put = (material, u, v, w, h, t) => parts.push(axis === 'x'
      ? part(material, u, v, mid, w, h, t)
      : part(material, mid, v, u, t, h, w));
    put('glass', o.at, y + o.sill + 0.004, o.w - 0.008, o.top - o.sill - 0.008, 0.02);
    put('trim', o.at, y + o.sill, 0.07, o.top - o.sill, 0.08);
    const half = (o.w - 0.07) / 2;
    for (const s of [-1, 1]) put('trim', o.at + s * (0.035 + half / 2), y + 1.65, half, 0.06, 0.08);
    // Наружный подоконник и наличник.
    const sill = edge + side * 0.05;
    parts.push(axis === 'x'
      ? part('trim', o.at, y + o.sill - 0.08, sill, o.w + 0.2, 0.08, 0.1)
      : part('trim', sill, y + o.sill - 0.08, o.at, 0.1, 0.08, o.w + 0.2));
    parts.push(axis === 'x'
      ? part('trim', o.at, y + o.top, edge + side * 0.02, o.w + 0.2, 0.1, 0.04)
      : part('trim', edge + side * 0.02, y + o.top, o.at, 0.04, 0.1, o.w + 0.2));
  }
  return parts;
}

/** Ступени вдоль x с востока на запад, от уровня from до уровня to. */
function flight(from, to, z0, z1, base) {
  const steps = 14;
  const rise = (to - from) / steps;
  const out = [];
  for (let i = 0; i < steps; i++) {
    const top = from + rise * (i + 1);
    if (top - base < 0.01) continue; // последняя ступень вниз — это пол подвала
    out.push(slab('wood', -2.6 - 0.3 * (i + 1), -2.6 - 0.3 * i, base, top, z0, z1));
  }
  return out;
}

const stairsUp = flight(0, UP, -19.75, -18.6, 0.012);
const stairsDown = flight(0, BASEMENT, -16.55, -15.1, BASEMENT);

const firstFloor = [
  ...outer('x', 1, 0, UP, [pane(-6), pane(-3.4), doorOpening('front'), pane(3.4), pane(6)]),
  ...outer('x', -1, 0, UP, [doorOpening('back'), pane(3, 0.8), pane(6)]),
  ...outer('z', -1, 0, UP, [pane(-9.4, 1.2), pane(-13.8, 1.2), pane(-17.6)]),
  ...outer('z', 1, 0, UP, [pane(-10.5), pane(-16.5)]),
  ...wall('z', -1.5, -19.75, -8.25, FLOOR, CEIL - FLOOR, [doorOpening('living'), arch]),
  ...wall('z', 1.5, -19.75, -8.25, FLOOR, CEIL - FLOOR, [doorOpening('kitchen'), doorOpening('bath')]),
  ...wall('x', -15, -7.75, -1.6, FLOOR, CEIL - FLOOR),
  ...wall('x', -13, 1.6, 7.75, FLOOR, CEIL - FLOOR, [doorOpening('storage')]),
  ...wall('z', 4.5, -19.75, -13.1, FLOOR, CEIL - FLOOR),
];

const secondFloor = [
  ...outer('x', 1, UP, 3, [pane(-5.5), pane(-3), pane(0, 1.4), pane(3), pane(5.5)]),
  ...outer('x', -1, UP, 3, [pane(-4.5), pane(0, 1.2), pane(4.5)]),
  ...outer('z', -1, UP, 3, [pane(-9.5, 1.2), pane(-13.5, 1.2), pane(-17.6)]),
  ...outer('z', 1, UP, 3, [pane(-10.5), pane(-17)]),
  ...wall('z', -1.5, -19.75, -8.25, UP, 2.8, [doorOpening('bedroom1'), arch]),
  ...wall('z', 1.5, -19.75, -8.25, UP, 2.8, [doorOpening('bedroom2'), doorOpening('bedroom3')]),
  ...wall('x', -15, -7.75, -1.6, UP, 2.8),
  ...wall('x', -14, 1.6, 7.75, UP, 2.8),
];

const basement = [
  ...wall('x', -8.125, -8, 8, BASEMENT, 3, [], 'concrete', 0.25),
  ...wall('x', -19.875, -8, 8, BASEMENT, 3, [], 'concrete', 0.25),
  ...wall('z', -7.875, -19.75, -8.25, BASEMENT, 3, [], 'concrete', 0.25),
  ...wall('z', 7.875, -19.75, -8.25, BASEMENT, 3, [], 'concrete', 0.25),
  ...wall('z', 0, -19.75, -8.25, BASEMENT, 2.8, [doorOpening('cellar')], 'concrete'),
  slab('concrete', -7.75, 7.75, BASEMENT - 0.2, BASEMENT, -19.75, -8.25),
];

const floors = [
  // Пол первого этажа с проёмом над лестницей в подвал (x[-6.8,-2.6] z[-16.55,-15.1]).
  slab('floorboard', -7.75, 7.75, -0.2, 0.012, -19.75, -16.55),
  slab('floorboard', -7.75, 7.75, -0.2, 0.012, -15.1, -8.25),
  slab('floorboard', -7.75, -6.8, -0.2, 0.012, -16.55, -15.1),
  slab('floorboard', -2.6, 7.75, -0.2, 0.012, -16.55, -15.1),
  // Пол второго этажа с проёмом над лестницей (x[-6.8,-2.6] z[-19.75,-18.6]).
  slab('floorboard', -7.75, 7.75, CEIL, UP, -18.6, -8.25),
  slab('floorboard', -7.75, -6.8, CEIL, UP, -19.75, -18.6),
  slab('floorboard', -2.6, 7.75, CEIL, UP, -19.75, -18.6),
  // Потолок второго этажа.
  slab('plaster', -7.75, 7.75, 6, 6.2, -19.75, -8.25),
  // Кафель поверх досок в кухне и санузле.
  slab('tile', 1.6, 7.75, 0.012, 0.018, -12.9, -8.25),
  slab('tile', 1.6, 4.4, 0.012, 0.018, -19.75, -13.1),
];

const railings = [
  slab('darkwood', -6.85, -2.6, 0.012, 1, -16.65, -16.57),
  slab('darkwood', -6.9, -6.82, 0.012, 1, -16.57, -15.1),
  slab('darkwood', -6.8, -2.6, UP, UP + 1, -18.58, -18.5),
  slab('darkwood', -2.58, -2.5, UP, UP + 1, -19.75, -18.6),
];

const porch = [
  slab('wood', -4, 4, -0.1, 0.1, -8, -5.6),
  slab('roof', -4.2, 4.2, 2.75, 2.9, -8, -5.5),
  ...[-3.9, -1.5, 1.5, 3.9].map((x) => part('trim', x, 0.1, -5.7, 0.14, 2.65, 0.14)),
  ...[-2.7, 2.7].flatMap((x) => [
    part('trim', x, 0.95, -5.7, 2.26, 0.08, 0.08),
    ...[-0.8, -0.4, 0, 0.4, 0.8].map((dx) => part('trim', x + dx, 0.1, -5.7, 0.05, 0.85, 0.05)),
  ]),
];

const garage = [
  ...wall('x', -16.9, 8.5, 14, 0, 3, [], 'siding'),
  ...wall('x', -9.1, 8.5, 14, 0, 3, [doorOpening('garageGate')], 'siding'),
  ...wall('z', 8.6, -16.8, -9.2, 0, 3, [], 'siding'),
  ...wall('z', 13.9, -16.8, -9.2, 0, 3, [doorOpening('garageSide')], 'siding'),
  slab('concrete', 8.7, 13.8, -0.1, 0.014, -16.8, -9.2),
  slab('roof', 8.3, 14.3, 3, 3.2, -17.2, -8.8),
];

function fence() {
  const out = [];
  const run = (axis, fixed, from, to) => {
    const put = (u, y, w, h) => out.push(axis === 'x'
      ? part('darkwood', u, y, fixed, w, h, 0.08)
      : part('darkwood', fixed, y, u, 0.08, h, w));
    const count = Math.round((to - from) / 1.8);
    const span = (to - from) / count;
    for (let i = 0; i <= count; i++) put(from + i * span, 0, 0.14, 1.1);
    for (let i = 0; i < count; i++) {
      for (const y of [0.35, 0.8]) put(from + (i + 0.5) * span, y, span - 0.14, 0.12);
    }
  };
  run('x', -3, -11, -2);
  run('x', -3, 2, 8.9);      // дальше — выезд из гаража
  run('x', -3, 13.6, 16.3);
  run('x', -23, -11, -2);
  run('x', -23, 2, 16.3);
  run('z', -11, -22.8, -13);
  run('z', -11, -10, -3.2);
  run('z', 16.3, -22.8, -3.2);
  return out;
}

const fireplace = [
  slab('brick', -7.75, -6.95, 0.012, 1.55, -12.75, -12.25),
  slab('brick', -7.75, -6.95, 0.012, 1.55, -10.75, -10.25),
  slab('brick', -7.75, -7.6, 0.012, 1.55, -12.25, -10.75),
  slab('darkwood', -7.75, -6.8, 1.55, 1.72, -12.95, -10.05),
  slab('brick', -7.75, -7.15, 1.72, 3, -12.5, -10.5),
  slab('concrete', -7.6, -6.6, 0.012, 0.08, -12.25, -10.75),
  // Дымоход снаружи.
  slab('brick', -8.6, -8, 0, 9, -12.1, -10.9),
];

export const BUILDING = [
  ...firstFloor, ...secondFloor, ...basement, ...floors, ...railings,
  ...stairsUp, ...stairsDown, ...porch, ...garage, ...fence(), ...fireplace,
  // Декоративный пояс между этажами.
  slab('trim', -8, 8, 3.1, 3.3, -8, -7.96),
  slab('trim', -8, 8, 3.1, 3.3, -20.04, -20),
];
