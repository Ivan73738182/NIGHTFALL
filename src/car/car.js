// Машина: движение, столкновения, места, бензин. Без Three.js.
// state — обычный объект: в LAN им владеет хост, водитель шлёт только команды.
import { isFree } from '../player/collision.js';
import { freeSpot } from '../world/unstuck.js';
import { PLAYER } from '../config.js';
import { indexOfKind, removeItem } from '../items/inventory.js';
import { lineOfSight } from '../monster/senses.js';
import { roadAt } from '../world/plan/roads.js';
import { HALF_SIZE } from '../world/plan/terrain.js';

export const CAR = {
  maxSpeed: 12,       // м/с на сухой дороге (около 43 км/ч)
  maxReverse: 3.5,
  accel: 4.5,
  brake: 10,
  friction: 2.5,
  wheelbase: 2.3,
  softSteer: 12,      // на этой скорости руль действует вдвое слабее
  slope: 3,           // насколько горка тормозит и разгоняет
  maxSlip: 4,         // м/с боком в заносе
  maxSteer: 0.6,      // рад
  steerRate: 3,
  startFuel: 60,
  idleFuel: 0.02,     // % в секунду на холостом ходу
  moveFuel: 0.12,     // плюс за движение
  speedFuel: 0.022,    // плюс за каждый м/с
  canister: 40,       // сколько даёт одна канистра
  exitSpeed: 1.5,
  ford: 0.35,      // глубже машина не идёт
};

/** top — доля скорости, pull — доля разгона, grip — сколько м/с² выдерживают колёса в повороте. */
export const SURFACES = {
  road: { top: 1, pull: 1, grip: 9 },
  wetRoad: { top: 0.9, pull: 0.9, grip: 5.5 },
  ground: { top: 0.68, pull: 0.8, grip: 6 },
  mud: { top: 0.5, pull: 0.62, grip: 2.6 },
};

/** Что под колёсами: дорога и участок у дома — твёрдые, остальное в дождь раскисает. */
export function surfaceAt(x, z, wet) {
  const paved = (Math.abs(x) < 40 && Math.abs(z) < 40) || roadAt(x, z).edge < 0.4;
  if (paved) return wet ? 'wetRoad' : 'road';
  return wet ? 'mud' : 'ground';
}

/** Где стоит в начале: в гараже, носом к воротам. */
export const PARKING = { x: 11.1, z: -12.6, yaw: Math.PI };

// Места в осях машины: x — вправо, z — назад. 0 — водитель.
export const SEATS = [
  { name: 'Сесть за руль', x: -0.42, z: -0.05 },
  { name: 'Сесть рядом с водителем', x: 0.42, z: -0.05 },
  { name: 'Сесть сзади слева', x: -0.42, z: 0.85 },
  { name: 'Сесть сзади справа', x: 0.42, z: 0.85 },
];
export const EYE = 1.36;

const HALF_WIDTH = 0.93;
const BODY = [-1.1, 0, 1.1]; // круги вдоль кузова

/** Точка в осях машины → мир. */
export function toWorld(s, x, z, y = 0) {
  const cos = Math.cos(s.yaw);
  const sin = Math.sin(s.yaw);
  return { x: s.x + cos * x + sin * z, y: s.y + y, z: s.z - sin * x + cos * z };
}

export function createCar(world) {
  const fresh = () => ({
    x: PARKING.x, y: world.groundAt(PARKING.x, PARKING.z), z: PARKING.z, yaw: PARKING.yaw,
    speed: 0, steer: 0, roll: 0, slip: 0, fuel: CAR.startFuel, lights: false, seats: [null, null, null, null],
  });
  const state = fresh();
  // Три коробки кузова: об них упирается игрок. «glass» — взгляд сквозь окна проходит.
  const boxes = BODY.map(() => ({ material: 'glass', car: true, min: {}, max: {} }));
  world.boxes.push(...boxes);

  function placeBoxes() {
    boxes.forEach((b, i) => {
      const p = toWorld(state, 0, BODY[i]);
      Object.assign(b.min, { x: p.x - 0.82, y: state.y, z: p.z - 0.82 });
      Object.assign(b.max, { x: p.x + 0.82, y: state.y + 1.35, z: p.z + 0.82 });
    });
  }
  placeBoxes();

  const near = (pos) => world.around?.(pos, 4) ?? world.boxes;

  /** Упирается ли кузов во что-нибудь в положении s. */
  function collides(s, blockers) {
    let solid = world.boxes;
    if (world.trunks) {
      // Ствол, в котором машина уже оказалась (старое сохранение), не держит её.
      const clear = (b) => !BODY.some((z) => {
        const p = toWorld(state, 0, z);
        return Math.hypot(p.x - Math.max(b.min.x, Math.min(p.x, b.max.x)), p.z - Math.max(b.min.z, Math.min(p.z, b.max.z))) < HALF_WIDTH;
      });
      solid = solid.concat(world.trunks(s.x, s.z, 4).filter(clear));
    }
    for (const z of BODY) {
      const p = toWorld(s, 0, z);
      if (Math.abs(p.x) > HALF_SIZE - HALF_WIDTH || Math.abs(p.z) > HALF_SIZE - HALF_WIDTH) return true;
      if ((world.waterAt?.(p.x, p.z) ?? 0) > CAR.ford) return true;
      if (blockers.some((o) => Math.hypot(p.x - o.x, p.z - o.z) < HALF_WIDTH + o.r)) return true;
      for (const b of solid) {
        if (b.car || b.max.y < s.y + 0.4 || b.min.y > s.y + 1.5) continue;
        const dx = p.x - Math.max(b.min.x, Math.min(p.x, b.max.x));
        const dz = p.z - Math.max(b.min.z, Math.min(p.z, b.max.z));
        if (dx * dx + dz * dz < HALF_WIDTH * HALF_WIDTH) return true;
      }
    }
    return false;
  }

  /** Насколько глубоко кузов влез в препятствие: обычная езда сюда не доводит. */
  function wedged(s) {
    const solid = world.trunks ? world.boxes.concat(world.trunks(s.x, s.z, 4)) : world.boxes;
    const deep = HALF_WIDTH - 0.3;
    return BODY.some((z) => {
      const p = toWorld(s, 0, z);
      return solid.some((b) => !b.car && b.max.y >= s.y + 0.4 && b.min.y <= s.y + 1.5 &&
        Math.hypot(p.x - Math.max(b.min.x, Math.min(p.x, b.max.x)), p.z - Math.max(b.min.z, Math.min(p.z, b.max.z))) < deep);
    });
  }

  /** Переставляет застрявшую машину на ближайшее чистое место. */
  function unwedge() {
    for (let r = 0.25; r <= 6; r += 0.25) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const x = state.x + Math.cos(a) * r;
        const z = state.z + Math.sin(a) * r;
        const next = { ...state, x, z, y: world.groundAt(x, z) };
        if (collides(next, []) || wedged(next)) continue;
        Object.assign(state, { x, y: next.y, z, speed: 0, slip: 0 });
        placeBoxes();
        return true;
      }
    }
    return false;
  }

  const towardZero = (v, step) => (Math.abs(v) <= step ? 0 : v - Math.sign(v) * step);

  /** input: { throttle: -1…1, steer: -1…1 } от водителя. blockers: [{x,z,r}]. */
  function update(dt, input = {}, blockers = []) {
    const driven = state.seats[0] !== null;
    const throttle = driven ? input.throttle ?? 0 : 0;
    const steer = driven ? input.steer ?? 0 : 0;
    const engine = state.fuel > 0;
    // Жмут на газ, а машина сидит в препятствии — выталкиваем.
    if (Math.abs(throttle) > 0.05 && wedged(state)) unwedge();

    const surface = SURFACES[surfaceAt(state.x, state.z, Boolean(world.wet?.()))];
    const top = CAR.maxSpeed * surface.top;
    const pull = CAR.accel * surface.pull;
    state.steer += Math.max(-CAR.steerRate * dt, Math.min(CAR.steerRate * dt, steer - state.steer));
    if (throttle > 0.05) {
      if (state.speed < 0) state.speed = towardZero(state.speed, CAR.brake * dt);
      else if (!engine) state.speed = towardZero(state.speed, CAR.friction * dt);
      else if (state.speed > top * throttle) state.speed = Math.max(top * throttle, state.speed - CAR.friction * dt);
      else state.speed = Math.min(top * throttle, state.speed + pull * dt);
    } else if (throttle < -0.05) {
      if (state.speed > 0) state.speed = towardZero(state.speed, CAR.brake * dt);
      else if (engine) state.speed = Math.max(CAR.maxReverse * throttle, state.speed - pull * 0.6 * dt);
      else state.speed = towardZero(state.speed, CAR.friction * dt);
    } else state.speed = towardZero(state.speed, CAR.friction * dt);

    if (state.speed !== 0 || state.slip !== 0) {
      const next = { ...state };
      // Чем быстрее, тем меньше поворачиваются колёса: не дёргает на дороге.
      const lock = CAR.maxSteer / (1 + Math.abs(state.speed) / CAR.softSteer);
      const turn = -(state.speed * Math.tan(state.steer * lock) / CAR.wheelbase);
      next.yaw = state.yaw + turn * dt;
      // Колёса не держат — корму и весь кузов несёт наружу поворота.
      const side = state.speed * turn;
      const excess = Math.sign(side) * Math.max(0, Math.abs(side) - surface.grip);
      next.slip = towardZero(state.slip + excess * dt, surface.grip * 0.45 * dt);
      next.slip = Math.max(-CAR.maxSlip, Math.min(CAR.maxSlip, next.slip));
      next.x = state.x + (-Math.sin(next.yaw) * state.speed + Math.cos(next.yaw) * next.slip) * dt;
      next.z = state.z + (-Math.cos(next.yaw) * state.speed - Math.sin(next.yaw) * next.slip) * dt;
      next.y = world.groundAt(next.x, next.z);
      // Зверь, прижавшийся к кузову, не держит: отъехать от него можно всегда.
      const holding = blockers.filter((o) => BODY.some((z) => {
        const was = toWorld(state, 0, z);
        const will = toWorld(next, 0, z);
        const gap = Math.hypot(will.x - o.x, will.z - o.z);
        return gap < HALF_WIDTH + o.r && gap < Math.hypot(was.x - o.x, was.z - o.z);
      }));
      if (collides(next, holding)) state.speed = state.slip = 0;
      else {
        Object.assign(state, { x: next.x, y: next.y, z: next.z, yaw: next.yaw, slip: next.slip });
        state.roll += state.speed * dt / 0.36;
        // В горку тяжелее, под горку разгоняет. Стоящую машину уклон не трогает.
        const front = toWorld(state, 0, -1.3);
        const back = toWorld(state, 0, 1.3);
        const grade = Math.max(-0.3, Math.min(0.3, (world.groundAt(front.x, front.z) - world.groundAt(back.x, back.z)) / 2.6));
        if (state.speed !== 0) state.speed -= grade * CAR.slope * dt;
        placeBoxes();
      }
    }
    if (driven && engine) {
      const used = state.speed ? CAR.moveFuel + Math.abs(state.speed) * CAR.speedFuel : CAR.idleFuel;
      state.fuel = Math.max(0, state.fuel - used * dt);
    }
  }

  const seatOf = (id) => state.seats.indexOf(id);

  /** Свободное место, у которого сейчас стоит игрок (не через стену). */
  function nearestSeat(pos) {
    let best = -1;
    let bestDistance = 1.9;
    SEATS.forEach((seat, i) => {
      if (state.seats[i] !== null) return;
      const door = toWorld(state, Math.sign(seat.x) * 1.35, seat.z);
      const d = Math.hypot(door.x - pos.x, door.z - pos.z);
      if (d >= bestDistance || Math.abs(pos.y - state.y) > 1) return;
      const chest = { x: pos.x, y: pos.y + 1, z: pos.z };
      if (!lineOfSight(chest, toWorld(state, seat.x, seat.z, 1), near(pos))) return;
      best = i;
      bestDistance = d;
    });
    return best;
  }

  function enter(seat, id) {
    if (state.seats[seat] !== null || seatOf(id) >= 0) return false;
    state.seats[seat] = id;
    return true;
  }

  /** Возвращает, где оказался вышедший, или null — выйти нельзя. */
  function exit(id, force = false) {
    const seat = seatOf(id);
    if (seat < 0 || (!force && Math.abs(state.speed) > CAR.exitSpeed)) return null;
    const { x, z } = SEATS[seat];
    const side = Math.sign(x);
    const tries = [
      [side * 1.4, z], [-side * 1.4, z], [side * 1.4, z + 0.9], [side * 1.4, z - 0.9],
      [0, 2.45], [0, -2.45], [side * 2, z],
    ];
    const out = (p) => {
      state.seats[seat] = null;
      return p;
    };
    for (const [tx, tz] of tries) {
      const p = toWorld(state, tx, tz);
      p.y = world.groundAt(p.x, p.z) + 0.02;
      const chest = { x: p.x, y: p.y + 1, z: p.z };
      if (isFree(p, PLAYER.halfWidth, PLAYER.standHeight, near(p)) &&
          lineOfSight(chest, toWorld(state, x, z, 1), near(p))) {
        return out(p);
      }
    }
    // У дверей всё занято (прижались к стене, деревья) — не запираем человека в машине.
    const beside = toWorld(state, side * 1.4, z);
    beside.y = world.groundAt(beside.x, beside.z) + 0.02;
    const spot = freeSpot(beside, PLAYER.halfWidth, PLAYER.standHeight, near(beside), world.groundAt);
    return spot ? out(spot) : null;
  }

  /** Заправить канистрой из инвентаря. */
  function refuel(inv) {
    const index = indexOfKind(inv, 'fuel');
    if (index < 0 || state.fuel > 99) return false;
    removeItem(inv, index);
    state.fuel = Math.min(100, state.fuel + CAR.canister);
    return true;
  }

  return {
    state, boxes, update, nearestSeat, enter, exit, refuel, seatOf, collides,
    /** Точки кузова для дверей: ворота не закроются сквозь машину. */
    bodyPoints: () => [-1.7, -0.9, 0, 0.9, 1.7].map((z) => ({ pos: toWorld(state, 0, z), crouching: false })),
    /** Гость повторяет машину хоста вместе со скоростью. */
    sync(next) {
      Object.assign(state, next);
      placeBoxes();
    },
    restore(saved) {
      Object.assign(state, fresh(), saved);
      state.speed = state.slip = 0;
      placeBoxes();
    },
    reset() {
      Object.assign(state, fresh());
      placeBoxes();
    },
  };
}
