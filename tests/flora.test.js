import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { createNav } from '../src/monster/nav.js';
import { isFree } from '../src/player/collision.js';
import { stepPlayer, createPlayer } from '../src/player/physics.js';
import { createWorld } from '../src/world/collision.js';
import { BIG, buildModel, KINDS } from '../src/world/flora/models.js';
import { cellPlants, cellSolids, CELL, TRUNK } from '../src/world/flora/plan.js';
import { triangles } from '../src/world/flora/shapes.js';
import { barkTexture, foliageAtlas } from '../src/world/flora/textures.js';
import { visiblePlants } from '../src/world/flora/view.js';
import { waterAt, zoneAt } from '../src/world/plan/geography.js';
import { HALF_SIZE } from '../src/world/plan/terrain.js';

const cells = [];
for (let i = -HALF_SIZE / CELL; i < HALF_SIZE / CELL; i++) {
  for (let j = -HALF_SIZE / CELL; j < HALF_SIZE / CELL; j++) cells.push([i, j]);
}
const outer = cells.flatMap(([i, j]) => cellSolids(i, j)).filter((o) => Math.max(Math.abs(o.x), Math.abs(o.z)) >= 37);

test('у каждого растения есть целая геометрия, а бюджет треугольников соблюдён', () => {
  for (const kind of KINDS) {
    const near = buildModel(kind);
    for (const part of Object.values(near)) {
      const count = part.position.length / 3;
      assert.ok(part.position.every(Number.isFinite) && part.normal.every(Number.isFinite), kind);
      assert.equal(part.color.length, count * 3);
      assert.equal(part.sway.length, count);
      assert.ok(part.index.every((i) => i < count), kind);
    }
    assert.ok(triangles(near) > 0 && triangles(near) < 1000, `${kind}: ${triangles(near)}`);
    if (BIG.has(kind)) assert.ok(triangles(buildModel(kind, true)) < 200, `${kind} вдали`);
  }
  assert.ok(foliageAtlas().data.some((v) => v === 0));
  assert.equal(barkTexture().data.length, 64 * 128 * 4);
});

test('грани стволов и крон смотрят наружу, а не внутрь', () => {
  for (const kind of KINDS) {
    for (const [layer, part] of Object.entries(buildModel(kind))) {
      if (layer === 'leaves') continue; // карточки видны с двух сторон
      let inward = 0;
      for (let i = 0; i < part.index.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => part.index[i + k]);
        const at = (n) => part.position.slice(n * 3, n * 3 + 3);
        const [u, v] = [b, c].map((n) => at(n).map((x, k) => x - at(a)[k]));
        const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const normal = [0, 1, 2].map((k) => part.normal[a * 3 + k] + part.normal[b * 3 + k] + part.normal[c * 3 + k]);
        if (face.reduce((s, x, k) => s + x * normal[k], 0) < 0) inward += 1;
      }
      assert.ok(inward <= (part.index.length / 3) * 0.05, `${kind}/${layer}: ${inward} граней внутрь`);
    }
  }
});

test('лес расставлен одинаково при каждом обращении и не растёт в воде', () => {
  assert.ok(outer.length > 2000, `${outer.length}`);
  for (const o of outer) {
    assert.ok(waterAt(o.x, o.z).distance >= 1.7, `${o.kind} в воде ${o.x} ${o.z}`);
    assert.ok(Math.abs(o.x) < HALF_SIZE && Math.abs(o.z) < HALF_SIZE);
  }
  // Клетка растений выводится заново после вытеснения из кэша.
  const before = JSON.stringify(cellPlants(-8, -7));
  for (const [i, j] of cells.slice(0, 400)) cellPlants(i, j);
  assert.equal(JSON.stringify(cellPlants(-8, -7)), before);
});

test('в густом лесу деревьев намного больше, чем в редком, а в полях почти нет', () => {
  const count = {};
  const area = {};
  for (const o of outer) count[zoneAt(o.x, o.z)] = (count[zoneAt(o.x, o.z)] ?? 0) + 1;
  for (let x = -238; x < 240; x += 4) {
    for (let z = -238; z < 240; z += 4) area[zoneAt(x, z)] = (area[zoneAt(x, z)] ?? 0) + 16;
  }
  const density = (zone) => (count[zone] ?? 0) / area[zone];
  assert.ok(density('dense') > density('sparse') * 2);
  assert.ok(density('sparse') > density('field') * 5);
});

const sturdy = outer.filter((o) => o.kind === 'oak' && zoneAt(o.x, o.z) !== 'hills');

test('в ствол нельзя войти, а без стволов рядом место свободно', () => {
  const world = createWorld();
  const tree = sturdy[0];
  assert.ok(!isFree({ x: tree.x, y: tree.y + 0.05, z: tree.z }, 0.3, 1.7, world.around(tree)));
  const body = createPlayer({ x: tree.x, y: world.groundAt(tree.x, tree.z + 2), z: tree.z + 2 });
  for (let i = 0; i < 180; i++) {
    stepPlayer(body, { moveX: 0, moveY: 1, yaw: 0, run: false, jump: false, crouch: false }, 1 / 60, world.around(body.pos), world.groundAt);
    const gap = Math.max(Math.abs(body.pos.x - tree.x), Math.abs(body.pos.z - tree.z));
    assert.ok(gap > TRUNK.oak * tree.scale, `внутри ствола: ${gap}`);
  }
});

test('машина не проезжает сквозь дерево', () => {
  const session = createSession();
  const { car, world } = session;
  const tree = sturdy.find((t) => world.trunks(t.x, t.z + 4, 3).length <= 1 && waterAt(t.x, t.z).distance > 12);
  Object.assign(car.state, { x: tree.x, z: tree.z + 5, y: world.groundAt(tree.x, tree.z + 5), yaw: 0, speed: 0 });
  car.enter(0, 'me');
  for (let i = 0; i < 240; i++) car.update(1 / 60, { throttle: 1, steer: 0 });
  assert.ok(car.state.z > tree.z + 1, `проехала до ${car.state.z - tree.z}`);
});

test('монстр обходит стволы', () => {
  const world = createWorld();
  const nav = createNav(world.boxes, world.groundAt, world.waterAt, world.trunks);
  for (const tree of sturdy.slice(0, 40)) assert.ok(!nav.isFreeAt(tree.x, tree.z));
});

test('в кадр попадает ближнее подробно, дальнее упрощённо, спина пропускается', () => {
  const spot = outer.find((o) => zoneAt(o.x, o.z) === 'dense');
  const opts = { eye: spot, dir: { x: 0, z: -1 }, cone: Math.cos(1.2), far: 70, treeDetail: 30, plantRange: 34, grass: 1, bushes: 1 };
  const all = [...visiblePlants(opts)];
  const items = all.flatMap(([key, list]) => list.map((o) => ({ key, d: Math.hypot(o.x - spot.x, o.z - spot.z), dz: o.z - spot.z })));
  assert.ok(items.every((o) => o.d <= 70 && (o.d < 14 || o.dz < 4 * 1.3 + 0.01)));
  assert.ok(items.filter((o) => o.key.endsWith('far')).every((o) => o.d > 30));
  const low = visiblePlants({ ...opts, far: 34, treeDetail: 12, plantRange: 16, grass: 0.25, bushes: 0.5 });
  const size = (map) => [...map].reduce((n, [key, list]) => n + list.length * triangles(buildModel(key.split('|')[0], key.endsWith('far'))), 0);
  console.log(`# треугольников растительности в густом лесу: высокое ${size(new Map(all))}, низкое ${size(low)}`);
  assert.ok(size(low) < size(new Map(all)) * 0.6);
});
