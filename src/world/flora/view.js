// Что из растительности показывать сейчас: ближнее подробно, дальнее упрощённо,
// за спиной и за горизонтом — ничего. Только расчёты, без Three.js.
import { BIG } from './models.js';
import { CELL, cellPlants, cellSolids } from './plan.js';

/** Ближе этого всё остаётся и за спиной: поворот не должен «проявлять» лес. */
const AROUND = 14;
/** Плоская мелочь на земле: на слабых телефонах не рисуется вовсе. */
const LITTER = new Set(['litter', 'moss', 'twigs', 'mushroom', 'flowers']);
const BLADES = new Set(['grass', 'tallGrass', 'dryGrass', 'flowers', 'litter', 'twigs', 'moss']);

/**
 * eye: {x, z}; dir: {x, z} — куда смотрит камера (по горизонтали), null — во все стороны.
 * cone — косинус половины угла обзора. Возвращает Map «вид|near/far» → предметы.
 */
export function visiblePlants({ eye, dir, cone, far, treeDetail, plantRange, grass, bushes, litter = true }) {
  const out = new Map();
  const add = (key, item) => {
    const list = out.get(key);
    if (list) list.push(item);
    else out.set(key, [item]);
  };
  const seen = (item, d, radius) => !dir || d < AROUND ||
    (item.x - eye.x) * dir.x + (item.z - eye.z) * dir.z > d * cone - radius;
  const each = (range, take) => {
    const reach = range + CELL * 0.71;
    for (let i = Math.floor((eye.x - range) / CELL); i <= Math.floor((eye.x + range) / CELL); i++) {
      for (let j = Math.floor((eye.z - range) / CELL); j <= Math.floor((eye.z + range) / CELL); j++) {
        if (Math.hypot((i + 0.5) * CELL - eye.x, (j + 0.5) * CELL - eye.z) < reach) take(i, j);
      }
    }
  };

  each(far, (i, j) => {
    for (const item of cellSolids(i, j)) {
      const d = Math.hypot(item.x - eye.x, item.z - eye.z);
      const big = BIG.has(item.kind);
      if (d > (big ? far : plantRange) || !seen(item, d, 4 * item.scale)) continue;
      add(`${item.kind}|${big && d > treeDetail ? 'far' : 'near'}`, item);
    }
  });
  each(plantRange, (i, j) => {
    for (const item of cellPlants(i, j)) {
      const d = Math.hypot(item.x - eye.x, item.z - eye.z);
      if (d > plantRange || !seen(item, d, 1) || (!litter && LITTER.has(item.kind))) continue;
      // rank задан не у всего (участок у дома): тогда берём из положения.
      const rank = item.rank ?? Math.abs((item.x * 12.9898 + item.z * 78.233) % 1);
      // Камни твёрдые, поэтому их не прореживаем даже на слабых телефонах.
      if (item.kind !== 'rock' && rank >= (BLADES.has(item.kind) ? grass : bushes)) continue;
      add(`${item.kind}|near`, item);
    }
  });
  return out;
}
