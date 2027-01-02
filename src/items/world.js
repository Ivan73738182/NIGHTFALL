// Предметы в мире: выброс, подбор, передача, подъём союзника. Без Three.js.
// Все изменения идут через эти функции — в LAN их будет выполнять только хост,
// поэтому один предмет не достанется двоим.
import { isFree } from '../player/collision.js';
import { revive } from '../player/vitals.js';
import { lineOfSight } from '../monster/senses.js';
import { GUN, weaponOf } from './weapons.js';
import { addItem, canAdd, createInventory, indexOfKind, removeItem, selectSlot, takeOne } from './inventory.js';

export const PICK_REACH = 1.9;
export const HAND_REACH = 2;

export function createItemWorld() {
  // stash — что лежит в мебели и ящиках, searched — что уже обыскано.
  const state = { nextId: 1, dropped: [], stash: {}, searched: {} };
  const make = (id, kind) => {
    const item = { id, kind, ...(kind === 'torch' ? { charge: 100, on: false } : {}) };
    const weapon = weaponOf(item);
    if (weapon) item.dur = weapon.dur;
    if (kind === 'pistol') item.ammo = GUN.mag / 2; // найденный заряжен наполовину
    if (kind === 'ammo') item.n = GUN.pack;
    return item;
  };
  const create = (kind) => make(state.nextId++, kind);

  /** С чем начинает каждый игрок: фонарик (в руке), аптечка и карта. */
  function loadout() {
    const inv = createInventory();
    addItem(inv, create('torch'));
    addItem(inv, create('medkit'));
    addItem(inv, create('map'));
    selectSlot(inv, 0);
    return inv;
  }

  /** Выбросить перед собой на пол или мебель; сквозь стену не пролетит. */
  function drop(inv, index, pos, yaw, boxes, groundAt) {
    const item = removeItem(inv, index);
    if (!item) return null;
    const chest = { x: pos.x, y: pos.y + 0.8, z: pos.z };
    let spot = { x: pos.x, y: pos.y, z: pos.z };
    for (const reach of [1, 0.75, 0.5, 0.3]) {
      const x = pos.x - Math.sin(yaw) * reach;
      const z = pos.z - Math.cos(yaw) * reach;
      let y = groundAt(x, z);
      for (const b of boxes) {
        if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z && b.max.y <= pos.y + 1) {
          y = Math.max(y, b.max.y);
        }
      }
      const point = { x, y, z };
      if (isFree({ x, y: y + 0.01, z }, 0.1, 0.1, boxes) && lineOfSight(chest, { x, y: y + 0.15, z }, boxes)) {
        spot = point;
        break;
      }
    }
    const entry = { item, pos: spot, yaw: yaw + (item.id % 5) * 0.5 };
    state.dropped.push(entry);
    return entry;
  }

  /** Лежащий предмет перед игроком, не за стеной. */
  function target(pos, yaw, boxes) {
    let best = null;
    let bestScore = Infinity;
    const eye = { x: pos.x, y: pos.y + 1.4, z: pos.z };
    for (const entry of state.dropped) {
      const dy = entry.pos.y - pos.y;
      if (dy < -0.8 || dy > 1.3) continue;
      const dx = entry.pos.x - pos.x;
      const dz = entry.pos.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > PICK_REACH) continue;
      const facing = dist ? (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / dist : 1;
      if (facing < 0.55 && dist > 0.6) continue;
      if (!lineOfSight(eye, { x: entry.pos.x, y: entry.pos.y + 0.15, z: entry.pos.z }, boxes)) continue;
      const score = dist - facing;
      if (score < bestScore) {
        best = entry;
        bestScore = score;
      }
    }
    return best;
  }

  /** 'ok' | 'full' | 'gone' — второй желающий получит 'gone'. */
  function pickup(id, inv) {
    const index = state.dropped.findIndex((d) => d.item.id === id);
    if (index < 0) return 'gone';
    if (!canAdd(inv, state.dropped[index].item)) return 'full';
    addItem(inv, state.dropped[index].item);
    state.dropped.splice(index, 1);
    return 'ok';
  }

  /** Положить новый предмет в мир (канистры в гараже). */
  function spawn(kind, pos, yaw = 0) {
    const entry = { item: create(kind), pos: { ...pos }, yaw };
    state.dropped.push(entry);
    return entry;
  }

  /** Обыскать: { kind } — взяли вещь, { empty } — пусто, { full } — некуда положить. */
  function search(id, inv) {
    if (state.searched[id]) return { empty: true };
    const list = state.stash[id];
    if (!list?.length) {
      state.searched[id] = 1;
      return { empty: true };
    }
    const item = make(state.nextId, list[0]);
    if (!canAdd(inv, item)) return { full: true };
    state.nextId += 1;
    addItem(inv, item);
    list.shift();
    if (!list.length) {
      delete state.stash[id];
      state.searched[id] = 1;
    }
    return { kind: item.kind };
  }

  return {
    state, create, loadout, drop, target, pickup, spawn, search,
    reset() {
      state.nextId = 1;
      state.dropped.length = 0;
      state.stash = {};
      state.searched = {};
    },
  };
}

const near = (a, b) => Math.abs(a.y - b.y) < 1.2 && Math.hypot(a.x - b.x, a.z - b.z) <= HAND_REACH;

/** Передать предмет другому игроку. */
export function giveItem(from, to, index) {
  const offered = from.inventory.slots[index];
  if (!offered || !near(from.pos, to.pos) || to.vitals.state !== 'alive' || !canAdd(to.inventory, offered)) return false;
  const item = removeItem(from.inventory, index);
  return item ? addItem(to.inventory, item) : false;
}

/** Поднять упавшего: тратится одна аптечка помощника. */
export function reviveAlly(helper, ally) {
  if (helper === ally || helper.vitals.state !== 'alive' || !near(helper.pos, ally.pos)) return false;
  const index = indexOfKind(helper.inventory, 'medkit');
  if (index < 0 || !revive(ally.vitals)) return false;
  takeOne(helper.inventory, index);
  return true;
}
