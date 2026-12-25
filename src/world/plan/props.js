// Мебель и разбросанные вещи внутри дома.
import { box } from '../../player/collision.js';
import { createRandom } from './random.js';

const solid = (material, x, y, z, w, h, d) => ({ material, ...box(x, y, z, w, h, d) });

/** Мебель из деталей: coll — одна коробка столкновения, parts — что рисуем. */
function table(x, y, z, w = 1.5, d = 0.9) {
  const parts = [solid('wood', x, y + 0.72, z, w, 0.08, d)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(solid('wood', x + sx * (w / 2 - 0.08), y, z + sz * (d / 2 - 0.08), 0.08, 0.72, 0.08));
  }
  return { coll: box(x, y, z, w, 0.8, d), parts };
}

function chair(x, y, z) {
  const parts = [
    solid('wood', x, y + 0.42, z, 0.46, 0.06, 0.46),
    solid('wood', x, y + 0.48, z - 0.2, 0.46, 0.5, 0.05),
  ];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(solid('wood', x + sx * 0.19, y, z + sz * 0.19, 0.05, 0.42, 0.05));
  }
  return { coll: box(x, y, z, 0.46, 0.55, 0.46), parts };
}

function cabinet(x, y, z, w, d) {
  const h = 1.9;
  return {
    coll: box(x, y, z, w, h, d),
    parts: [solid('darkwood', x, y, z, w, h, d), solid('wood', x, y + h, z, w + 0.08, 0.06, d + 0.08)],
  };
}

function bed(x, y, z) {
  return {
    coll: box(x, y, z, 1.1, 0.6, 2.1),
    parts: [
      solid('metal', x, y + 0.2, z, 1.1, 0.12, 1.98),
      solid('cloth', x, y + 0.32, z + 0.1, 1, 0.18, 1.8),
      solid('metal', x, y, z - 1.02, 1.1, 0.95, 0.06),
      solid('metal', x, y, z + 1.02, 1.1, 0.6, 0.06),
    ],
  };
}

export const FURNITURE = [
  table(-3.6, 0, -9.8), chair(-3.6, 0, -9), chair(-4.9, 0, -10),
  cabinet(3.8, 0, -12.6, 1.6, 0.5), table(4.4, 0, -9.4, 1.1, 0.8),
  bed(5.1, 0, -16.5), cabinet(1.75, 0, -17.2, 0.5, 1.1), chair(3.2, 0, -14),
  cabinet(-2, 0, -17.55, 1.2, 0.5),
  bed(5.1, 3.1, -16.3), table(3.5, 3.1, -9.4), chair(3.5, 3.1, -10.4),
  cabinet(-1.5, 3.1, -17.55, 1.6, 0.5), table(-2.5, 3.1, -10, 1.2, 0.7),
];

function debris() {
  const rnd = createRandom(77);
  const items = [];
  for (let i = 0; i < 90; i++) {
    const y = i % 3 === 0 ? 3.11 : 0.015;
    const x = rnd(y > 1 ? -3.8 : -3.9, 5.6);
    const z = rnd(-17.6, -8.4);
    const paper = rnd() > 0.55;
    items.push(solid(paper ? 'paper' : 'darkwood', x, y, z,
      rnd(0.12, 0.35), paper ? 0.008 : rnd(0.02, 0.07), rnd(0.08, 0.3)));
  }
  return items;
}

export const DEBRIS = debris();
