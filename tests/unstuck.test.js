import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSession } from '../src/game/session.js';
import { PLAYER } from '../src/config.js';
import { box, isFree } from '../src/player/collision.js';
import { pushOut } from '../src/world/unstuck.js';

const half = PLAYER.halfWidth;
const tall = PLAYER.standHeight;
const flat = () => 0;

test('из ствола выталкивает рядом, свободного не трогает', () => {
  const tree = [box(0, 0, 0, 0.8, 4, 0.8)];
  const pos = { x: 0.1, y: 0, z: 0 };
  assert.ok(pushOut(pos, half, tall, tree, flat));
  assert.ok(isFree(pos, half, tall, tree));
  assert.ok(Math.hypot(pos.x, pos.z) < 1.2);
  const free = { x: 3, y: 0, z: 3 };
  assert.equal(pushOut(free, half, tall, tree, flat), false);
  assert.deepEqual(free, { x: 3, y: 0, z: 3 });
});

test('сквозь соседнюю стену не выталкивает', () => {
  const wall = box(1, 0, 0, 0.2, 3, 8);
  const car = box(0.1, 0, 0, 1.4, 1.35, 1.4);
  const pos = { x: 0.5, y: 0, z: 0 };
  assert.ok(pushOut(pos, half, tall, [wall, car], flat));
  assert.ok(pos.x < 0.9, `оказался за стеной: ${pos.x}`);
});

test('зажатого со всех сторон выводит наружу', () => {
  const cage = [box(0.65, 0, 0, 0.5, 3, 2), box(-0.65, 0, 0, 0.5, 3, 2), box(0, 0, 0.65, 2, 3, 0.5), box(0, 0, -0.65, 2, 3, 0.5)];
  const pos = { x: 0, y: 0, z: 0 };
  assert.ok(pushOut(pos, half, tall, cage, flat));
  assert.ok(Math.max(Math.abs(pos.x), Math.abs(pos.z)) > 1);
});

function game() {
  const s = createSession();
  s.clear();
  const p = s.addPlayer('me', 0);
  return { s, p };
}
const idle = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };
const clear = (s, p) => isFree(p.body.pos, half, tall, s.world.around(p.body.pos));

test('машина наехала на игрока — его выталкивает', () => {
  const { s, p } = game();
  Object.assign(s.car.state, { x: 30, z: 30, y: s.world.groundAt(30, 30), yaw: 0 });
  s.car.sync(s.car.state);
  Object.assign(p.body.pos, { x: 30.1, y: s.car.state.y, z: 30 });
  assert.ok(!clear(s, p));
  s.step(1 / 60, { me: idle });
  assert.ok(clear(s, p), JSON.stringify(p.body.pos));
});

test('машина, влезшая в препятствие, выезжает', () => {
  const { s } = game();
  // Носом в стену дома.
  Object.assign(s.car.state, { x: 0, z: -8, y: 0, yaw: 0 });
  s.car.sync(s.car.state);
  s.car.enter(0, 'me');
  for (let i = 0; i < 120; i++) s.car.update(1 / 60, { throttle: -1 }, []);
  assert.ok(Math.hypot(s.car.state.x, s.car.state.z + 8) > 1);
});

test('от прижавшегося зверя можно отъехать, сквозь него — нельзя', () => {
  for (const [at, moves] of [[{ x: 30, z: 28.2, r: 0.5 }, true], [{ x: 30, z: 31.8, r: 0.5 }, false]]) {
    const { s } = game();
    Object.assign(s.car.state, { x: 30, z: 30, y: s.world.groundAt(30, 30), yaw: 0 });
    s.car.sync(s.car.state);
    s.car.enter(0, 'me');
    for (let i = 0; i < 60; i++) s.car.update(1 / 60, { throttle: -1 }, [at]); // назад, в сторону +z
    assert.equal(s.car.state.z > 30.3, moves, `${at.z}: ${s.car.state.z}`);
  }
});

test('Баран в стволе выталкивается', () => {
  const { s } = game();
  const [trunk] = s.world.trunks(60, 60, 30);
  s.home.data.time = 23;
  s.ram.update = () => null;
  s.ram.state = 'roam';
  const x = (trunk.min.x + trunk.max.x) / 2;
  const z = (trunk.min.z + trunk.max.z) / 2;
  Object.assign(s.ram.pos, { x, z, y: s.world.groundAt(x, z) });
  s.step(1 / 60, { me: idle });
  assert.ok(Math.hypot(s.ram.pos.x - x, s.ram.pos.z - z) > 0.2);
});
