// Пути монстра внутри дома и гаража: три этажа и две лестницы. Без Three.js.
// Нужны, только когда в доме нет света и монстр заходит внутрь.
import { BASEMENT, BUILDING, GARAGE, HOUSE, UP } from '../world/plan/building.js';
import { FURNITURE } from '../world/plan/props.js';

const CELL = 0.25;
const RADIUS = 0.3; // в дверях он протискивается
const AREA = { minX: -11, maxX: 16.5, minZ: -23, maxZ: -3 }; // участок с крыльцом и двором
const W = Math.round((AREA.maxX - AREA.minX) / CELL);
const H = Math.round((AREA.maxZ - AREA.minZ) / CELL);
export const LEVELS = [BASEMENT, 0, UP];

/** Проёмы лестниц: по ним ходят только по маршу, а не по воздуху. */
const HOLES = [
  null,
  { minX: -6.8, maxX: -2.6, minZ: -16.55, maxZ: -15.1 },
  { minX: -6.8, maxX: -2.6, minZ: -19.75, maxZ: -18.6 },
];

/** Марши: низ — этаж low у восточного края, верх — этаж high у западного (или наоборот). */
export const STAIRS = [
  { z: -19.175, east: 1, west: 2 },  // на второй этаж
  { z: -15.825, east: 1, west: 0 },  // в подвал
];
const EAST_X = -2.1;
const WEST_X = -7.25;

/** Где заходить и выходить: точки перед дверями снаружи. */
export const ENTRIES = [{ x: 0, z: -4.6 }, { x: 0, z: -21.4 }, { x: 15.2, z: -11.8 }];

const inRect = (r, x, z) => x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
export const inArea = (p) => inRect(AREA, p.x, p.z);
export const levelOf = (y) => (y < -1.5 ? 0 : y > 1.6 ? 2 : 1);

/** Высота на марше между первым этажом и этажом other — по тому, сколько пройдено. */
export function stairY(x, other) {
  const t = Math.max(0, Math.min(1, (-2.6 - x) / 4.2));
  return LEVELS[1] + (LEVELS[other] - LEVELS[1]) * t;
}

export function createIndoor() {
  const solids = BUILDING.concat(FURNITURE.map((f) => f.coll).filter(Boolean));
  const grids = LEVELS.map((y, level) => {
    const grid = new Uint8Array(W * H);
    // Подвал и второй этаж есть только в доме.
    if (level !== 1) {
      for (let i = 0; i < W; i++) {
        for (let j = 0; j < H; j++) {
          if (!inRect(HOUSE, AREA.minX + (i + 0.5) * CELL, AREA.minZ + (j + 0.5) * CELL)) grid[i + j * W] = 1;
        }
      }
    }
    const mark = (minX, maxX, minZ, maxZ) => {
      const i0 = Math.max(0, Math.floor((minX - AREA.minX) / CELL));
      const i1 = Math.min(W - 1, Math.floor((maxX - AREA.minX) / CELL));
      const j0 = Math.max(0, Math.floor((minZ - AREA.minZ) / CELL));
      const j1 = Math.min(H - 1, Math.floor((maxZ - AREA.minZ) / CELL));
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const x = AREA.minX + (i + 0.5) * CELL;
          const z = AREA.minZ + (j + 0.5) * CELL;
          if (x > minX && x < maxX && z > minZ && z < maxZ) grid[i + j * W] = 1;
        }
      }
    };
    for (const b of solids) {
      if (b.max.y < y + 0.3 || b.min.y > y + 1.8) continue;
      mark(b.min.x - RADIUS, b.max.x + RADIUS, b.min.z - RADIUS, b.max.z + RADIUS);
    }
    const hole = HOLES[level];
    if (hole) mark(hole.minX, hole.maxX, hole.minZ, hole.maxZ);
    return grid;
  });

  const col = (x) => Math.max(0, Math.min(W - 1, Math.floor((x - AREA.minX) / CELL)));
  const row = (z) => Math.max(0, Math.min(H - 1, Math.floor((z - AREA.minZ) / CELL)));
  const centre = (node) => ({
    x: AREA.minX + ((node % W) + 0.5) * CELL,
    z: AREA.minZ + ((Math.floor(node / W) % H) + 0.5) * CELL,
    level: Math.floor(node / (W * H)),
  });
  const nodeAt = (x, z, level) => col(x) + row(z) * W + level * W * H;
  const open = (i, j, level) => i >= 0 && j >= 0 && i < W && j < H && !grids[level][i + j * W];
  const isFree = (x, z, level) => inRect(AREA, x, z) && open(col(x), row(z), level);

  function nearest(x, z, level) {
    const ci = col(x);
    const cj = row(z);
    for (let ring = 0; ring < 24; ring++) {
      let best = null;
      let bestD = Infinity;
      for (let i = ci - ring; i <= ci + ring; i++) {
        for (let j = cj - ring; j <= cj + ring; j++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== ring || !open(i, j, level)) continue;
          const d = Math.hypot(AREA.minX + (i + 0.5) * CELL - x, AREA.minZ + (j + 0.5) * CELL - z);
          if (d < bestD) {
            bestD = d;
            best = i + j * W + level * W * H;
          }
        }
      }
      if (best !== null) return best;
    }
    return null;
  }

  // Лестницы — переходы между этажами.
  const links = new Map();
  for (const s of STAIRS) {
    const a = nearest(EAST_X, s.z, s.east);
    const b = nearest(WEST_X, s.z, s.west);
    links.set(a, b);
    links.set(b, a);
  }

  function lineFree(a, b) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
    for (let s = 0; s <= steps; s++) {
      const t = steps ? s / steps : 0;
      if (!isFree(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, a.level)) return false;
    }
    return true;
  }

  /**
   * Путь A* от { x, z, level } к { x, z, level }. Точка с stair: true — подъём или спуск.
   * wards — круги огня на первом этаже: внутрь не заходим, выйти можно.
   */
  function findPath(from, to, wards = []) {
    const start = nearest(from.x, from.z, from.level);
    const goal = nearest(to.x, to.z, to.level);
    if (start === null || goal === null) return [];
    const end = centre(goal);
    const h = (p) => Math.hypot(p.x - end.x, p.z - end.z) / CELL + Math.abs(p.level - end.level) * 24;
    const cost = new Map([[start, 0]]);
    const parent = new Map();
    const closed = new Set();
    const heap = [[h(centre(start)), start]];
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
    let best = start;
    let bestH = h(centre(start));
    const warded = (p, here) => p.level === 1 && wards.some((w) => {
      const next = Math.hypot(p.x - w.x, p.z - w.z);
      return next < w.radius && next <= Math.hypot(here.x - w.x, here.z - w.z);
    });
    const visit = (next, c, node, here) => {
      if (closed.has(next) || (cost.get(next) ?? Infinity) <= c) return;
      const p = centre(next);
      if (warded(p, here)) return;
      cost.set(next, c);
      parent.set(next, node);
      push([c + h(p), next]);
    };
    while (heap.length) {
      const node = pop()[1];
      if (closed.has(node)) continue;
      closed.add(node);
      const here = centre(node);
      const d = h(here);
      if (d < bestH) {
        bestH = d;
        best = node;
      }
      if (node === goal) break;
      const i = node % W;
      const j = Math.floor(node / W) % H;
      for (let di = -1; di <= 1; di++) {
        for (let dj = -1; dj <= 1; dj++) {
          if ((!di && !dj) || !open(i + di, j + dj, here.level)) continue;
          if (di && dj && (!open(i + di, j, here.level) || !open(i, j + dj, here.level))) continue;
          visit(node + di + dj * W, cost.get(node) + (di && dj ? 1.414 : 1), node, here);
        }
      }
      if (links.has(node)) visit(links.get(node), cost.get(node) + 20, node, here);
    }
    const cells = [];
    for (let n = best; n !== undefined; n = parent.get(n)) cells.push(centre(n));
    cells.reverse();
    // Спрямляем путь по этажу; концы лестниц остаются как есть.
    const path = [];
    let anchor = 0;
    for (let k = 1; k < cells.length; k++) {
      if (cells[k].level !== cells[k - 1].level) {
        if (anchor !== k - 1) path.push(cells[k - 1]);
        path.push({ ...cells[k], stair: true });
        anchor = k;
      } else if (k - anchor > 1 && !lineFree(cells[anchor], cells[k])) {
        anchor = k - 1;
        path.push(cells[anchor]);
      }
    }
    const last = cells[cells.length - 1];
    if (path[path.length - 1] !== last && !path[path.length - 1]?.stair) path.push(last);
    else if (anchor < cells.length - 1) path.push(last);
    return path;
  }

  return { isFree, findPath, lineFree, nearest: (x, z, level) => {
    const node = nearest(x, z, level);
    return node === null ? null : centre(node);
  } };
}

/** Комнаты, куда он заглядывает, когда ищет. */
export const ROOMS = [
  { x: -3.5, z: -10, level: 1 }, { x: 4.5, z: -11, level: 1 }, { x: 0, z: -13.5, level: 1 },
  { x: 6, z: -16, level: 1 }, { x: 0, z: -18, level: 1 }, { x: 11.2, z: -13, level: 1 },
  { x: -4.5, z: -10, level: 2 }, { x: 4.5, z: -10.5, level: 2 }, { x: 4.5, z: -17, level: 2 }, { x: 0, z: -12, level: 2 },
  { x: -4, z: -12, level: 0 }, { x: 4, z: -13, level: 0 },
];

export const inGarage = (p) => inRect(GARAGE, p.x, p.z);
