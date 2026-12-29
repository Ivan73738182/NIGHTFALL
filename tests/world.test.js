import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER, TICK } from '../src/config.js';
import { isFree } from '../src/player/collision.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { createWorld } from '../src/world/collision.js';

const idle = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };

function openAll(world) {
  for (const d of world.doors.list) world.doors.set(d.def.id, true);
  world.doors.update(2);
}

/** Ведёт игрока по точкам настоящей физикой. */
function walk(world, p, points) {
  for (const [x, z] of points) {
    let ticks = 0;
    while (Math.hypot(x - p.pos.x, z - p.pos.z) > 0.15) {
      const yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z));
      stepPlayer(p, { ...idle, yaw, moveY: 0.7 }, TICK, world.boxes, world.groundAt);
      assert.ok(++ticks < 900, `застрял у ${p.pos.x.toFixed(2)}, ${p.pos.y.toFixed(2)}, ${p.pos.z.toFixed(2)} по пути к ${x}, ${z}`);
    }
  }
  return p;
}

const height = (p, y) => assert.ok(Math.abs(p.pos.y - y) < 0.03, `высота ${p.pos.y}, ждали ${y}`);

test('появление внутри дома и свободно', () => {
  const world = createWorld();
  assert.ok(isFree(world.spawn, PLAYER.halfWidth, PLAYER.standHeight, world.boxes));
});

test('первый этаж: все комнаты', () => {
  const w = createWorld();
  openAll(w);
  const p = createPlayer(w.spawn);
  walk(w, p, [[-2.4, -11.4], [0, -11.4], [0, -10.4], [2.6, -10.4], [3.5, -11.3], [6.4, -11.3], [6.2, -12.4],
    [6.2, -14], [6, -17], [6.2, -14], [6.2, -12.4], [3.5, -11.3], [2.6, -10.4], [0, -10.4],
    [0, -16.4], [2.3, -16.4], [3, -16], [2.3, -16.4], [0, -16.5], [0, -19], [0, -17.6], [-2.4, -17.6]]);
  height(p, 0.012);
});

test('в подвал и обратно, обе комнаты подвала', () => {
  const w = createWorld();
  openAll(w);
  const p = createPlayer(w.spawn);
  walk(w, p, [[0, -11.5], [0, -17.6], [-2.2, -17.6], [-2.2, -15.8], [-7.2, -15.8]]);
  height(p, -3);
  walk(w, p, [[-7, -14], [-4, -12], [-0.8, -12], [1.2, -12], [5, -13], [5, -17], [1.2, -12], [-0.8, -12],
    [-4, -12], [-7, -14], [-7.2, -15.8], [-2.2, -15.8]]);
  height(p, 0.012);
});

test('на второй этаж, все комнаты и обратно', () => {
  const w = createWorld();
  openAll(w);
  const p = createPlayer(w.spawn);
  walk(w, p, [[0, -11.5], [0, -17.6], [-2.2, -17.6], [-2.2, -19.15], [-7.2, -19.15]]);
  height(p, 3.2);
  walk(w, p, [[-7.2, -17.5], [-2.3, -17.6], [0, -17.6], [0, -11.5], [-2.3, -11.4], [-4, -10], [-2.3, -11.4],
    [0, -11], [2.4, -10.9], [4.5, -11], [2.4, -10.9], [0, -11], [0, -17], [2.4, -16.9], [4.5, -16.5],
    [2.4, -16.9], [0, -17], [-2.3, -17.6], [-7.2, -17.5], [-7.2, -19.15], [-2, -19.15]]);
  height(p, 0.012);
});

test('на крыльцо, во двор и в гараж', () => {
  const w = createWorld();
  openAll(w);
  const p = createPlayer(w.spawn);
  walk(w, p, [[0, -11.5], [0, -9], [0, -7], [0, -4], [0, -1], [0, -4], [5, -5], [11.25, -7.5], [11.25, -12]]);
  height(p, 0.014);
});

test('закрытые двери не пропускают, открытые пропускают', () => {
  for (const door of createWorld().doors.list) {
    const d = door.def;
    for (const open of [false, true]) {
      const w = createWorld();
      w.doors.set(d.id, open);
      w.doors.update(2);
      const along = d.id === 'front' ? 0 : d.at + 0.05;
      const start = d.axis === 'x' ? { x: along, z: d.fixed + 0.6 } : { x: d.fixed + 0.6, z: along };
      const yaw = d.axis === 'x' ? 0 : Math.PI / 2;
      const p = createPlayer({ ...start, y: d.y + (d.outer ? 0.07 : 0.02) });
      for (let i = 0; i < 36; i++) stepPlayer(p, { ...idle, yaw, moveY: 1 }, TICK, w.around(p.pos), w.groundAt);
      const passed = (d.axis === 'x' ? p.pos.z : p.pos.x) < d.fixed - 0.2;
      assert.equal(passed, open, `${d.id} open=${open} pos=${JSON.stringify(p.pos)}`);
    }
  }
});

test('дверь не закрывается на игроке, кнопка находит дверь перед ним', () => {
  const w = createWorld();
  w.doors.set('front', true);
  w.doors.update(2);
  const inDoorway = createPlayer({ x: 0, y: 0.012, z: -8.125 });
  assert.equal(w.doors.set('front', false, [inDoorway]), false);
  assert.equal(w.doors.target({ x: 0, y: 0, z: -9.3 }, Math.PI).def.id, 'front');
  assert.equal(w.doors.target({ x: -4, y: 0, z: -11.5 }, 0), null);
});

test('стены дома и граница участка твёрдые', () => {
  const w = createWorld();
  const push = (p, yaw, seconds) => {
    for (let i = 0; i < seconds / TICK; i++) {
      stepPlayer(p, { ...idle, yaw, moveY: 1, run: true }, TICK, w.boxes, w.groundAt);
    }
    return p;
  };
  assert.ok(push(createPlayer({ x: 4.7, y: 0, z: -4 }), 0, 2).pos.z > -8.1);
  assert.ok(push(createPlayer({ x: 0, y: 0, z: 236 }), Math.PI, 8).pos.z < 240);
});
