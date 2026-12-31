// Лампы дома — единственный список. Из него строятся и плафоны, и свет, и пятна на полу,
// поэтому свет не может оказаться там, где лампы нет.
import { part } from './parts.js';

const WARM = 0xffc27a;
const SOFT = 0xffd9a8;
const COLD = 0xdfe8ff;

// Этажи: -1 подвал, 0 первый, 1 второй. floor — уровень пола, ceil — низ потолка.
const LEVELS = { '-1': { floor: -3, ceil: -0.2 }, 0: { floor: 0.018, ceil: 3 }, 1: { floor: 3.2, ceil: 6 } };

/** area — комната [x0, x1, z0, z1]; pool — где на полу может лежать пятно (без проёмов лестниц). */
const lamp = (id, level, x, z, area, power, color, extra = {}) => ({
  id, level, x, z, area, pool: area, power, color, kind: 'ceiling',
  floor: LEVELS[level].floor, ceil: LEVELS[level].ceil, ...extra,
});

const LIVING = [-7.75, -1.6, -15, -8.25];
const HALL = [-7.75, -1.6, -19.75, -15];
const CORRIDOR = [-1.4, 1.4, -19.75, -8.25];

export const HOUSE_LAMPS = [
  lamp('living', 0, -4.7, -12, LIVING, 9, WARM),
  lamp('hall', 0, -4.6, -17.6, HALL, 7, WARM, { pool: [-7.75, -1.6, -18.6, -16.65] }),
  lamp('corridor', 0, 0, -11, CORRIDOR, 7, SOFT),
  lamp('kitchen', 0, 4.7, -10.6, [1.6, 7.75, -13, -8.25], 9, SOFT),
  lamp('storage', 0, 6.2, -16.4, [4.6, 7.75, -19.75, -13.1], 7, WARM),
  lamp('bath', 0, 3, -16.6, [1.6, 4.4, -19.75, -13.1], 6, COLD),
  // Два бра в дальней части коридора.
  lamp('sconceL', 0, -1.34, -14.5, CORRIDOR, 3, WARM, { kind: 'wall', side: 1, y: 2.05 }),
  lamp('sconceR', 0, 1.34, -14.5, CORRIDOR, 3, WARM, { kind: 'wall', side: -1, y: 2.05 }),
  lamp('bedroom1', 1, -4.7, -12, LIVING, 9, WARM),
  lamp('landing', 1, -4.6, -16.8, HALL, 7, WARM, { pool: [-7.75, -1.6, -18.5, -15] }),
  lamp('upCorridor', 1, 0, -12.5, CORRIDOR, 8, SOFT),
  lamp('bedroom2', 1, 4.7, -11, [1.6, 7.75, -14, -8.25], 9, SOFT),
  lamp('bedroom3', 1, 4.7, -17, [1.6, 7.75, -19.75, -14], 9, WARM),
  lamp('cellarWest', -1, -3.8, -13, [-7.75, -0.1, -19.75, -8.25], 10, COLD, { pool: [-7.75, -0.1, -15, -8.25] }),
  lamp('cellarEast', -1, 3.8, -13, [0.1, 7.75, -19.75, -8.25], 10, COLD),
  lamp('porch', 0, 0, -6.8, [-4, 4, -8, -5.6], 6, WARM, { floor: 0.1, ceil: 2.75 }),
  lamp('garage', 0, 11.25, -13, [8.7, 13.8, -16.8, -9.2], 10, COLD, { floor: 0.014 }),
];

/** Откуда светит: чуть ниже плафона (или перед бра), чтобы освещался и потолок. */
export function lightPoint(l) {
  return l.kind === 'wall' ? { x: l.x + l.side * 0.18, y: l.y + 0.1, z: l.z } : { x: l.x, y: l.ceil - 0.36, z: l.z };
}

/** Где сам рассеиватель: тут рисуем ореол. */
export function bulbPoint(l) {
  return l.kind === 'wall' ? { x: l.x + l.side * 0.07, y: l.y + 0.11, z: l.z } : { x: l.x, y: l.ceil - 0.17, z: l.z };
}

/** Плафоны из брусков. */
export function lampFixtures() {
  return HOUSE_LAMPS.flatMap((l) => {
    if (l.kind === 'wall') {
      return [
        part('darkwood', l.x, l.y - 0.04, l.z, 0.12, 0.34, 0.2),
        part('lamp', l.x + l.side * 0.07, l.y, l.z, 0.09, 0.23, 0.15),
      ];
    }
    return [
      part('darkwood', l.x, l.ceil - 0.05, l.z, 0.3, 0.05, 0.3),
      part('metal', l.x, l.ceil - 0.11, l.z, 0.07, 0.06, 0.07),
      part('lamp', l.x, l.ceil - 0.23, l.z, 0.38, 0.12, 0.38),
      part('darkwood', l.x, l.ceil - 0.245, l.z, 0.44, 0.025, 0.44),
    ];
  });
}

const levelOf = (y) => (y < -0.3 ? -1 : y < 3.3 ? 0 : 1);

const inArea = ([x0, x1, z0, z1], p) => p.x >= x0 - 0.2 && p.x <= x1 + 0.2 && p.z >= z0 - 0.2 && p.z <= z1 + 0.2;

/** Чем меньше, тем нужнее свет: своя комната, потом свой этаж, потом расстояние. */
function need(l, eye) {
  let score = Math.hypot(eye.x - l.x, eye.z - l.z);
  if (l.level !== levelOf(eye.y)) score += 100;
  else if (!inArea(l.area, eye)) score += 4;
  return score;
}

/**
 * Настоящих источников мало (по качеству), поэтому они переходят от лампы к лампе плавно:
 * ненужный гаснет и только потом загорается у новой. slots: [{ lamp, level 0..1 }].
 */
export function assignLights(slots, eye, dt) {
  const score = new Map(HOUSE_LAMPS.map((l) => [l, need(l, eye)]));
  // Уже горящая лампа чуть предпочтительнее: не мигаем на пороге.
  for (const s of slots) if (s.lamp) score.set(s.lamp, score.get(s.lamp) - 0.8);
  const wanted = [...HOUSE_LAMPS].sort((a, b) => score.get(a) - score.get(b)).slice(0, slots.length);
  const step = dt / 0.2;
  for (const s of slots) {
    if (s.lamp && !wanted.includes(s.lamp)) {
      s.level = Math.max(0, s.level - step);
      if (s.level === 0) s.lamp = null;
    }
  }
  for (const next of wanted) {
    if (slots.some((s) => s.lamp === next)) continue;
    const free = slots.find((s) => !s.lamp);
    if (!free) break;
    free.lamp = next;
    free.level = 0;
  }
  for (const s of slots) if (s.lamp && wanted.includes(s.lamp)) s.level = Math.min(1, s.level + step);
  return slots;
}
