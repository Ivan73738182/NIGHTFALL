import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER, TICK } from '../src/config.js';
import { isFree } from '../src/player/collision.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { createWorld } from '../src/world/collision.js';

const world = createWorld();
const idle = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };

/** Ведёт игрока по точкам настоящей физикой. */
function walk(p, points) {
  for (const [x, z] of points) {
    let ticks = 0;
    while (Math.hypot(x - p.pos.x, z - p.pos.z) > 0.15) {
      const yaw = Math.atan2(-(x - p.pos.x), -(z - p.pos.z));
      stepPlayer(p, { ...idle, yaw, moveY: 0.7 }, TICK, world.boxes, world.groundAt);
      assert.ok(++ticks < 900, `застрял у ${p.pos.x.toFixed(2)}, ${p.pos.z.toFixed(2)} по пути к ${x}, ${z}`);
    }
  }
  return p;
}

const PATH = [[0, 22], [-3, 15], [2.5, 8], [1, 1], [0, -4], [0, -9.8]];

test('появление свободно', () => {
  assert.ok(isFree(world.spawn, PLAYER.halfWidth, PLAYER.standHeight, world.boxes));
});

test('по тропинке до дома и внутрь, во все комнаты первого этажа', () => {
  const p = walk(createPlayer(world.spawn), PATH);
  assert.equal(p.pos.y, 0);
  walk(p, [[0, -10.5], [2.2, -10.5], [0, -10.5], [0, -15.5], [2.6, -15.5], [0, -15.5]]);
  walk(p, [[0, -15], [-2.5, -15], [-2.9, -12.3], [-2.9, -10.6], [-2.2, -10], [0, -9.8]]);
});

test('по лестнице на второй этаж и обратно', () => {
  const p = walk(createPlayer(world.spawn), PATH);
  walk(p, [[0, -15], [-2.5, -15], [-3.6, -12.3], [-5.1, -12.4], [-5.1, -17.4]]);
  assert.ok(Math.abs(p.pos.y - 3.1) < 1e-6, `высота ${p.pos.y}`);
  walk(p, [[-2, -17], [0, -15.5], [2.5, -15.5], [0, -15.5], [0, -10.5], [3, -11.3]]);
  assert.ok(Math.abs(p.pos.y - 3.1) < 1e-6);
  walk(p, [[0, -10.5], [-2, -17], [-5.1, -17.4], [-5.1, -12.4]]);
  assert.equal(p.pos.y, 0);
});

test('стены дома и граница участка твёрдые', () => {
  const push = (p, yaw, seconds) => {
    for (let i = 0; i < seconds / TICK; i++) {
      stepPlayer(p, { ...idle, yaw, moveY: 1, run: true }, TICK, world.boxes, world.groundAt);
    }
    return p;
  };
  assert.ok(push(createPlayer({ x: 3, y: 0, z: -6 }), 0, 2).pos.z > -7.9);
  assert.ok(push(createPlayer(world.spawn), Math.PI, 8).pos.z < 30);
});

test('на неровной земле игрок не проваливается', () => {
  const p = createPlayer(world.spawn);
  walk(p, [[0, 22], [-3, 15], [2.5, 8]]);
  assert.ok(Math.abs(p.pos.y - world.groundAt(p.pos.x, p.pos.z)) < 0.36);
  assert.ok(p.pos.y >= world.groundAt(p.pos.x, p.pos.z) - 1e-9);
});
