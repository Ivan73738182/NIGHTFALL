// Никто не должен застревать: кто оказался внутри дерева, стены или машины — выталкиваем
// в ближайшее свободное место. Без Three.js.
import { isFree } from '../player/collision.js';

const DIRS = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  return [Math.cos(a), Math.sin(a)];
});

/** Пересекает ли отрезок a–b коробку. */
function crosses(a, b, box) {
  let t0 = 0;
  let t1 = 1;
  for (const k of ['x', 'y', 'z']) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] <= box.min[k] || a[k] >= box.max[k]) return false;
      continue;
    }
    const u = (box.min[k] - a[k]) / d;
    const v = (box.max[k] - a[k]) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}

/** Зажат: ни в одну сторону нельзя шагнуть, даже приподняв ногу на ступеньку. */
function trapped(pos, half, height, boxes) {
  return DIRS.every(([x, z], i) => i % 2 || ![0, 0.4].some((up) =>
    isFree({ x: pos.x + x * 0.3, y: pos.y + up, z: pos.z + z * 0.3 }, half, height, boxes)));
}

/**
 * Ближайшее свободное место или null. Сначала такое, куда не нужно проходить сквозь
 * другие стены: из дерева или машины вытолкнет, а в соседнюю комнату — нет.
 */
export function freeSpot(pos, half, height, boxes, groundAt, reach = 4) {
  const others = boxes.filter((b) => isFree(pos, half, height, [b]));
  const chest = { x: pos.x, y: pos.y + height * 0.6, z: pos.z };
  let fallback = null;
  for (let r = 0.1; r <= reach; r += 0.1) {
    for (const [dx, dz] of DIRS) {
      const x = pos.x + dx * r;
      const z = pos.z + dz * r;
      const y = Math.max(pos.y, groundAt?.(x, z) ?? -Infinity) + 0.02;
      const spot = { x, y, z };
      if (!isFree(spot, half, height, boxes) || trapped(spot, half, height, boxes)) continue;
      const to = { x, y: y + height * 0.6, z };
      if (!others.some((b) => crosses(chest, to, b))) return spot;
      fallback ??= spot;
    }
  }
  return fallback;
}

/** Переносит pos, если он внутри чего-то или зажат. true — пришлось вытолкнуть. */
export function pushOut(pos, half, height, boxes, groundAt) {
  if (isFree(pos, half, height, boxes) && !trapped(pos, half, height, boxes)) return false;
  const spot = freeSpot(pos, half, height, boxes, groundAt);
  if (!spot) return false;
  Object.assign(pos, spot);
  return true;
}
