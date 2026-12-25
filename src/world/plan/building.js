// Планировка дома: x от -6 до 6, z от -18 до -8, вход смотрит на +z.
import { box } from '../../player/collision.js';

export const HOUSE = { minX: -6, maxX: 6, minZ: -18, maxZ: -8 };
const THICK = 0.25;
const UP = 3.1; // пол второго этажа
// Низ перекрытия. Внутренние стены кончаются здесь: если довести их до UP,
// их верх совпадёт с полом второго этажа и начнётся мерцание (Z-fighting).
const CEILING = 2.9;

const part = (material, x, y, z, w, h, d) => ({ material, ...box(x, y, z, w, h, d) });

/**
 * Стена с проёмами. axis — вдоль какой оси тянется, fixed — вторая координата.
 * Проём: { at, w, sill, top } (sill/top считаются от низа стены).
 */
function wall(axis, fixed, from, to, y, height, openings = [], material = 'plaster') {
  const parts = [];
  const add = (a, b, y0, y1) => {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    const c = (a + b) / 2;
    parts.push(axis === 'x'
      ? part(material, c, y + y0, fixed, b - a, y1 - y0, THICK)
      : part(material, fixed, y + y0, c, THICK, y1 - y0, b - a));
  };
  let cursor = from;
  for (const o of openings) {
    add(cursor, o.at - o.w / 2, 0, height);
    add(o.at - o.w / 2, o.at + o.w / 2, 0, o.sill);
    add(o.at - o.w / 2, o.at + o.w / 2, o.top, height);
    cursor = o.at + o.w / 2;
  }
  add(cursor, to, 0, height);
  return parts;
}

const door = (at, w = 1.3) => ({ at, w, sill: 0, top: 2.35 });
const pane = (at, w = 1.3) => ({ at, w, sill: 1, top: 2.2 });

function stairs() {
  const steps = [];
  for (let i = 0; i < 10; i++) {
    steps.push(part('wood', -5.1, 0, -13.2 - i * 0.4, 1.5, (UP / 10) * (i + 1), 0.4));
  }
  return steps;
}

export const BUILDING = [
  // Первый этаж: фасад, задняя и боковые стены.
  ...wall('x', -8, -6.125, 6.125, 0, UP, [pane(-3.8), door(0, 1.6), pane(3.8)]),
  ...wall('x', -18, -6.125, 6.125, 0, UP, [pane(2.5), pane(4.5, 0.9)]),
  ...wall('z', -6, -17.875, -8.125, 0, UP, [pane(-10)]),
  ...wall('z', 6, -17.875, -8.125, 0, UP, [pane(-15.5), pane(-10.5)]),
  // Коридор и комнаты.
  ...wall('z', -1.3, -17.875, -8.125, 0, CEILING, [door(-15), door(-9.8)]),
  ...wall('z', 1.3, -17.875, -8.125, 0, CEILING, [door(-15.5), door(-10.5)]),
  ...wall('x', -11.5, -5.875, -1.425, 0, CEILING, [door(-2.9)]),
  ...wall('x', -13, 1.425, 5.875, 0, CEILING),

  ...stairs(),

  // Перекрытие между внутренними гранями наружных стен,
  // с проёмом над лестницей (x: -5.875..-4.3, z: -17..-12).
  part('floorboard', 0.7875, CEILING, -13, 10.175, 0.2, 9.75),
  part('floorboard', -5.0875, CEILING, -10.0625, 1.575, 0.2, 3.875),
  part('floorboard', -5.0875, CEILING, -17.4375, 1.575, 0.2, 0.875),
  // Перила у проёма: стыкуются в углу без наложения.
  part('wood', -4.3, UP, -13.975, 0.1, 1, 4.05),
  part('wood', -5.1125, UP, -12, 1.525, 1, 0.1),

  // Второй этаж с проломом в фасаде.
  ...wall('x', -8, -6.125, 6.125, UP, 2.8, [pane(-3.8), { at: 1.2, w: 2.2, sill: 1.1, top: 2.8 }, pane(4.2)]),
  ...wall('x', -18, -6.125, 6.125, UP, 2.8, [pane(-2), pane(3)]),
  ...wall('z', -6, -17.875, -8.125, UP, 2.8, [pane(-10.5)]),
  ...wall('z', 6, -17.875, -8.125, UP, 2.8, [pane(-15), pane(-10.5)]),
  ...wall('z', 1.3, -17.875, -8.125, UP, 2.8, [door(-15.5), door(-10.5)]),
  ...wall('x', -13, 1.425, 5.875, UP, 2.8),

  // Дырявая крыша.
  part('roof', -3.5, 5.9, -13, 5.6, 0.2, 10.6),
  part('roof', 4, 5.9, -15.5, 4.6, 0.2, 5.6),
  part('roof', 3, 5.9, -8.6, 6.6, 0.2, 1.8),

  // Распахнутая входная дверь (внутри, у косяка).
  part('wood', -0.85, 0, -8.85, 0.09, 2.3, 1.45),
];

// Дощатый пол первого этажа (чуть выше земли).
export const GROUND_FLOOR = {
  material: 'floorboard',
  min: { x: HOUSE.minX, y: -0.2, z: HOUSE.minZ },
  max: { x: HOUSE.maxX, y: 0.012, z: HOUSE.maxZ },
};

// Переплёты окон. Горизонтальная планка из двух половин, чтобы не пересекать вертикальную.
export const WINDOW_FRAMES = [0, UP].flatMap((y) => [-3.8, y ? 4.2 : 3.8].flatMap((x) => [
  part('darkwood', x, y + 1, -7.87, 0.06, 1.2, 0.04),
  part('darkwood', x - 0.34, y + 1.55, -7.87, 0.62, 0.06, 0.04),
  part('darkwood', x + 0.34, y + 1.55, -7.87, 0.62, 0.06, 0.04),
  part('darkwood', x, y + 0.95, -7.84, 1.45, 0.07, 0.12),
]));
