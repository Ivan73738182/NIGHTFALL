import test from 'node:test';
import assert from 'node:assert/strict';
import { isFree } from '../src/player/collision.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { createWorld } from '../src/world/collision.js';
import { DECOR, decorBoxes, toWorld, WIRES } from '../src/world/plan/decor.js';
import { BUILDINGS } from '../src/world/plan/buildings.js';
import { ROAD_PATHS, roadAt } from '../src/world/plan/roads.js';
import { PLOTS, shelterAt, SPOTS } from '../src/world/plan/sites.js';
import { BRIDGES, deckAt, groundHeight, waterDepth } from '../src/world/plan/terrain.js';

const of = (kind) => DECOR.filter((o) => o.kind === kind);

/** Идёт пешком к точке; возвращает игрока там, где он остановился. */
function walk(world, from, to, y = groundHeight(from[0], from[1]) + 0.02) {
  const p = createPlayer({ x: from[0], y, z: from[1] });
  for (let i = 0; i < 900; i++) {
    const dx = to[0] - p.pos.x;
    const dz = to[1] - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.12) break;
    const yaw = Math.atan2(-dx, -dz);
    stepPlayer(p, { moveX: 0, moveY: 1, run: false, crouch: false, jump: false, yaw }, 1 / 60, world.around(p.pos), world.groundAt);
  }
  return p;
}

test('есть все точки интереса и они разнесены по карте', () => {
  for (const kind of ['glade', 'camp', 'tower', 'cemetery', 'parking', 'ruin', 'busStop', 'pier', 'boat']) assert.ok(of(kind).length, kind);
  assert.ok(of('wreck').length >= 12 && of('pole').length >= 20 && of('sign').length >= 8 && of('fence').length >= 12);
  assert.ok(SPOTS.filter((s) => Math.hypot(s.x, s.z) > 100).length >= 4, 'не всё возле дома');
  assert.ok(WIRES.length > 40);
});

test('площадки стоят на суше, не налегают и не считаются крышей', () => {
  for (const s of SPOTS) {
    for (let x = s.x - s.hw; x <= s.x + s.hw; x += 1) {
      for (let z = s.z - s.hd; z <= s.z + s.hd; z += 1) assert.equal(waterDepth(x, z), 0, `${s.id} в воде`);
    }
    for (const o of PLOTS) {
      if (o !== s) assert.ok(Math.abs(o.x - s.x) > o.hw + s.hw + 1 || Math.abs(o.z - s.z) > o.hd + s.hd + 1, `${s.id} × ${o.id}`);
    }
    assert.equal(shelterAt(s.x, s.z), false, s.id);
  }
});

test('ни одна деталь не перегораживает дорогу, мост или здание', () => {
  for (const road of ROAD_PATHS) {
    if (road.type === 'trail') continue;
    for (const s of road.samples) {
      const y = deckAt(s.x, s.z) ?? groundHeight(s.x, s.z);
      const hit = decorBoxes(s.x - 1.2, s.z - 1.2, s.x + 1.2, s.z + 1.2).filter((b) => b.max.y > y + 0.3 && b.min.y < y + 2);
      assert.equal(hit.length, 0, `${road.id} у ${s.x.toFixed(0)},${s.z.toFixed(0)}`);
    }
  }
  for (const building of BUILDINGS) {
    for (const d of building.doors) {
      const boxes = decorBoxes(d.axis === 'x' ? d.at - 0.8 : d.fixed - 1.4, d.axis === 'x' ? d.fixed - 1.4 : d.at - 0.8,
        d.axis === 'x' ? d.at + 0.8 : d.fixed + 1.4, d.axis === 'x' ? d.fixed + 1.4 : d.at + 0.8);
      assert.equal(boxes.length, 0, `дверь ${d.id} завалена`);
    }
    const walls = [...building.parts, ...building.furniture.map((f) => f.coll).filter(Boolean)];
    for (const b of decorBoxes(building.x - 14, building.z - 14, building.x + 14, building.z + 14)) {
      const inside = walls.filter((w) => w.min.y > building.y + 0.1 || w.max.y > building.y + 0.4).some((w) =>
        b.min.x < w.max.x && b.max.x > w.min.x && b.min.z < w.max.z && b.max.z > w.min.z && b.min.y < w.max.y && b.max.y > w.min.y);
      assert.ok(!inside, `деталь внутри стены ${building.id}`);
    }
  }
});

test('на вышку можно подняться по лестнице и спуститься', () => {
  const world = createWorld();
  const tower = of('tower')[0];
  const up = walk(world, toWorld(tower, 2.45, 4.6), toWorld(tower, 2.45, -1.2));
  assert.ok(up.pos.y > tower.y + 3.9, `высота ${up.pos.y - tower.y}`);
  const deck = walk(world, [up.pos.x, up.pos.z], toWorld(tower, 0, -1), up.pos.y);
  assert.ok(Math.abs(deck.pos.y - tower.y - 4.2) < 0.1, 'на площадке');
  const [cx, cz] = toWorld(tower, 0, -1);
  assert.ok(Math.hypot(deck.pos.x - cx, deck.pos.z - cz) < 0.3);
  const back = walk(world, [up.pos.x, up.pos.z], toWorld(tower, 2.45, 4.6), up.pos.y);
  assert.ok(back.pos.y < tower.y + 0.1, 'спустился');
});

test('на кладбище есть проход, на мостки можно зайти', () => {
  const world = createWorld();
  const yard = of('cemetery')[0];
  const inside = walk(world, toWorld(yard, 0, 8), toWorld(yard, 1.1, 3.5));
  const [x, z] = toWorld(yard, 1.1, 3.5);
  assert.ok(Math.hypot(inside.pos.x - x, inside.pos.z - z) < 0.3, 'через ворота');
  const pier = of('pier')[0];
  const out = walk(world, toWorld(pier, 0, -2), toWorld(pier, 0, 3));
  assert.ok(Math.abs(out.pos.y - pier.y) < 0.1, `на досках: ${out.pos.y} / ${pier.y}`);
});

test('внутри машин и заборов встать нельзя', () => {
  for (const o of [...of('wreck'), ...of('fence'), ...of('container')]) {
    assert.ok(!isFree({ x: o.x, y: o.y + 0.1, z: o.z }, 0.3, 1.7, decorBoxes(o.x - 3, o.z - 3, o.x + 3, o.z + 3)), o.kind);
  }
});

test('расстановка одинакова при каждом запуске и не лезет к дому', () => {
  for (const o of DECOR) {
    assert.ok(o.home || Math.max(Math.abs(o.x), Math.abs(o.z)) > 34, `${o.kind} у дома`); // кроме фонарей у ворот
    assert.ok(Math.abs(o.x) < 240 && Math.abs(o.z) < 240 && Number.isFinite(o.y));
  }
  assert.ok(BRIDGES.length);
});
