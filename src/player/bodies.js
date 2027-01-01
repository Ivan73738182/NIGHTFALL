// Игроки и звери твёрдые: сквозь друг друга не пройти. Без Three.js.
import { moveAxis } from './collision.js';

/** Насколько близко можно подойти (между центрами). */
export const BODY = { player: 0.62, monster: 0.8, ram: 0.9 };

/**
 * Отодвигает pos от кругов { x, y, z, min }, не вдавливая в стены.
 * true — пришлось отодвинуть.
 */
export function separate(pos, others, half, height, boxes) {
  let moved = false;
  for (const o of others) {
    if (Math.abs(o.y - pos.y) > 1.4) continue;
    let dx = pos.x - o.x;
    let dz = pos.z - o.z;
    let d = Math.hypot(dx, dz);
    if (d >= o.min) continue;
    // Точно в одной точке — расходимся по x.
    if (d < 1e-6) {
      dx = 1;
      dz = 0;
      d = 1;
    }
    const push = o.min - Math.hypot(pos.x - o.x, pos.z - o.z);
    moveAxis(pos, 'x', (dx / d) * push, half, height, boxes);
    moveAxis(pos, 'z', (dz / d) * push, half, height, boxes);
    moved = true;
  }
  return moved;
}
