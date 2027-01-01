import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createNav } from '../src/monster/nav.js';
import { createMonster, outside } from '../src/monster/brain.js';
import { MONSTER } from '../src/monster/config.js';
import { RAM } from '../src/monster/ramconfig.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { createWorld } from '../src/world/collision.js';
import { planChunks } from '../src/world/plan/chunks.js';
import { FORDS, LAKES, RIVERS, WATER_LEVEL, ZONES, zoneAt } from '../src/world/plan/geography.js';
import { groundHeight, HALF_SIZE, waterDepth } from '../src/world/plan/terrain.js';

const world = createWorld();

test('карта стала 480 × 480, участок у дома не изменился', () => {
  assert.equal(HALF_SIZE, 240);
  // Эталоны сняты со старой карты 60 × 60.
  const old = (x, z) => Math.sin(x * 0.21) * Math.cos(z * 0.17) * 0.55 + Math.sin(x * 0.53 + z * 0.41) * 0.16
    + Math.cos(z * 0.77 - x * 0.29) * 0.07;
  assert.ok(Math.abs(groundHeight(-29, 29) - old(-29, 29)) < 1e-9);
  assert.equal(groundHeight(0, -12), 0);
  assert.equal(zoneAt(0, 0), 'home');
  assert.equal(waterDepth(0, -12), 0);
});

test('есть все зоны, холмы заметные, а склоны проходимые', () => {
  const seen = new Set();
  let highest = 0;
  let steepest = 0;
  for (let x = -236; x <= 236; x += 3) {
    for (let z = -236; z <= 236; z += 3) {
      seen.add(zoneAt(x, z));
      const h = groundHeight(x, z);
      highest = Math.max(highest, h);
      steepest = Math.max(steepest, Math.abs(groundHeight(x + 1, z) - h), Math.abs(groundHeight(x, z + 1) - h));
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(ZONES).sort());
  assert.ok(highest > 6, `высота ${highest}`);
  assert.ok(steepest < 0.75, `уклон ${steepest}`);
});

test('в реках и озёрах есть вода, а броды мелкие', () => {
  for (const lake of LAKES) assert.ok(waterDepth(lake.x, lake.z) > 0.7, lake.name);
  for (const river of RIVERS) {
    const [ax, az] = river.points[1];
    assert.ok(groundHeight(ax, az) < WATER_LEVEL, river.name);
  }
  for (const ford of FORDS) assert.ok(waterDepth(ford.x, ford.z) < 0.35, `брод ${ford.x}`);
});

test('по всей карте можно идти и не провалиться', () => {
  for (const [sx, sz, yaw] of [[60, 0, -Math.PI / 2], [-60, -60, Math.PI / 4], [150, 150, 0], [-200, -200, Math.PI]]) {
    const p = createPlayer({ x: sx, y: groundHeight(sx, sz) + 0.02, z: sz });
    for (let i = 0; i < 1200; i++) {
      stepPlayer(p, { moveX: 0, moveY: 1, yaw, run: true }, 1 / 60, world.boxes, world.groundAt);
      assert.ok(p.pos.y >= groundHeight(p.pos.x, p.pos.z) - 0.01);
    }
    assert.ok(Math.hypot(p.pos.x - sx, p.pos.z - sz) > 20, `ушёл от ${sx},${sz}`);
  }
});

test('граница мира не выпускает даже с вершины холма', () => {
  const p = createPlayer({ x: 238, y: groundHeight(238, -100) + 0.02, z: -100 });
  for (let i = 0; i < 600; i++) stepPlayer(p, { moveX: 1, moveY: 0, yaw: 0 }, 1 / 60, world.boxes, world.groundAt);
  assert.ok(p.pos.x <= HALF_SIZE);
});

test('монстр строит путь вдали от дома и не лезет в глубокую воду', () => {
  const nav = createNav(world.boxes, world.groundAt, world.waterAt);
  const lake = LAKES[0];
  assert.equal(nav.isFreeAt(lake.x, lake.z), false);
  const path = nav.findPath({ x: 100, z: -92 }, { x: 190, z: -92 });
  assert.ok(path.length > 0);
  for (const p of path) assert.ok(waterDepth(p.x, p.z) < 0.7);
  const long = nav.findPath({ x: -200, z: -200 }, { x: 200, z: 200 });
  assert.ok(long.length > 0, 'дальняя цель — идёт по частям');
});

test('большой монстр сторожит только у дома и за границу не выходит', () => {
  const m = createMonster({ ...world, hour: () => 23 });
  const target = {
    pos: { x: 180, y: groundHeight(180, 60), z: 60 }, vel: { x: 0, y: 0, z: 0 },
    crouching: false, noise: 14, downed: false,
  };
  for (let i = 0; i < 300 * 20; i++) {
    // Жертва убегает всё дальше и шумит.
    if (i % 2000 === 0) target.pos.x = i % 4000 ? 45 : 180;
    m.update(target, 1 / 20);
    assert.ok(!outside(m.pos.x, m.pos.z, 1.5), `ушёл на ${m.pos.x.toFixed(0)}, ${m.pos.z.toFixed(0)}`);
  }
});

test('территории не пересекаются: баран не подходит туда, где ходит монстр', () => {
  assert.ok(RAM.homeRadius - MONSTER.leash >= 5);
  assert.ok(RAM.spawnFrom >= 55 && RAM.spawnClear >= 45);
});

test('куски земли: ближние подробные, дальние грубые, лишних нет', () => {
  const plan = planChunks(100, 100, 70);
  assert.ok(plan.length < 30);
  assert.equal(plan[0].step, 1);
  assert.ok(plan.some((c) => c.step === 4));
  assert.equal(planChunks(0, -10, 34)[0].step, 0.5);
});
