// Столкновения с коробками (AABB). Без Three.js, чтобы тестировать в Node
// и позже запускать ту же физику на хосте LAN-игры.
const EPS = 1e-4;

export function box(x, y, z, w, h, d) {
  return {
    min: { x: x - w / 2, y, z: z - d / 2 },
    max: { x: x + w / 2, y: y + h, z: z + d / 2 },
  };
}

/** pos — точка у ног игрока. */
export function overlaps(pos, half, height, b) {
  return (
    pos.x + half > b.min.x + EPS && pos.x - half < b.max.x - EPS &&
    pos.y + height > b.min.y + EPS && pos.y < b.max.y - EPS &&
    pos.z + half > b.min.z + EPS && pos.z - half < b.max.z - EPS
  );
}

export function isFree(pos, half, height, boxes) {
  return !boxes.some((b) => overlaps(pos, half, height, b));
}

/** Двигает по одной оси; возвращает true, если упёрлись. */
export function moveAxis(pos, axis, delta, half, height, boxes) {
  if (delta === 0) return false;
  pos[axis] += delta;
  let hit = false;
  for (const b of boxes) {
    if (!overlaps(pos, half, height, b)) continue;
    hit = true;
    if (axis === 'y') pos.y = delta > 0 ? b.min.y - height : b.max.y;
    else pos[axis] = delta > 0 ? b.min[axis] - half : b.max[axis] + half;
  }
  return hit;
}

/** Высота ближайшего потолка над ногами (Infinity, если его нет). */
export function ceilingAbove(pos, half, boxes) {
  let result = Infinity;
  for (const b of boxes) {
    const inside =
      pos.x + half > b.min.x + EPS && pos.x - half < b.max.x - EPS &&
      pos.z + half > b.min.z + EPS && pos.z - half < b.max.z - EPS;
    if (inside && b.min.y > pos.y + 0.5) result = Math.min(result, b.min.y);
  }
  return result;
}
