// Здания большого мира: планировки, мебель, двери и повреждения. Без Three.js.
// Каждое описано в своих координатах (фасад смотрит на +z) и переносится на участок.
import { box } from '../../player/collision.js';
import { part, slab, wall } from './parts.js';
import { bed, block, cabinet, chair, item, rack, rug, sofa, table } from './props.js';
import { createRandom } from './random.js';
import { SITES, turn } from './sites.js';
import { PADS } from './terrain.js';

export const FLOOR = 0.05; // пол над землёй площадки
const T = 0.2; // толщина стен
const DOOR = 1.5; // ширина проёма: монстр тоже пролезает

// ——— Проёмы ———
const doorway = (at, extra = {}) => ({ at, w: DOOR, sill: 0, top: 2.35, door: true, ...extra });
const arch = (at, w = DOOR) => ({ at, w, sill: 0, top: 2.35 });
const win = (at, w = 1.3, look = 'glass') => ({ at, w, sill: 1, top: 2.15, look });
const broken = (at, w = 1.3) => win(at, w, 'broken');
const boarded = (at, w = 1.3) => win(at, w, 'boarded');
const gate = (at, w = 3.2, extra = {}) => ({ at, w, sill: 0, top: 2.6, door: 'slide', ...extra });
/** Дыра в стене: пролом снизу доверху. */
const hole = (at, w) => ({ at, w, sill: 0, top: 9 });

/** Конструктор одного здания в местных координатах. */
function draft(w, d) {
  const parts = [];
  const furniture = [];
  const doors = [];
  const roofs = [];

  /** Стена с дверями и окнами. axis 'x' — вдоль фасада на глубине fixed. */
  function walls(axis, fixed, from, to, y, height, openings = [], material = 'siding', inward = -1) {
    const list = openings.map((o) => ({ ...o, top: Math.min(o.top, height) }));
    parts.push(...wall(axis, fixed, from, to, y, height, list, material, T));
    for (const o of list) {
      if (o.door) {
        const slide = o.door === 'slide';
        doors.push({ kind: slide ? 'slide' : 'swing', axis, fixed, at: o.at, w: o.w, h: o.top, y, swing: o.swing ?? inward, open: Boolean(o.open) });
      }
      const put = (mat, u, v, wide, tall, thick, offset = 0) => parts.push(axis === 'x'
        ? part(mat, u, v, fixed + offset, wide, tall, thick)
        : part(mat, fixed + offset, v, u, thick, tall, wide));
      if (o.look === 'glass') {
        put('glass', o.at, y + o.sill + 0.004, o.w - 0.008, o.top - o.sill - 0.008, 0.02);
        put('trim', o.at, y + o.sill + 0.006, 0.06, o.top - o.sill - 0.02, 0.06);
      } else if (o.look === 'boarded') {
        // Доски снаружи, вкривь и вкось по высоте.
        for (let i = 0; i < 3; i++) put('darkwood', o.at + (i - 1) * 0.04, y + o.sill + 0.1 + i * 0.4, o.w + 0.14 - i * 0.03, 0.16, 0.05, -inward * (T / 2 + 0.03 + i * 0.003));
      }
    }
  }

  /**
   * Коробка этажа: четыре стены, пол и потолок.
   * front/back/left/right — проёмы; координата проёма: x для фасада и тыла, z для боков.
   */
  function shell({ height = 2.9, mat = 'siding', floor = 'floorboard', front = [], back = [], left = [], right = [], ceiling = 'plaster', y = 0, floorSlab = true, ceilingHole = null }) {
    walls('x', d / 2 - T / 2, -w / 2, w / 2, y, height, front, mat, -1);
    walls('x', -d / 2 + T / 2, -w / 2, w / 2, y, height, back, mat, 1);
    walls('z', -w / 2 + T / 2, -d / 2 + T, d / 2 - T, y, height, left, mat, 1);
    walls('z', w / 2 - T / 2, -d / 2 + T, d / 2 - T, y, height, right, mat, -1);
    age(height, mat, y, [front, back, left, right]);
    const [x0, x1, z0, z1] = [-w / 2 + T, w / 2 - T, -d / 2 + T, d / 2 - T];
    if (floorSlab) parts.push(slab(floor, x0, x1, -0.2, FLOOR, z0, z1));
    if (!ceiling) return;
    const top = y + height;
    if (!ceilingHole) {
      parts.push(slab(ceiling, x0, x1, top - 0.12, top, z0, z1));
      return;
    }
    const [hx0, hx1, hz0, hz1] = ceilingHole; // проём под лестницу или пролом
    for (const [a, b, c, e] of [[x0, x1, z0, hz0], [x0, x1, hz1, z1], [x0, hx0, hz0, hz1], [hx1, x1, hz0, hz1]]) {
      if (b - a > 0.02 && e - c > 0.02) parts.push(slab(ceiling, a, b, top - 0.12, top, c, e));
    }
  }

  /** Внутренняя перегородка на полу этажа y. */
  function inner(axis, fixed, from, to, openings = [], { y = 0, height = 2.9, mat = 'plaster', swing = 1 } = {}) {
    const base = y + FLOOR;
    const list = openings.map((o) => ({ ...o, top: o.top - FLOOR }));
    walls(axis, fixed, from, to, base, height - 0.12 - FLOOR, list, mat, swing);
  }

  /** Следы запустения снаружи: цоколь, углы, заплаты и облезлые пятна. */
  function age(height, mat, y, lists) {
    const rnd = createRandom(Math.round(w * 131 + d * 17 + y * 7 + lists.flat().length));
    const sides = [['x', d / 2, 1, -w / 2, w / 2], ['x', -d / 2, -1, -w / 2, w / 2], ['z', -w / 2, -1, -d / 2, d / 2], ['z', w / 2, 1, -d / 2, d / 2]];
    const stain = mat === 'darkwood' || mat === 'red' ? 'wood' : 'darkwood';
    const patch = mat === 'concrete' || mat === 'metal' ? 'black' : 'concrete';
    sides.forEach(([axis, edge, out, from, to], i) => {
      const holes = lists[i].map((o) => [o.at - o.w / 2 - 0.12, o.at + o.w / 2 + 0.12, o.sill]);
      // Свободные участки стены между проёмами.
      let cursor = from + 0.3;
      for (const [a, b, sill] of [...holes.sort((p, q) => p[0] - q[0]), [to - 0.3, to, 0]]) {
        const length = a - cursor;
        const put = (material, u, v, wide, tall, depth) => parts.push(axis === 'x'
          ? part(material, u, v, edge + out * depth, wide, tall, 0.012)
          : part(material, edge + out * depth, v, u, 0.012, tall, wide));
        if (length > 0.3) {
          if (y === 0) put('concrete', (cursor + a) / 2, 0.003 * i, length, 0.3 + i * 0.004, 0.012);
          for (let n = 0; n < Math.floor(length / 1.6) + 1; n++) {
            if (length < 0.9 || rnd() < 0.35) continue;
            const wide = rnd(0.35, Math.min(1.1, length - 0.2));
            const tall = rnd(0.2, 0.75);
            // Разная глубина: пятна, налегающие друг на друга, не мерцают.
            put(rnd() < 0.6 ? stain : patch, rnd(cursor + wide / 2, a - wide / 2), y + rnd(0.4, height - tall - 0.1), wide, tall, 0.008 + n * 0.0031);
          }
        }
        // Подоконная доска под окном.
        if (sill > 0 && b < to) put('darkwood', (a + b) / 2, y + sill - 0.09, b - a, 0.08, 0.03);
        cursor = Math.max(cursor, b);
      }
    });
    const post = mat === 'darkwood' ? 'wood' : 'darkwood';
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(part(post, sx * (w / 2 - 0.09), y + 0.004, sz * (d / 2 - 0.09), 0.24, height, 0.24));
  }

  const add = (...items) => furniture.push(...items);
  const roof = (kind, top, extra = {}) => {
    if (kind === 'flat') parts.push(slab('roof', -w / 2 - 0.3, w / 2 + 0.3, top, top + 0.16, -d / 2 - 0.3, d / 2 + 0.3));
    else roofs.push({ w, d, y: top, rise: Math.min(2.4, d * 0.22), ...extra });
  };
  return { w, d, parts, furniture, doors, roofs, walls, shell, inner, add, roof };
}

/** Мусор на полу: бумага и обломки досок. */
function litter(b, seed, count) {
  const rnd = createRandom(seed);
  const laid = [];
  for (let i = 0; i < count; i++) {
    const piece = part(i % 2 ? 'paper' : 'darkwood', rnd(-b.w / 2 + 0.6, b.w / 2 - 0.6), FLOOR + 0.003,
      rnd(-b.d / 2 + 0.6, b.d / 2 - 0.6), rnd(0.1, 0.34), 0.008, rnd(0.08, 0.3));
    // Куски не налегают друг на друга и на ковры: иначе они мерцают.
    const flat = [...laid, ...b.furniture.flatMap((f) => f.parts).filter((o) => o.min.y < FLOOR + 0.02)];
    if (flat.some((o) => piece.min.x < o.max.x && piece.max.x > o.min.x && piece.min.z < o.max.z && piece.max.z > o.min.z)) continue;
    laid.push(piece);
  }
  b.parts.push(...laid);
}
const F = FLOOR;
const stool = (x, z) => block('darkwood', x, F, z, 0.4, 0.46, 0.4);
const crate = (x, z, s = 0.8) => ({ ...block('cardboard', x, F, z, s, s * 0.8, s), tag: 'crate' });
const barrel = (x, z, mat = 'red') => ({ ...block(mat, x, F, z, 0.62, 0.92, 0.62, [part('metal', x, F + 0.92, z, 0.66, 0.04, 0.66)]), tag: 'barrel' });
const bench = (x, z, len = 2) => table(x, F, z, len, 0.75, 0.85);
const stove = (x, z) => block('metal', x, F, z, 0.75, 0.9, 0.65, [part('black', x, F + 0.9, z, 0.55, 0.02, 0.45)]);
const counter = (x, z, len, depth = 0.7) => ({ ...block('wood', x, F, z, len, 1, depth, [part('darkwood', x, F + 1, z, len + 0.1, 0.06, depth + 0.1)]), tag: 'counter' });
const hay = (x, z, level = 0) => block('yellow', x, F + level, z, 1.2, 0.6, 0.8);

/** Лестница на второй этаж вдоль левой стены: от z1 к −z, наверх на высоту rise. */
function stairs(b, x0, x1, z1, rise) {
  const steps = 14;
  const run = 0.3;
  for (let i = 0; i < steps; i++) {
    b.parts.push(slab('wood', x0, x1, F, F + ((rise - F) * (i + 1)) / steps, z1 - run * (i + 1), z1 - run * i));
  }
  return { x0, x1, z0: z1 - run * steps, z1 };
}

// ——— Планировки ———

const PLANS = {
  cabin(b, variant) {
    b.shell({
      mat: variant ? 'darkwood' : 'wood', front: [doorway(-1.6, { open: !variant }), win(1.5)],
      back: [boarded(1.4)], left: [broken(0)], right: variant ? [hole(1, 1.2)] : [win(0.4)],
    });
    b.add(bed(2.5, F, -1.6, 1.2), table(-1.8, F, -1.8, 1.2, 0.8), chair(-1.8, F, -1.1, 1), stove(0.2, -2.45),
      cabinet(3.05, F, 1.9, 0.5, 1.2, 1.6), rug('fabric', 0.2, F, 0.4, 2, 1.4));
    b.roof('gable', 2.9, { missing: variant ? 1 : 0 });
    litter(b, 11 + variant, 14);
  },

  /** Старый жилой дом: прихожая посередине, кухня и зал слева, две комнаты справа. */
  residential(b, variant) {
    b.shell({
      mat: variant ? 'trim' : 'brick', front: [doorway(0), win(-3.6), variant ? boarded(3.6) : win(3.6)],
      back: [doorway(0), win(-3.4), broken(3.4)], left: [win(-2.2), win(2.2)], right: [win(-2.2), boarded(2.2)],
    });
    b.inner('z', -1.1, -4.3, 4.3, [doorway(-2.2), doorway(2.2)], { swing: -1 });
    b.inner('z', 1.1, -4.3, 4.3, [doorway(-2.2), arch(2.2)]);
    b.inner('x', 0, -5.3, -1.2);
    b.inner('x', 0, 1.2, 5.3);
    // Кухня, зал, спальня, кабинет.
    b.add(stove(-4.8, -3.8), counter(-3.3, -3.9, 1.8), table(-3, F, -0.75, 1.3, 0.8), chair(-3, F, -0.05, 1),
      sofa(-3.4, F, 3.7, 2), cabinet(-5.05, F, 0.9, 0.45, 1.4), rug('red', -3.2, F, 2.2, 2.2, 1.6),
      bed(4.3, F, -2.9), cabinet(2, F, -4.05, 1, 0.45), table(4.6, F, 3.4, 0.9, 0.6), chair(4.6, F, 2.7),
      cabinet(5.05, F, 1.1, 0.45, 1.2, 1.4));
    b.roof('gable', 2.9);
    litter(b, 21 + variant, 26);
  },

  /** Большой дом: два этажа, лестница в холле. */
  bigHouse(b) {
    const up = 3.0;
    const x0 = -6.8;
    const well = [x0, x0 + 1.3, -3.6, 0.8]; // проём над лестницей
    b.shell({
      height: up, mat: 'siding', ceiling: 'floorboard', ceilingHole: well,
      front: [doorway(-3.6), win(0, 1.4), win(3), broken(5.4)], back: [doorway(3), boarded(-3), win(0)],
      left: [win(3.6), boarded(-4.4)], right: [win(-2.6), broken(2.6)],
    });
    stairs(b, x0 + 0.01, x0 + 1.29, 0.6, up);
    b.inner('z', -2, -5.3, 5.3, [doorway(-4), doorway(3)], { height: up, swing: -1 });
    b.inner('x', 0.2, -1.9, 6.8, [arch(0.4, 1.8)], { height: up });
    // Холл, гостиная, столовая с кухней.
    b.add(cabinet(-2.4, F, 1, 0.45, 1.2), sofa(1.6, F, 4.7, 2.6), table(1.6, F, 3, 1.3, 0.8, 0.4),
      cabinet(6.55, F, 4, 0.45, 1.8), rug('red', 1.6, F, 3, 3.2, 2.4),
      table(2.4, F, -2.6, 2.4, 1), chair(1.7, F, -3.4), chair(3.1, F, -3.4), chair(1.7, F, -1.8, 1), chair(3.1, F, -1.8, 1),
      stove(6.2, -4.85), counter(4.9, -4.9, 1.6), cabinet(-1.5, F, -1.6, 0.45, 1.6), rack(6.5, F, -1.2, 1.6, 'z'));
    // Второй этаж: коридор, спальни, чулан.
    const y = up + F;
    b.shell({
      y: up, height: 2.7, mat: 'siding', floorSlab: false,
      front: [win(-4.5), win(-1), broken(2), win(5)], back: [win(-4), boarded(0), win(4)],
      left: [win(3.4)], right: [broken(-2.6), win(2.6)],
    });
    b.inner('z', -2, -5.3, 5.3, [doorway(2.6)], { y: up, height: 2.7, swing: -1 });
    b.inner('x', 0, -1.9, 6.8, [doorway(0.2)], { y: up, height: 2.7 });
    b.inner('z', 2.4, 0.1, 5.3, [doorway(3.4)], { y: up, height: 2.7 });
    b.parts.push(slab('darkwood', well[1] + 0.02, well[1] + 0.1, y, y + 0.95, well[2], well[3]),
      slab('darkwood', x0, well[1] + 0.1, y, y + 0.95, well[3] + 0.02, well[3] + 0.1));
    b.add(bed(0.2, y, 3.9, 1.6), cabinet(1.9, y, 0.8, 0.5, 1.2), bed(5.6, y, 4.1), table(3, y, 1, 0.9, 0.6), chair(3, y, 1.7, 1),
      bed(5.6, y, -3.9), cabinet(-1.55, y, -2.4, 0.45, 1.6), table(2.4, y, -4.7, 1.6, 0.7), chair(2.4, y, -4),
      rack(-3.3, y, -4.85, 1.4), block('cardboard', -2.45, y, -4.3, 0.5, 0.6, 0.6), cabinet(-4.4, y, 5, 1.6, 0.45, 1.2));
    b.roof('gable', up + 2.7);
    litter(b, 31, 40);
  },

  shop(b) {
    b.shell({
      mat: 'brick', floor: 'tile', front: [doorway(-3.6), win(-0.6, 2.4), broken(3, 2.4)],
      back: [doorway(3.6, { swing: -1 })], left: [boarded(0)], right: [win(0)], // задняя дверь — наружу
    });
    b.inner('x', -1.8, -5.3, 5.3, [doorway(3.4)], { swing: 1 });
    // Торговый зал: прилавок и стеллажи; сзади подсобка.
    b.add(counter(-3.6, 0.9, 2.4), stool(-4.4, -0.2), rack(0.2, F, 0.6, 2.6), rack(3.4, F, 0.6, 2.2), rack(1, F, -1.35, 1.6),
      block('white', -4.9, F, -1.2, 0.6, 1.9, 0.8), rack(-3.4, F, -3.5, 3), crate(-0.6, -3.3), crate(0.4, -3.4, 0.6));
    b.roof('flat', 2.9);
    b.parts.push(part('red', 0, 2.3, 4.12, 6, 0.55, 0.12)); // вывеска
    litter(b, 41, 30);
  },

  /** Заправка: навес с колонками перед конторой. */
  gasStation(b) {
    const back = -2.2; // контора занимает заднюю часть участка
    b.walls('x', back, -6, 2, 0, 2.9, [doorway(-4), win(-1, 2.2)], 'trim', -1);
    b.walls('x', -5.9, -6, 2, 0, 2.9, [doorway(0.6)], 'trim', 1);
    b.walls('z', -5.9, -5.8, -2.3, 0, 2.9, [win(-4)], 'trim', 1);
    b.walls('z', 1.9, -5.8, -2.3, 0, 2.9, [broken(-4)], 'trim', -1);
    b.parts.push(slab('tile', -5.8, 1.8, -0.2, F, -5.8, -2.3), slab('roof', -6.3, 2.3, 2.9, 3.06, -6.3, -1.8));
    b.add(counter(-1.4, -3.6, 1.8), stool(-1.4, -4.4), rack(-5.5, F, -4, 1.8, 'z'), crate(-4.6, -5.3, 0.6), cabinet(-3.4, F, -5.5, 1.2, 0.45, 1.4));
    // Навес и колонки.
    for (const x of [-4.5, 3.5]) b.parts.push(part('metal', x, 0, 2.6, 0.25, 3.4, 0.25));
    b.parts.push(slab('trim', -6, 5, 3.4, 3.62, 0.4, 4.8), slab('red', -6, 5, 3.66, 3.8, 0.35, 4.85),
      slab('concrete', -6, 5, -0.15, 0.02, 0.4, 4.8));
    for (const x of [-2, 1]) {
      b.add(item(box(x, 0, 2.6, 0.6, 1.5, 0.4), [
        part('red', x, 0, 2.6, 0.6, 1.3, 0.4), part('white', x, 1.3, 2.6, 0.66, 0.24, 0.46), part('black', x, 0.9, 2.82, 0.3, 0.2, 0.03),
      ]));
    }
    b.add(barrel(5.6, -3, 'metal'), barrel(5.7, -3.8, 'red'), block('metal', 5.2, F, -5, 2.6, 1.3, 1.2));
    litter(b, 51, 16);
  },

  warehouse(b) {
    b.shell({
      height: 4.2, mat: 'metal', floor: 'concrete', ceiling: null,
      front: [gate(-2.4, 3.6, { open: true }), doorway(4)], back: [doorway(-4), broken(3, 2)],
      left: [broken(-4, 2), boarded(4, 2)], right: [win(-4, 2), win(4, 2)],
    });
    // Ряды стеллажей, контора в углу.
    for (const x of [-4.6, -1.4]) for (const z of [-4.6, 0]) b.add(rack(x, F, z, 3.6, 'z'));
    b.add(rack(6.45, F, -5.5, 4, 'z'), rack(6.45, F, -0.5, 4, 'z'));
    b.inner('x', 4.4, 1.6, 6.8, [doorway(2.8)], { swing: 1 });
    b.inner('z', 1.6, 4.5, 8.8, [win(6.6)]);
    b.add(table(5.6, F, 6.8, 0.8, 1.6), chair(4.8, F, 6.8), cabinet(6.55, F, 8, 0.45, 1.2), crate(2, -7.6, 1.2), crate(3.4, -7.8, 0.9),
      crate(2.2, -6.2, 0.7), barrel(5.8, -8), barrel(5, -8.1, 'metal'), crate(2.4, 2, 1));
    b.roof('flat', 4.2);
    litter(b, 61, 36);
  },

  oldGarage(b) {
    b.shell({ mat: 'concrete', floor: 'concrete', front: [gate(-0.8)], back: [broken(1)], left: [], right: [doorway(1)] });
    b.add(bench(-1, -3.45, 2.6), rack(-3.05, F, -0.5, 2.6, 'z'), barrel(2.8, -3.4), crate(2.8, -2.4, 0.6),
      block('black', -2.8, F, 2.8, 0.7, 0.5, 0.7), block('metal', 2.6, F, 3.3, 0.9, 0.8, 0.6));
    b.roof('flat', 2.9);
    litter(b, 71, 14);
  },

  shed(b, variant) {
    b.shell({
      height: 2.6, mat: 'darkwood', floor: 'wood', ceiling: null,
      front: [doorway(-0.6)], back: variant ? [hole(1.2, 1)] : [], left: [broken(0, 0.9)], right: [],
    });
    b.add(bench(0.9, -1.35, 1.6), rack(2.05, F, 0.2, 1.8, 'z'), crate(-1.9, -1.3, 0.6));
    b.roof('flat', 2.6);
    litter(b, 81 + variant, 8);
  },

  barn(b) {
    b.shell({
      height: 4.4, mat: 'red', floor: 'wood', ceiling: null,
      front: [gate(0, 3.6, { open: true })], back: [doorway(0), hole(-3.6, 1.6)],
      left: [win(-3.5), boarded(3.5)], right: [broken(-3.5), win(3.5)],
    });
    // Стойла слева, сено справа.
    for (const z of [-3.6, -0.6, 2.4]) b.parts.push(slab('darkwood', -5.3, -2.4, F, 1.3, z - 0.06, z + 0.06));
    for (const [x, z, l] of [[4, -5.8, 0], [4, -4.9, 0], [4, -5.35, 0.6], [2.7, -5.8, 0], [4.4, -3.4, 0], [4.4, 5.6, 0]]) b.add(hay(x, z, l));
    b.add(barrel(4.8, 1.4, 'metal'), crate(4.6, 2.6), table(-4.6, F, 5.6, 1.2, 0.7), rack(5.05, F, -0.6, 2.4, 'z'));
    b.roof('gable', 4.4, { missing: -1 });
    litter(b, 91, 30);
  },

  workshop(b) {
    b.shell({
      mat: 'brick', floor: 'concrete', front: [gate(-2.6), doorway(2.6)], back: [win(-2.5, 2), boarded(2.5)],
      left: [win(0)], right: [broken(-1)],
    });
    b.inner('z', 1.4, -4.3, 4.3, [doorway(1.6)], { swing: 1 });
    b.add(bench(-3.4, -3.9, 2.8), bench(-0.4, -3.9, 2), rack(-5.05, F, -1.2, 2.8, 'z'), block('metal', -1, F, -1, 1, 1.1, 0.7),
      barrel(0.8, 0.2), crate(-4.6, 2.4), block('black', 0.7, F, 3.6, 0.9, 0.4, 0.9),
      rack(5.05, F, -1.6, 3.4, 'z'), table(3.6, F, -3.8, 1.6, 0.7), chair(3.6, F, -3, 1), cabinet(2, F, -3.9, 0.8, 0.5));
    b.roof('flat', 2.9);
    litter(b, 101, 24);
  },

  /** Хижина лесника: общая комната и спальня, крыльцо. */
  ranger(b) {
    b.shell({
      mat: 'wood', front: [doorway(-1.6), win(1.8, 1.6), win(-3.4, 0.9)], back: [win(-2), boarded(2.4)],
      left: [win(0)], right: [win(-1.8)],
    });
    b.inner('z', 1.2, -3.8, 3.8, [doorway(0.6)], { mat: 'wood', swing: 1 });
    b.add(table(-2.4, F, -1.8, 1.6, 0.9), chair(-2.4, F, -2.6), chair(-2.4, F, -1, 1), stove(-0.2, -3.4), cabinet(-4.05, F, 2.2, 0.45, 1.4),
      cabinet(-4.05, F, -2.6, 0.45, 1.2, 1), bed(3.4, F, -2.2, 1.2), rack(4.05, F, 1.6, 2, 'z'), table(2.2, F, -3.35, 0.9, 0.6), rug('fabric', -1.6, F, 0.8, 2.4, 1.6));
    b.parts.push(slab('wood', -4.5, 4.5, -0.15, F, 4, 5.4), slab('roof', -4.8, 4.8, 2.7, 2.84, 4, 5.6));
    for (const x of [-4.4, 4.4]) b.parts.push(part('darkwood', x, F, 5.3, 0.14, 2.65, 0.14));
    b.roof('gable', 2.9);
    litter(b, 111, 10);
  },

  /** Административное здание: коридор вдоль фасада и кабинеты. */
  admin(b) {
    b.shell({
      mat: 'concrete', floor: 'tile', front: [doorway(0), win(-6, 1.6), win(-3, 1.6), broken(3, 1.6), boarded(6, 1.6)],
      back: [win(-5.4, 1.4), win(0, 1.4), broken(5.4, 1.4)], left: [doorway(2.6)], right: [win(2.6)],
    });
    b.inner('x', 0.6, -7.8, 7.8, [doorway(-5.2), doorway(0), doorway(5.2)], { swing: -1 });
    b.inner('z', -2.7, -4.8, 0.5);
    b.inner('z', 2.7, -4.8, 0.5);
    for (const x of [-5.2, 0, 5.2]) {
      b.add(table(x + 0.4, F, -3.3, 1.5, 0.75), chair(x + 0.4, F, -4), cabinet(x - 1.9, F, -4.4, 0.9, 0.45, 1.7), chair(x + 0.4, F, -2.5, 1));
    }
    b.add(rack(-1.8, F, -2, 2, 'z'), rack(7.45, F, -2.2, 3.2, 'z'), counter(3.8, 3.2, 2), stool(3.8, 4.1), sofa(-4.4, F, 4.2, 2), cabinet(7.5, F, 1.5, 0.45, 1.2));
    b.roof('flat', 2.9);
    litter(b, 121, 44);
  },

  /** Промышленный корпус: цех с баками и станками, труба. */
  industrial(b) {
    b.shell({
      height: 5, mat: 'concrete', floor: 'concrete', ceiling: null,
      front: [gate(-4, 3.8, { open: true }), doorway(3)], back: [doorway(5), broken(-2, 2.4), hole(1.6, 1.8)],
      left: [broken(-2.5, 2), win(2.5, 2)], right: [boarded(-2.5, 2), win(2.5, 2)],
    });
    for (const x of [-4.6, -1.8]) {
      b.add(item(box(x, F, -3.8, 2, 2.6, 2), [
        part('metal', x, F, -3.8, 2, 2.4, 2), part('red', x, F + 2.4, -3.8, 1.4, 0.2, 1.4),
      ]));
    }
    for (const [x, z] of [[-4.4, 0.6], [-1, 0.6], [2.4, -1.2]]) {
      b.add(block('metal', x, F, z, 1.8, 1, 1, [part('black', x, F + 1, z, 1.2, 0.35, 0.6), part('yellow', x - 0.7, F + 1, z + 0.35, 0.18, 0.18, 0.18)]));
    }
    b.inner('z', 4.6, -6.3, 1, [doorway(-1.4)], { swing: 1 });
    b.inner('x', 1.1, 4.5, 7.8, [win(6.2)]);
    b.add(table(6.6, F, -3, 0.8, 1.6), chair(5.8, F, -3), cabinet(7.5, F, -5, 0.45, 1.6), rack(2.4, F, -5.95, 3, 'x'),
      barrel(6.8, 4.8), barrel(6, 5.3, 'metal'), crate(1, 4.8, 1.1), crate(-7, 4.4, 0.9));
    b.roof('flat', 5);
    b.parts.push(part('brick', 9, 0, -4, 1.4, 11, 1.4), part('black', 9, 11, -4, 1.1, 0.3, 1.1));
    litter(b, 131, 40);
  },

  /** Насосная будка с баком снаружи. */
  utility(b) {
    b.shell({ height: 2.6, mat: 'brick', floor: 'concrete', front: [doorway(-1.2)], back: [], left: [broken(0, 0.9)], right: [] });
    for (const z of [-1.2, 0.2]) b.add(block('metal', 1.6, F, z, 1.4, 0.8, 0.8, [part('black', 1.6, F + 0.8, z, 0.5, 0.4, 0.5)]));
    b.add(cabinet(-2.55, F, -1.2, 0.45, 1.2), crate(-0.4, -1.9, 0.5));
    b.roof('flat', 2.6);
    b.parts.push(part('metal', 4.4, 0, 0, 2, 2.2, 2), part('red', 4.4, 2.2, 0, 2.2, 0.12, 2.2), part('metal', 3.2, 0.5, 0, 0.4, 0.18, 0.18));
    litter(b, 141, 6);
  },
};

// ——— Перенос на участки ———

function place(site, y, x, z) {
  const [dx, dz] = turn(site.rot, x, z);
  return [site.x + dx, y, site.z + dz];
}

function moveBox(site, base, source) {
  const [ax, , az] = place(site, 0, source.min.x, source.min.z);
  const [bx, , bz] = place(site, 0, source.max.x, source.max.z);
  return {
    ...source,
    min: { x: Math.min(ax, bx), y: source.min.y + base, z: Math.min(az, bz) },
    max: { x: Math.max(ax, bx), y: source.max.y + base, z: Math.max(az, bz) },
  };
}

/** Дверь после поворота: стена может пойти вдоль другой оси, а «внутрь» — сменить знак. */
function moveDoor(site, base, door, id) {
  const alongX = door.axis === 'x';
  const [x, , z] = place(site, 0, alongX ? door.at : door.fixed, alongX ? door.fixed : door.at);
  const [nx, nz] = turn(site.rot, alongX ? 0 : door.swing, alongX ? door.swing : 0);
  const axis = nx === 0 ? 'x' : 'z';
  return {
    ...door, id, axis, at: axis === 'x' ? x : z, fixed: axis === 'x' ? z : x,
    swing: axis === 'x' ? nz : nx, y: door.y + base, outer: true,
  };
}

const counts = {};
export const BUILDINGS = SITES.map((site) => {
  const variant = (counts[site.type] = (counts[site.type] ?? -1) + 1);
  const b = draft(site.w, site.d);
  PLANS[site.type](b, variant);
  const base = PADS.get(site.id);
  return {
    id: site.id, type: site.type, x: site.x, z: site.z, y: base, rot: site.rot,
    parts: b.parts.map((p) => moveBox(site, base, p)),
    furniture: b.furniture.map((f) => ({
      tag: f.tag, coll: f.coll && moveBox(site, base, f.coll), parts: f.parts.map((p) => moveBox(site, base, p)),
    })),
    doors: b.doors.map((door, i) => moveDoor(site, base, door, `${site.id}:${i}`)),
    roofs: b.roofs,
  };
});

export const OUTER_DOORS = BUILDINGS.flatMap((b) => b.doors);

// Коробок тысячи: раскладываем по клеткам и берём только соседние.
const GRID = 16;
const cells = new Map();
const keyOf = (i, j) => (i + 512) * 4096 + (j + 512);
for (const building of BUILDINGS) {
  const solids = [...building.parts, ...building.furniture.map((f) => f.coll).filter(Boolean)];
  for (const s of solids) {
    for (let i = Math.floor(s.min.x / GRID); i <= Math.floor(s.max.x / GRID); i++) {
      for (let j = Math.floor(s.min.z / GRID); j <= Math.floor(s.max.z / GRID); j++) {
        const key = keyOf(i, j);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(s);
      }
    }
  }
}

export function buildingBoxes(minX, minZ, maxX, maxZ) {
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
