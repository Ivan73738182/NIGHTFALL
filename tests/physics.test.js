import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER, TICK } from '../src/config.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { LEVEL, SPAWN } from '../src/world/level.js';

const idle = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };

function run(p, cmd, seconds) {
  for (let i = 0; i < Math.round(seconds / TICK); i++) stepPlayer(p, { ...idle, ...cmd }, TICK, LEVEL);
  return p;
}

test('стоит на полу', () => {
  const p = run(createPlayer(SPAWN), {}, 1);
  assert.equal(p.pos.y, 0);
  assert.ok(p.onGround);
});

test('разгоняется плавно, бег быстрее ходьбы, тормозит до нуля', () => {
  const p = createPlayer(SPAWN);
  run(p, { moveY: 1 }, TICK);
  assert.ok(Math.abs(p.vel.z) < PLAYER.walkSpeed);
  run(p, { moveY: 1 }, 0.5);
  assert.ok(Math.abs(p.vel.z + PLAYER.walkSpeed) < 1e-6);
  run(p, { moveY: 1, run: true }, 0.5);
  assert.ok(Math.abs(p.vel.z + PLAYER.runSpeed) < 1e-6);
  run(p, {}, 0.5);
  assert.ok(Math.abs(p.vel.z) < 1e-9);
});

test('не проходит сквозь стену', () => {
  const p = run(createPlayer(SPAWN), { moveX: 1, run: true }, 5);
  assert.ok(p.pos.x <= 10 - PLAYER.halfWidth + 1e-6);
});

test('прыгает только с земли и приземляется', () => {
  const p = createPlayer(SPAWN);
  run(p, { jump: true }, TICK);
  assert.ok(!p.onGround);
  run(p, {}, 0.1);
  const before = p.vel.y;
  run(p, { jump: true }, TICK);
  assert.ok(p.vel.y < before);
  run(p, {}, 1);
  assert.equal(p.pos.y, 0);
  assert.ok(p.onGround);
});

test('в лаз можно только сидя, и там нельзя встать', () => {
  const standing = run(createPlayer({ x: 0, y: 0, z: 0 }), { moveY: 1 }, 3);
  assert.ok(standing.pos.z > -2.1);

  const p = run(createPlayer({ x: 0, y: 0, z: 0 }), { moveY: 1, crouch: true }, 2);
  assert.ok(p.pos.z < -2.5 && p.pos.z > -3.5);
  run(p, {}, 0.5);
  assert.ok(p.crouching);
  run(p, { moveY: 1 }, 2);
  assert.ok(!p.crouching);
});

test('запрыгивает на низкий ящик', () => {
  const p = createPlayer({ x: -4, y: 0, z: 3.5 });
  run(p, { moveY: 1, jump: true }, TICK);
  run(p, { moveY: 1 }, 0.45);
  run(p, {}, 1);
  assert.ok(Math.abs(p.pos.y - 0.7) < 1e-6);
});
