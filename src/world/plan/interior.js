// Убранство дома: только то, что видно. Без столкновений, поэтому ходить и монстру не мешает.
import { part, slab } from './parts.js';

const U = 3.2;

/** Шторы и карниз. wallAt — внутренняя грань стены, inward — куда смотрит комната. */
function curtains(axis, wallAt, inward, at, width, base, cloth = 'red') {
  const put = (material, u, y, w, h, out, depth) => {
    const across = wallAt + inward * out;
    return axis === 'x' ? part(material, u, base + y, across, w, h, depth) : part(material, across, base + y, u, depth, h, w);
  };
  const half = width / 2;
  return [
    put('metal', at, 2.42, width + 0.6, 0.04, 0.09, 0.04),
    ...[-1, 1].flatMap((s) => [
      put(cloth, at + s * (half + 0.08), 0.8, 0.24, 1.62, 0.05, 0.06),
      put(cloth, at + s * (half + 0.17), 0.82, 0.1, 1.58, 0.1, 0.05),
    ]),
  ];
}

/** Картина на стене: рама и холст с пейзажем. */
function picture(axis, wallAt, inward, at, y, w = 0.8, h = 0.55) {
  const put = (material, u, v, pw, ph, out, depth) => {
    const across = wallAt + inward * out;
    return axis === 'x' ? part(material, u, v, across, pw, ph, depth) : part(material, across, v, u, depth, ph, pw);
  };
  return [
    put('darkwood', at, y, w, h, 0.015, 0.03),
    put('paper', at, y + 0.05, w - 0.1, h - 0.1, 0.035, 0.01),
    put('fabric', at - w * 0.12, y + 0.07, w * 0.4, h * 0.28, 0.044, 0.008),
    put('black', at + w * 0.16, y + 0.06, w * 0.34, h * 0.2, 0.046, 0.008),
  ];
}

const books = (x, y, z, count) => Array.from({ length: count }, (_, i) =>
  part(['red', 'fabric', 'paper', 'black'][i % 4], x, y, z + i * 0.075, 0.2, 0.22 + (i % 3) * 0.03, 0.06));

export const INTERIOR = [
  // Шторы: гостиная, кухня, спальни.
  ...curtains('x', -8.25, -1, -6, 1.6, 0), ...curtains('x', -8.25, -1, -3.4, 1.6, 0),
  ...curtains('x', -8.25, -1, 3.4, 1.6, 0, 'cloth'), ...curtains('x', -8.25, -1, 6, 1.6, 0, 'cloth'),
  ...curtains('x', -8.25, -1, -5.5, 1.6, U, 'fabric'), ...curtains('x', -8.25, -1, -3, 1.6, U, 'fabric'),
  ...curtains('x', -8.25, -1, 3, 1.6, U), ...curtains('x', -8.25, -1, 5.5, 1.6, U),
  ...curtains('z', 7.75, -1, -10.5, 1.6, U),
  // Балки под потолком гостиной и спальни.
  ...[-10, -13.9].flatMap((z) => [
    slab('darkwood', -7.73, -1.62, 2.86, 2.995, z - 0.08, z + 0.08),
    slab('darkwood', -7.73, -1.62, 5.86, 5.995, z - 0.08, z + 0.08),
  ]),
  // Картины.
  ...picture('z', -1.6, -1, -9.5, 1.45), ...picture('z', -1.6, -1, -13.6, 1.5, 0.6, 0.7),
  ...picture('z', -1.4, 1, -9.4, 1.5, 0.6, 0.45), ...picture('z', 1.4, -1, -13, 1.5, 0.7, 0.5),
  ...picture('z', -7.15, 1, -11.5, 2.05, 1, 0.65), // над камином
  ...picture('z', 1.6, 1, -9.2, U + 1.5), ...picture('z', -1.4, 1, -9.5, U + 1.5, 0.7, 0.5),
  // Каминная полка: свечи и книги.
  ...[-12.6, -12.35].flatMap((z, i) => [
    part('paper', -7, 1.72, z, 0.07, 0.2 - i * 0.05, 0.07),
    part('yellow', -7, 1.92 - i * 0.05, z, 0.02, 0.04, 0.02),
  ]),
  ...books(-7, 1.72, -10.65, 6),
  // Кухня: навесные шкафы, вытяжка, полка с банками.
  slab('wood', 3.75, 5.4, 1.55, 2.25, -12.9, -12.55),
  ...[4.16, 4.99].map((x) => part('darkwood', x, 1.6, -12.545, 0.76, 0.6, 0.01)),
  ...[4.46, 4.69].map((x) => part('metal', x, 1.68, -12.53, 0.03, 0.18, 0.025)),
  slab('metal', 2.82, 3.58, 1.62, 1.78, -12.9, -12.4),
  slab('metal', 3.05, 3.35, 1.78, 2.95, -12.9, -12.65),
  // Полка с банками — правее двери на склад, а не поперёк неё.
  slab('darkwood', 6.9, 7.72, 1.6, 1.64, -12.9, -12.7),
  ...[7.0, 7.21, 7.42, 7.62].map((x, i) => part(['glass', 'red', 'yellow', 'paper'][i], x, 1.64, -12.8, 0.13, 0.2, 0.13)),
  // Обеденный стол накрыт.
  ...[4.5, 5.5].flatMap((x) => [
    part('white', x, 0.812, -9.8, 0.26, 0.014, 0.26),
    part('metal', x + 0.2, 0.812, -9.8, 0.025, 0.008, 0.2),
  ]),
  part('glass', 5, 0.812, -9.8, 0.11, 0.24, 0.11),
  // Санузел: полотенце на крючке.
  slab('metal', 1.6, 1.66, 1.5, 1.54, -14.95, -14.45),
  slab('cloth', 1.64, 1.68, 0.9, 1.52, -14.9, -14.5),
  // Крыльцо: коврик и ящики с сухими цветами.
  slab('red', -0.7, 0.7, 0.1, 0.116, -7.9, -7.35),
  ...[-2.7, 2.7].flatMap((x) => [
    part('darkwood', x, 0.1, -7.72, 1, 0.24, 0.26),
    ...[-0.35, -0.12, 0.1, 0.33].map((dx, i) => part(i % 2 ? 'cardboard' : 'fabric', x + dx, 0.34, -7.72, 0.14, 0.12 + (i % 3) * 0.06, 0.14)),
  ]),
];
