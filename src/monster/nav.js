// Сетка проходимости и поиск пути A*. Без Three.js.
import { GARAGE, HOUSE } from '../world/plan/building.js';
import { HALF_SIZE } from '../world/plan/terrain.js';
import { MONSTER } from './config.js';

const CELL = 0.5;
const SIZE = Math.round((HALF_SIZE * 2) / CELL);
const HOUSE_MARGIN = 0.3;
const PAD = 40; // клеток запаса вокруг прямой «старт — цель»
const FAR = 70; // метров: дальше путь строится по частям
const DEEP = 0.45; // в такую воду монстр не лезет

export function inSafeZone(x, z, margin = 0) {
  return [HOUSE, GARAGE].some((r) =>
    x > r.minX - margin && x < r.maxX + margin && z > r.minZ - margin && z < r.maxZ + margin);
}

/** solidsAt(x, z, радиус) — стволы большого мира рядом: их тысячи, смотрим по мере надобности. */
export function createNav(boxes, groundAt, waterAt, solidsAt) {
  const blocked = new Uint8Array(SIZE * SIZE);
  const r = MONSTER.radius;
  const toCell = (v) => Math.max(0, Math.min(SIZE - 1, Math.floor((v + HALF_SIZE) / CELL)));
  const toWorld = (c) => c * CELL - HALF_SIZE + CELL / 2;
  const mark = (minX, maxX, minZ, maxZ) => {
    for (let i = toCell(minX); i <= toCell(maxX); i++) {
      for (let j = toCell(minZ); j <= toCell(maxZ); j++) {
        const x = toWorld(i);
        const z = toWorld(j);
        if (x > minX && x < maxX && z > minZ && z < maxZ) blocked[i + j * SIZE] = 1;
      }
    }
  };
  for (const b of boxes) {
    if (b.car || b.breakable) continue; // машина ездит: её учитываем отдельно
    // Всё, что выше колена и ниже головы монстра, — препятствие.
    const ground = groundAt((b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2);
    if (b.max.y < ground + 0.15 || b.min.y > ground + MONSTER.height) continue;
    mark(b.min.x - r, b.max.x + r, b.min.z - r, b.max.z + r);
  }
  const m = HOUSE_MARGIN + r;
  for (const r2 of [HOUSE, GARAGE]) mark(r2.minX - m, r2.maxX + m, r2.minZ - m, r2.maxZ + m);
  mark(-HALF_SIZE, -HALF_SIZE + r, -HALF_SIZE, HALF_SIZE);
  mark(HALF_SIZE - r, HALF_SIZE, -HALF_SIZE, HALF_SIZE);
  mark(-HALF_SIZE, HALF_SIZE, -HALF_SIZE, -HALF_SIZE + r);
  mark(-HALF_SIZE, HALF_SIZE, HALF_SIZE - r, HALF_SIZE);

  // Воду и стволы проверяем по мере надобности: 0 — ещё не смотрели, 1 — можно, 2 — нельзя.
  const seen = waterAt || solidsAt ? new Uint8Array(SIZE * SIZE) : null;
  // Мешает то, что выше колена и ниже головы: пол и притолоки дверей не в счёт.
  // Коробки берём сразу на участок 8 × 8 м: по клетке на запрос монстр подвешивал кадр.
  const TILE = 8;
  const tiles = new Map();
  const solidsNear = (x, z) => {
    const i = Math.floor(x / TILE);
    const j = Math.floor(z / TILE);
    const key = (i + 512) * 4096 + (j + 512);
    let list = tiles.get(key);
    if (!list) tiles.set(key, list = solidsAt((i + 0.5) * TILE, (j + 0.5) * TILE, TILE / 2 + r + 0.1));
    return list;
  };
  const trunkAt = (x, z) => {
    if (!solidsAt) return false;
    const ground = groundAt(x, z);
    return solidsNear(x, z).some((b) => b.max.y > ground + 0.3 && b.min.y < ground + 1.9 &&
      x > b.min.x - r && x < b.max.x + r && z > b.min.z - r && z < b.max.z + r);
  };
  const passable = (i, j) => {
    if (!seen) return true;
    const k = i + j * SIZE;
    if (!seen[k]) seen[k] = waterAt?.(toWorld(i), toWorld(j)) > DEEP || trunkAt(toWorld(i), toWorld(j)) ? 2 : 1;
    return seen[k] === 1;
  };
  const free = (i, j) => i >= 0 && j >= 0 && i < SIZE && j < SIZE && !blocked[i + j * SIZE] && passable(i, j);
  const isFreeAt = (x, z) => Math.abs(x) < HALF_SIZE && Math.abs(z) < HALF_SIZE && free(toCell(x), toCell(z));

  function nearestFree(x, z) {
    const ci = toCell(x);
    const cj = toCell(z);
    let best = null;
    for (let ring = 0; ring < 40 && !best; ring++) {
      let bestD = Infinity;
      for (let i = ci - ring; i <= ci + ring; i++) {
        for (let j = cj - ring; j <= cj + ring; j++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring || !free(i, j)) continue;
          const d = Math.hypot(toWorld(i) - x, toWorld(j) - z);
          if (d < bestD) {
            bestD = d;
            best = { x: toWorld(i), z: toWorld(j) };
          }
        }
      }
    }
    return best;
  }

  function lineFree(a, b) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.15);
    for (let s = 0; s <= steps; s++) {
      const t = steps ? s / steps : 0;
      if (!isFreeAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  function findPath(from, to) {
    let aim = to;
    const gap = Math.hypot(to.x - from.x, to.z - from.z);
    if (gap > FAR) aim = { x: from.x + ((to.x - from.x) / gap) * FAR, z: from.z + ((to.z - from.z) / gap) * FAR };
    const start = nearestFree(from.x, from.z);
    const goal = nearestFree(aim.x, aim.z);
    if (!start || !goal) return [];
    // A* считает только окно вокруг пути, а не весь мир.
    const i0 = Math.max(0, Math.min(toCell(start.x), toCell(goal.x)) - PAD);
    const j0 = Math.max(0, Math.min(toCell(start.z), toCell(goal.z)) - PAD);
    const width = Math.min(SIZE, Math.max(toCell(start.x), toCell(goal.x)) + PAD + 1) - i0;
    const depth = Math.min(SIZE, Math.max(toCell(start.z), toCell(goal.z)) + PAD + 1) - j0;
    const open = (i, j) => i >= 0 && j >= 0 && i < width && j < depth && free(i + i0, j + j0);
    const s = toCell(start.x) - i0 + (toCell(start.z) - j0) * width;
    const g = toCell(goal.x) - i0 + (toCell(goal.z) - j0) * width;
    const gi = g % width;
    const gj = Math.floor(g / width);
    const h = (i, j) => Math.max(Math.abs(i - gi), Math.abs(j - gj)) +
      0.414 * Math.min(Math.abs(i - gi), Math.abs(j - gj));
    const cost = new Float32Array(width * depth).fill(Infinity);
    const parent = new Int32Array(width * depth).fill(-1);
    const heap = [[0, s]];
    const push = (item) => {
      let k = heap.push(item) - 1;
      while (k > 0) {
        const p = (k - 1) >> 1;
        if (heap[p][0] <= item[0]) break;
        heap[k] = heap[p];
        k = p;
      }
      heap[k] = item;
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[k] = heap[c];
          k = c;
        }
        heap[k] = last;
      }
      return top;
    };
    cost[s] = 0;
    let end = s;
    let endH = h(s % width, Math.floor(s / width));
    const closed = new Uint8Array(width * depth);
    while (heap.length) {
      const cell = pop()[1];
      if (closed[cell]) continue;
      closed[cell] = 1;
      const i = cell % width;
      const j = Math.floor(cell / width);
      const d = h(i, j);
      if (d < endH) {
        endH = d;
        end = cell;
      }
      if (cell === g) break;
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          if ((!di && !dj) || !open(i + di, j + dj)) continue;
          if (di && dj && (!open(i + di, j) || !open(i, j + dj))) continue; // не срезаем углы
          const next = i + di + (j + dj) * width;
          const c = cost[cell] + (di && dj ? 1.414 : 1);
          if (c < cost[next]) {
            cost[next] = c;
            parent[next] = cell;
            push([c + h(i + di, j + dj), next]);
          }
        }
      }
    }
    // Если цель отрезана, идём в ближайшую к ней достижимую точку.
    const cells = [];
    for (let c = end; c !== -1; c = parent[c]) {
      cells.push({ x: toWorld((c % width) + i0), z: toWorld(Math.floor(c / width) + j0) });
    }
    cells.reverse();
    // Спрямляем путь, чтобы не было «лесенки».
    const path = [];
    let anchor = 0;
    for (let k = 2; k < cells.length; k++) {
      if (!lineFree(cells[anchor], cells[k])) {
        anchor = k - 1;
        path.push(cells[anchor]);
      }
    }
    path.push(cells[cells.length - 1]);
    return path;
  }

  return { isFreeAt, nearestFree, lineFree, findPath };
}
