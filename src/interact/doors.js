// Двери: состояние, столкновения, выбор цели. Без Three.js.
// Состояние — простой объект { id: true/false }, его позже можно слать по LAN.
import { PLAYER } from '../config.js';
import { overlaps } from '../player/collision.js';
import { OUTER_DOORS } from '../world/plan/buildings.js';
import { DOORS } from '../world/plan/doors.js';

const THICK = 0.1;
const SPEED = 1.8; // долей открытия в секунду
export const REACH = 1.9;

function closedBox(d) {
  const a = d.at - d.w / 2;
  const b = d.at + d.w / 2;
  const lo = d.fixed - THICK / 2;
  const hi = d.fixed + THICK / 2;
  return d.axis === 'x'
    ? { min: { x: a, y: d.y, z: lo }, max: { x: b, y: d.y + d.h, z: hi } }
    : { min: { x: lo, y: d.y, z: a }, max: { x: hi, y: d.y + d.h, z: b } };
}

function openBox(d) {
  if (d.kind === 'slide') {
    const c = closedBox(d);
    return { min: { ...c.min, y: d.y + d.h - 0.08 }, max: c.max };
  }
  const hinge = d.at - d.w / 2;
  const near = d.fixed + d.swing * 0.13;
  const far = near + d.swing * d.w;
  const lo = Math.min(near, far);
  const hi = Math.max(near, far);
  return d.axis === 'x'
    ? { min: { x: hinge, y: d.y, z: lo }, max: { x: hinge + 0.09, y: d.y + d.h, z: hi } }
    : { min: { x: lo, y: d.y, z: hinge }, max: { x: hi, y: d.y + d.h, z: hinge + 0.09 } };
}

export function createDoors() {
  const list = [...DOORS, ...OUTER_DOORS].map((def) => {
    const open = Boolean(def.open);
    // breakable — монстр распахнёт такую дверь сам, поэтому путь он строит сквозь неё.
    const coll = { ...(open ? openBox(def) : closedBox(def)), breakable: Boolean(def.outer) };
    return { def, open, progress: open ? 1 : 0, solidOpen: open, coll };
  });

  function occupied(box, actors) {
    return actors.some((a) =>
      overlaps(a.pos, PLAYER.halfWidth, a.crouching ? PLAYER.crouchHeight : PLAYER.standHeight, box));
  }

  function place(door, open) {
    const box = open ? openBox(door.def) : closedBox(door.def);
    Object.assign(door.coll.min, box.min);
    Object.assign(door.coll.max, box.max);
    door.solidOpen = open;
  }

  /** Открыть или закрыть. false — в проёме кто-то стоит. */
  function set(id, open, actors = []) {
    const door = list.find((d) => d.def.id === id);
    if (!door || door.open === open) return false;
    if (occupied(open ? openBox(door.def) : closedBox(door.def), actors)) return false;
    door.open = open;
    return true;
  }

  return {
    list,
    boxes: list.map((d) => d.coll),
    set,
    toggle: (id, actors) => set(id, !list.find((d) => d.def.id === id)?.open, actors),
    state: () => Object.fromEntries(list.map((d) => [d.def.id, d.open])),
    /** Из сохранения: двери сразу в нужном положении. */
    restore(saved = {}) {
      for (const door of list) {
        door.open = Boolean(saved[door.def.id] ?? door.def.open);
        door.progress = door.open ? 1 : 0;
        place(door, door.open);
      }
    },
    update(dt, actors = []) {
      for (const door of list) {
        const goal = door.open ? 1 : 0;
        if (door.progress === goal) continue;
        const next = door.open ? Math.min(1, door.progress + SPEED * dt) : Math.max(0, door.progress - SPEED * dt);
        const solidOpen = next >= 0.5;
        if (solidOpen !== door.solidOpen) {
          // Кто-то встал на пути створки — дверь возвращается.
          if (occupied(solidOpen ? openBox(door.def) : closedBox(door.def), actors)) {
            door.open = !door.open;
            continue;
          }
          place(door, solidOpen);
        }
        door.progress = next;
      }
    },
    /** Дверь рядом, на том же этаже и перед глазами. */
    target(pos, yaw) {
      let best = null;
      let bestScore = Infinity;
      for (const door of list) {
        const d = door.def;
        if (Math.abs(pos.y - d.y) > 1.2) continue;
        const points = [d.axis === 'x' ? [d.at, d.fixed] : [d.fixed, d.at]];
        if (door.open && d.kind === 'swing') {
          const c = openBox(d);
          points.push([(c.min.x + c.max.x) / 2, (c.min.z + c.max.z) / 2]);
        }
        const reach = d.kind === 'slide' ? REACH + 0.6 : REACH;
        for (const [x, z] of points) {
          const dx = x - pos.x;
          const dz = z - pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist > reach) continue;
          const facing = dist ? (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / dist : 1;
          if (facing < 0.25 && dist > 0.8) continue;
          const score = dist - facing;
          if (score < bestScore) {
            bestScore = score;
            best = door;
          }
        }
      }
      return best;
    },
  };
}
