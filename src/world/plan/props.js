// Мебель и вещи. coll — коробка столкновения (null у ковров), parts — что рисуем.
import { box } from '../../player/collision.js';
import { lampFixtures } from './houselights.js';
import { part } from './parts.js';
import { createRandom } from './random.js';

const solid = part;
/** tag — что это за мебель: по нему раскладываются припасы. */
export const item = (coll, parts, tag) => ({ coll, parts, ...(tag ? { tag } : {}) });
const legs = (x, y, z, w, d, h, t = 0.08) => [-1, 1].flatMap((sx) => [-1, 1].map((sz) =>
  solid('darkwood', x + sx * (w / 2 - t), y, z + sz * (d / 2 - t), t, h, t)));

export function table(x, y, z, w = 1.5, d = 0.9, h = 0.72) {
  return item(box(x, y, z, w, h + 0.08, d), [solid('wood', x, y + h, z, w, 0.08, d), ...legs(x, y, z, w, d, h)], 'table');
}

export function chair(x, y, z, back = -1) {
  return item(box(x, y, z, 0.46, 0.55, 0.46), [
    solid('wood', x, y + 0.42, z, 0.46, 0.06, 0.46),
    solid('wood', x, y + 0.48, z + back * 0.2, 0.46, 0.5, 0.05),
    ...legs(x, y, z, 0.46, 0.46, 0.42, 0.05),
  ]);
}

export function cabinet(x, y, z, w, d, h = 1.9) {
  return item(box(x, y, z, w, h, d), [
    solid('darkwood', x, y, z, w, h, d),
    solid('wood', x, y + h, z, w + 0.06, 0.06, d + 0.06),
  ], 'cabinet');
}

export function bed(x, y, z, w = 1.3) {
  return item(box(x, y, z, w, 0.65, 2.1), [
    solid('darkwood', x, y + 0.15, z, w, 0.22, 2.1),
    solid('cloth', x, y + 0.37, z + 0.12, w - 0.1, 0.18, 1.82),
    solid('paper', x, y + 0.55, z - 0.7, w - 0.3, 0.1, 0.34),
    solid('darkwood', x, y, z - 1.08, w, 1.05, 0.06),
    solid('darkwood', x, y, z + 1.08, w, 0.7, 0.06),
  ]);
}

/** Диван: спинка со стороны +z. */
export function sofa(x, y, z, w = 2.4) {
  return item(box(x, y, z, w, 0.9, 0.95), [
    solid('fabric', x, y + 0.08, z - 0.1, w - 0.36, 0.34, 0.7),
    solid('fabric', x, y + 0.08, z + 0.36, w - 0.36, 0.82, 0.22),
    solid('fabric', x - w / 2 + 0.09, y + 0.08, z, 0.18, 0.56, 0.95),
    solid('fabric', x + w / 2 - 0.09, y + 0.08, z, 0.18, 0.56, 0.95),
    ...legs(x, y, z, w, 0.9, 0.08),
  ]);
}

/** Стеллаж с коробками. along — вдоль какой оси тянется. */
export function rack(x, y, z, length, along = 'x') {
  const w = along === 'x' ? length : 0.55;
  const d = along === 'x' ? 0.55 : length;
  const parts = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(solid('metal', x + sx * (w / 2 - 0.03), y, z + sz * (d / 2 - 0.03), 0.05, 2, 0.05));
  }
  const rnd = createRandom(Math.round(x * 31 + z * 7 + y));
  for (const h of [0.15, 0.75, 1.35, 1.95]) {
    parts.push(solid('metal', x, y + h, z, w - 0.02, 0.04, d - 0.02));
    if (h > 1.9) continue;
    for (let off = -length / 2 + 0.3; off < length / 2 - 0.2; off += 0.55) {
      if (rnd() < 0.3) continue;
      parts.push(solid(rnd() > 0.5 ? 'cardboard' : 'darkwood',
        along === 'x' ? x + off : x, y + h + 0.04, along === 'x' ? z : z + off,
        0.38, rnd(0.18, 0.45), 0.38));
    }
  }
  return item(box(x, y, z, w, 2, d), parts, 'rack');
}

export const block = (material, x, y, z, w, h, d, extra = []) =>
  item(box(x, y, z, w, h, d), [solid(material, x, y, z, w, h, d), ...extra]);

export const rug = (material, x, y, z, w, d) => item(null, [solid(material, x, y, z, w, 0.006, d)]);

const F = 0.012;
const U = 3.2;
const B = -3;

export const FURNITURE = [
  // Гостиная: диваны перед камином.
  sofa(-4.4, F, -9.3), cabinet(-2.1, F, -14, 0.5, 1.6, 2.1), table(-5, F, -11.5, 0.8, 1.3, 0.38),
  rug('red', -5.1, F, -11.5, 2.6, 2.6), cabinet(-4.4, F, -14.6, 2, 0.45, 0.6),
  block('darkwood', -7.3, F, -13.35, 0.7, 0.45, 0.6), // ящик для дров
  // Коридор.
  cabinet(1.15, F, -13.6, 0.4, 1.1, 0.9), rug('red', 0, F, -13.5, 1.3, 6),
  // Кухня: гарнитур, плита, холодильник, обеденный стол.
  block('wood', 4.5, F, -12.55, 1.8, 0.9, 0.65, [solid('metal', 4.5, F + 0.9, -12.55, 1.8, 0.05, 0.7)]),
  block('metal', 3.2, F, -12.55, 0.8, 0.95, 0.65, [solid('black', 3.2, F + 0.95, -12.55, 0.6, 0.02, 0.45)]),
  block('white', 2.2, F, -12.45, 0.75, 1.85, 0.75, [solid('metal', 2.45, F + 0.8, -12.05, 0.05, 0.6, 0.04)]),
  table(5, F, -9.8, 1.8, 0.95), chair(4.5, F, -10.6), chair(5.5, F, -10.6), chair(4.5, F, -9, 1), chair(5.5, F, -9, 1),
  // Склад.
  rack(7.4, F, -17, 3.4, 'z'), rack(5.6, F, -19.45, 1.9), block('cardboard', 5, F, -15.6, 0.7, 0.55, 0.7),
  // Санузел.
  block('white', 3.9, F, -18.9, 0.9, 0.55, 1.6, [solid('metal', 3.9, F + 0.55, -19.55, 0.08, 0.25, 0.08)]),
  block('white', 2.1, F, -19.2, 0.45, 0.45, 0.65, [solid('white', 2.1, F + 0.45, -19.45, 0.5, 0.5, 0.18)]),
  block('white', 4.1, F, -14.2, 0.5, 0.85, 0.8, [solid('glass', 4.29, F + 1.15, -14.2, 0.04, 0.8, 0.6)]),
  // Спальня 1.
  bed(-6.7, U, -13.5, 1.7), cabinet(-2, U, -14, 0.5, 1.5), table(-7.2, U, -9.2, 0.8, 1.3), chair(-6.4, U, -9.2),
  rug('red', -5, U, -11.5, 2.4, 2),
  // Спальня 2 и кабинет.
  bed(6.8, U, -12.6), cabinet(2.3, U, -8.7, 1.2, 0.55), table(6.8, U, -9, 1.2, 0.7), chair(6.8, U, -9.8),
  // Аккумулятор компьютера: корпус, тёмная панель под полосы заряда, клеммы и кабель к столу.
  block('metal', 5.7, U, -8.55, 0.5, 0.72, 0.34, [
    solid('black', 5.7, U + 0.08, -8.723, 0.38, 0.6, 0.008),
    solid('red', 5.6, U + 0.72, -8.55, 0.07, 0.05, 0.07),
    solid('black', 5.8, U + 0.72, -8.55, 0.07, 0.05, 0.07),
    solid('black', 6.1, U + 0.02, -8.55, 0.3, 0.025, 0.04),
  ]),
  bed(6.8, U, -18.4), rack(7.4, U, -15.2, 1.8, 'z'), table(3.6, U, -19.3, 1.6, 0.7), chair(3.6, U, -18.6, 1),
  // Площадка лестницы и коридор второго этажа.
  cabinet(-4.5, U, -15.45, 1.8, 0.45, 1.1), rug('red', 0, U, -13, 1.3, 7),
  // Подвал: техническая комната — аккумуляторы, щиток, верстак.
  ...[-12.4, -11.2, -10].map((z) => block('black', -7.4, B, z, 0.6, 1.3, 1, [
    solid('metal', -7.4, B + 1.3, z, 0.64, 0.06, 1.04),
    solid('metal', -7.09, B + 0.93, z, 0.02, 0.18, 0.46), // панель индикатора
  ])),
  block('metal', -5, B, -8.55, 1.2, 1.8, 0.5, [solid('yellow', -5, B + 1.3, -8.83, 0.3, 0.2, 0.02)]),
  table(-3.2, B, -19.3, 1.9, 0.75, 0.85), rack(-1.2, B, -9.8, 2.2, 'z'),
  // Подвал: хранилище ресурсов.
  rack(7.4, B, -12, 4, 'z'), rack(7.4, B, -17, 3.4, 'z'), rack(3.6, B, -19.45, 3.6),
  block('cardboard', 2.2, B, -9, 0.8, 0.7, 0.8), block('darkwood', 3.3, B, -9.1, 1, 0.9, 1),
  block('darkwood', 6, B, -15.5, 1.2, 0.8, 1.2),
  // Гараж: верстак и полки.
  table(10.6, F, -16.4, 2.4, 0.7, 0.85),
  // Тиски и молоток: по ним видно, что это верстак.
  item(null, [solid('metal', 11.4, 0.942, -16.3, 0.22, 0.16, 0.18), solid('black', 11.4, 1.1, -16.3, 0.05, 0.06, 0.3),
    solid('darkwood', 10.1, 0.945, -16.3, 0.32, 0.04, 0.05), solid('metal', 9.94, 0.95, -16.3, 0.08, 0.07, 0.14),
    solid('red', 10.8, 0.944, -16.55, 0.4, 0.18, 0.2)]), rack(13.5, F, -14.5, 3, 'z'), block('darkwood', 13.2, F, -10.2, 0.8, 0.8, 0.8),
  // Крыльцо и стол будущей зарядной станции фонариков.
  // Поленница во дворе.
  block('darkwood', -9.6, 0, -15.6, 0.8, 0.1, 1.3, [0, 1, 2].flatMap((row) =>
    [0, 1, 2, 3, 4].map((i) => solid('wood', -9.6, 0.1 + row * 0.2, -16.1 + i * 0.25,
      0.7 + i * 0.011 + row * 0.017, 0.18, 0.21)))),
  chair(-2.9, 0.1, -7.2), table(1.05, F, -18.7, 0.55, 1, 0.8),
];

/** Оборудование на стенах и потолке: щиток солнечных панелей и светильники. */
export const FIXTURES = [
  solid('metal', 7.4, 1.05, -7.92, 0.55, 0.7, 0.16),
  solid('yellow', 7.4, 1.45, -7.83, 0.14, 0.14, 0.02),
  solid('black', 1.05, 0.9, -18.7, 0.3, 0.07, 0.6),
  ...lampFixtures(),
];

function debris() {
  const rnd = createRandom(77);
  const items = [];
  for (let i = 0; i < 36; i++) {
    // Мелкий мусор только в подвале и на складе: дом теперь жилой.
    const cellar = i % 3 !== 0;
    items.push(solid(i % 2 ? 'paper' : 'darkwood',
      cellar ? rnd(1, 6.5) : rnd(4.8, 6.6), cellar ? B + 0.004 + i * 0.0001 : F + 0.004 + i * 0.0001,
      cellar ? rnd(-18.5, -10) : rnd(-18.5, -14), rnd(0.1, 0.3), 0.01 + i * 0.0003, rnd(0.08, 0.25)));
  }
  return items;
}

export const DEBRIS = debris();
