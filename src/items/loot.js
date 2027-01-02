// Припасы большого мира: где искать и что где лежит. Без Three.js.
// Места выводятся из плана мира, а содержимое — из случайного числа новой игры.
import { lineOfSight } from '../monster/senses.js';
import { BUNKERS } from '../world/plan/bunkers.js';
import { BUILDINGS } from '../world/plan/buildings.js';
import { DECOR, decorBoxes, toWorld } from '../world/plan/decor.js';
import { trunksIn } from '../world/flora/plan.js';
import { waterAt } from '../world/plan/geography.js';
import { createRandom } from '../world/plan/random.js';
import { ROAD_PATHS, roadAt } from '../world/plan/roads.js';
import { siteAt, SPOTS } from '../world/plan/sites.js';
import { groundHeight } from '../world/plan/terrain.js';

export const REACH = 1.1; // метров от стенки шкафа

/** Что где лежит: вес — как часто. */
const TABLES = {
  // Тайные места: там лежит самое нужное.
  bunker: { ammo: 22, medkit: 20, battery: 16, fuel: 12, parts: 14, axe: 5, metal: 11 },
  cellar: { medkit: 16, battery: 18, cloth: 16, wood: 14, planks: 12, fuel: 8, ammo: 8, pipe: 5, parts: 9 },
  home: { cloth: 30, battery: 18, planks: 14, plastic: 10, wood: 8, medkit: 5, parts: 5, club: 3 },
  trade: { plastic: 28, battery: 22, cloth: 18, metal: 8, medkit: 8, parts: 6, ammo: 5 },
  repair: { metal: 32, parts: 24, planks: 12, battery: 10, fuel: 5, plastic: 8, pipe: 8, axe: 3, ammo: 4 },
  industry: { metal: 30, plastic: 24, parts: 16, cloth: 12, battery: 10, medkit: 3, pipe: 7, ammo: 6 },
  farm: { planks: 30, wood: 20, cloth: 18, metal: 14, fuel: 3, axe: 6, club: 5 },
  wreck: { parts: 30, battery: 22, cloth: 18, plastic: 14, fuel: 6, medkit: 4, ammo: 7 },
  barrel: { metal: 30, plastic: 16, fuel: 8 },
  camp: { battery: 25, cloth: 25, medkit: 18, branch: 10, plastic: 10, ammo: 12 },
};

const BY_BUILDING = {
  cabin: 'home', residential: 'home', bigHouse: 'home', ranger: 'home',
  shop: 'trade', gasStation: 'trade',
  oldGarage: 'repair', workshop: 'repair',
  warehouse: 'industry', industrial: 'industry', utility: 'industry', admin: 'industry',
  barn: 'farm', shed: 'farm',
};
const NAMES = { cabinet: 'шкаф', rack: 'стеллаж', crate: 'ящик', barrel: 'бочку', counter: 'прилавок' };

function collect() {
  const list = [];
  for (const b of BUILDINGS) {
    b.furniture.forEach((f, i) => {
      if (NAMES[f.tag]) list.push({ id: `${b.id}:f${i}`, name: NAMES[f.tag], table: BY_BUILDING[b.type], box: f.coll });
    });
  }
  const outside = { crate: ['ящик', 'industry'], barrel: ['бочку', 'barrel'], container: ['контейнер', 'industry'], wreck: ['багажник', 'wreck'] };
  DECOR.forEach((o, i) => {
    const known = outside[o.kind];
    if (!known || !o.boxes.length) return;
    const edge = (key, pick, axis) => pick(...o.boxes.map((b) => b[key][axis]));
    const box = {
      min: { x: edge('min', Math.min, 'x'), y: edge('min', Math.min, 'y'), z: edge('min', Math.min, 'z') },
      max: { x: edge('max', Math.max, 'x'), y: edge('max', Math.max, 'y'), z: edge('max', Math.max, 'z') },
    };
    list.push({ id: `d${i}`, name: known[0], table: known[1], box });
  });
  // Ящик в заброшенном лагере.
  const camp = DECOR.find((o) => o.kind === 'camp');
  const [x, z] = toWorld(camp, 3.6, 1);
  list.push({
    id: 'camp:crate', name: 'ящик', table: 'camp',
    box: { min: { x: x - 0.4, y: camp.y, z: z - 0.4 }, max: { x: x + 0.4, y: camp.y + 0.6, z: z + 0.4 } },
  });
  for (const b of BUNKERS) list.push(...b.containers);
  return list;
}

export const CONTAINERS = collect();

function pick(weights, roll) {
  const entries = Object.entries(weights);
  let at = roll * entries.reduce((n, [, w]) => n + w, 0);
  for (const [name, w] of entries) if ((at -= w) <= 0) return name;
  return entries[entries.length - 1][0];
}

/** Ближайшая необысканная мебель перед игроком, не за стеной. */
export function containerAt(searched, pos, yaw, boxes) {
  let best = null;
  let bestScore = Infinity;
  const eye = { x: pos.x, y: pos.y + 1.4, z: pos.z };
  for (const c of CONTAINERS) {
    const { min, max } = c.box;
    if (searched[c.id] || Math.abs(min.y - pos.y) > 1) continue;
    const x = Math.max(min.x, Math.min(max.x, pos.x));
    const z = Math.max(min.z, Math.min(max.z, pos.z));
    const dist = Math.hypot(x - pos.x, z - pos.z);
    if (dist > REACH) continue;
    const facing = dist ? (-Math.sin(yaw) * (x - pos.x) - Math.cos(yaw) * (z - pos.z)) / dist : 1;
    if (facing < 0.6) continue;
    // Луч чуть не доходит до стенки, иначе мебель заслонит сама себя.
    const near = { x: x + (pos.x - x) * 0.08, y: Math.min(max.y, pos.y + 1), z: z + (pos.z - z) * 0.08 };
    if (!lineOfSight(eye, near, boxes)) continue;
    const score = dist - facing;
    if (score < bestScore) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

// ——— Раскладка новой игры ———

/** Места под вещи на виду: крышки столов в домах и мастерских. */
const TOPS = BUILDINGS.flatMap((b) => b.furniture.filter((f) => f.tag === 'table').map((f) => ({
  x: (f.coll.min.x + f.coll.max.x) / 2, y: f.coll.max.y, z: (f.coll.min.z + f.coll.max.z) / 2, table: BY_BUILDING[b.type],
})));

/** Не внутри ствола, палатки или другого предмета. */
const clear = (x, z) => !trunksIn(x - 0.15, z - 0.15, x + 0.15, z + 0.15).length
  && !decorBoxes(x - 0.15, z - 0.15, x + 0.15, z + 0.15).length;

/** Места под ветки: у троп, у лагеря и у поляны. */
function twigSpots(rnd) {
  const spots = [];
  const free = (x, z) => Math.max(Math.abs(x), Math.abs(z)) > 40 && roadAt(x, z).edge > 1 && waterAt(x, z).distance > 1.5 && siteAt(x, z).distance > 1 && clear(x, z);
  for (const road of ROAD_PATHS) {
    for (let i = 3; i < road.samples.length - 3; i += 9) {
      const s = road.samples[i];
      const x = s.x + rnd(-7, 7);
      const z = s.z + rnd(-7, 7);
      if (free(x, z)) spots.push({ x, y: groundHeight(x, z), z });
    }
  }
  for (const spot of SPOTS.filter((s) => s.type === 'camp' || s.type === 'glade')) {
    for (let i = 0; i < 3; i++) {
      const x = spot.x + rnd(-spot.hw, spot.hw);
      const z = spot.z + rnd(-1, 1) + (i % 2 ? spot.hd - 1 : 1 - spot.hd);
      if (clear(x, z)) spots.push({ x, y: groundHeight(x, z), z });
    }
  }
  return spots;
}

/**
 * Раскладывает припасы один раз за игру: в мебель — в state.stash, на виду — через spawn.
 * Одно и то же число даёт одну и ту же раскладку.
 */
export function scatterLoot(items, seed) {
  const rnd = createRandom(seed);
  const { stash } = items.state;
  for (const c of CONTAINERS) {
    // Половина мебели пустая, а в тайниках всегда что-то есть.
    if (rnd() < 0.5 && !c.id.startsWith('bk:')) continue;
    const list = [pick(TABLES[c.table], rnd())];
    if (rnd() < 0.18) list.push(pick(TABLES[c.table], rnd()));
    stash[c.id] = list;
  }
  const lay = (kind, spot, n) => {
    const entry = items.spawn(kind, { x: spot.x, y: spot.y, z: spot.z }, rnd(0, Math.PI * 2));
    if (n > 1) entry.item.n = n;
  };
  for (const top of TOPS) if (rnd() < 0.2) lay(pick(TABLES[top.table], rnd()), top, 1);
  for (const spot of twigSpots(rnd)) if (rnd() < 0.3) lay('branch', spot, 1 + Math.floor(rnd(0, 2)));
  // Дрова у лесных поленниц.
  for (const pile of DECOR.filter((o) => o.kind === 'woodpile')) {
    for (let i = 0; i < 2; i++) {
      const [x, z] = toWorld(pile, 0.85, -0.3 + i * 0.6);
      if (rnd() < 0.7) lay('wood', { x, y: groundHeight(x, z), z }, 1);
    }
  }
  hideGun(stash, rnd);
}

/**
 * Новая ночь прожита: в обысканных и пустых шкафах и ящиках снова что-то есть, на столах
 * появляются вещи. Что ещё не взято (и пистолет), остаётся лежать.
 */
export function restockLoot(items, seed) {
  const rnd = createRandom(seed);
  const { stash, searched, dropped } = items.state;
  for (const c of CONTAINERS) {
    if (stash[c.id]?.length) continue;
    delete searched[c.id];
    if (rnd() < 0.45) continue;
    const list = [pick(TABLES[c.table], rnd())];
    if (rnd() < 0.18) list.push(pick(TABLES[c.table], rnd()));
    stash[c.id] = list;
  }
  for (const top of TOPS) {
    const taken = dropped.some((d) => Math.hypot(d.pos.x - top.x, d.pos.z - top.z) < 0.4 && Math.abs(d.pos.y - top.y) < 0.4);
    if (!taken && rnd() < 0.2) items.spawn(pick(TABLES[top.table], rnd()), { x: top.x, y: top.y, z: top.z }, rnd(0, Math.PI * 2));
  }
}

/** Один пистолет на мир и немного патронов к нему — в доме лесника. */
function hideGun(stash, rnd) {
  const ranger = BUILDINGS.find((b) => b.type === 'ranger');
  const places = CONTAINERS.filter((c) => c.id.startsWith(`${ranger.id}:`));
  const at = Math.floor(rnd(0, places.length));
  (stash[places[at].id] ??= []).unshift('pistol');
  (stash[places[(at + 1) % places.length].id] ??= []).unshift('ammo');
}
