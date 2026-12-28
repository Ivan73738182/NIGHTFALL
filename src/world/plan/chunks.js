// Какие куски земли нужны вокруг камеры и с какой подробностью. Без Three.js.
import { HALF_SIZE } from './terrain.js';

export const CHUNK = 32;
const DETAIL = 36; // метров: ближе земля подробная
const LIMIT = Math.ceil((HALF_SIZE + 16) / CHUNK);

/** range — дальность видимости. Ближние куски идут первыми. */
export function planChunks(x, z, range) {
  const list = [];
  for (let i = -LIMIT; i < LIMIT; i++) {
    for (let j = -LIMIT; j < LIMIT; j++) {
      const minX = i * CHUNK;
      const minZ = j * CHUNK;
      const distance = Math.hypot(Math.max(minX - x, 0, x - minX - CHUNK), Math.max(minZ - z, 0, z - minZ - CHUNK));
      if (distance > range) continue;
      // У дома сетка вдвое гуще: там тропинки и вырез под подвал.
      const home = i >= -1 && i <= 0 && j >= -1 && j <= 0;
      // Участок у дома всегда подробный: вырез под подвал должен быть ровным.
      const step = home ? 0.5 : distance <= DETAIL ? 1 : 4;
      list.push({ key: `${i}:${j}`, minX, minZ, step, distance });
    }
  }
  return list.sort((a, b) => a.distance - b.distance);
}
