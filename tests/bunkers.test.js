import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { benchNear } from '../src/craft/recipes.js';
import { CONTAINERS, containerAt } from '../src/items/loot.js';
import { isFree } from '../src/player/collision.js';
import { applyRoom, captureRoom } from '../src/save/snapshot.js';
import { createWorld } from '../src/world/collision.js';
import { BUNKERS, mapPoint, ROOM } from '../src/world/plan/bunkers.js';
import { MAP_SIZE, mapPixels } from '../src/world/plan/mapdata.js';
import { handMesh } from '../src/player/handshape.js';

const world = createWorld();
const free = (pos) => isFree({ x: pos.x, y: pos.y + 0.03, z: pos.z }, 0.28, 1.7, world.around(pos));

test('у каждого тайного места есть свободный люк на земле и свободный вход внизу', () => {
  assert.equal(BUNKERS.length, 6);
  for (const b of BUNKERS) {
    assert.ok(b.hatch, b.id);
    assert.ok(free(b.hatch), `${b.id}: люк занят`);
    assert.ok(free(b.entry), `${b.id}: вход занят`);
    assert.equal(world.groundAt(b.entry.x, b.entry.z), 0);
    assert.ok(Math.abs(world.groundAt(b.hatch.x, b.hatch.z) - b.hatch.y) < 0.3, b.id);
  }
});

test('каждый тайник в комнате можно открыть, подойдя спереди', () => {
  for (const b of BUNKERS) {
    assert.equal(b.containers.length, 3);
    for (const c of b.containers) {
      assert.ok(CONTAINERS.includes(c));
      const cx = (c.box.min.x + c.box.max.x) / 2;
      const cz = (c.box.min.z + c.box.max.z) / 2;
      const side = c.box.max.x - b.origin.x > ROOM.w / 2 - 0.2;
      const pos = side ? { x: c.box.min.x - 0.6, y: 0.012, z: cz } : { x: cx, y: 0.012, z: c.box.min.z - 0.6 };
      const yaw = side ? -Math.PI / 2 : Math.PI;
      assert.equal(containerAt({}, pos, yaw, world.around(pos))?.id, c.id);
      assert.ok(free(pos), c.id);
    }
  }
  assert.ok(benchNear({ ...BUNKERS[0].entry, x: BUNKERS[0].origin.x + 2.9, z: BUNKERS[0].origin.z - 1.7 }));
});

test('люк: спускаемся, место на карте, монстр внизу не чует, поднимаемся обратно', () => {
  const s = createSession();
  s.addPlayer('me', 0);
  s.restart(5);
  const p = s.players.get('me');
  const bunker = BUNKERS[0];
  const use = () => {
    const found = s.prompt('me');
    s.act('me', { type: 'use', key: found.key });
    return found.key;
  };
  Object.assign(p.body.pos, { x: bunker.hatch.x, y: bunker.hatch.y + 0.012, z: bunker.hatch.z });
  assert.equal(use(), 'hatch:forest');
  assert.deepEqual(p.body.pos, bunker.entry);
  assert.equal(s.home.data.found.forest, 1);
  assert.equal(mapPoint(p.body.pos), bunker.hatch);
  for (let i = 0; i < 200; i++) s.step(0.1);
  assert.ok(Math.abs(p.body.pos.x - bunker.entry.x) < 0.01 && Math.abs(p.body.pos.y) < 0.05, 'стоит на полу бункера');
  assert.notEqual(s.monster.focus, 'me');
  assert.equal(use(), 'up:forest');
  assert.ok(Math.hypot(p.body.pos.x - bunker.hatch.x, p.body.pos.z - bunker.hatch.z) < 0.01);
  s.restart(6);
  assert.equal(s.home.data.found, undefined);
});

test('старое сохранение получает карту, новое не навязывает выброшенную', () => {
  const s = createSession();
  s.addPlayer('me', 0);
  s.restart(1);
  const me = s.players.get('me');
  const slot = me.inventory.slots.findIndex((i) => i?.kind === 'map');
  assert.equal(slot, 2);
  me.inventory.slots[slot] = null;
  const save = captureRoom(s, { me: 0 }, 'me', 1);
  const load = (data) => {
    const next = createSession();
    next.addPlayer('me', 0);
    next.restart(2);
    applyRoom(next, data, 'me');
    return next.players.get('me').inventory.slots.filter((i) => i?.kind === 'map').length;
  };
  assert.equal(load(save), 0);
  delete save.world.maps;
  assert.equal(load(save), 1);
});

test('карта мира рисуется целиком, рука лёгкая', () => {
  const pixels = mapPixels();
  assert.equal(pixels.length, MAP_SIZE * MAP_SIZE * 4);
  assert.ok(pixels.every((v, i) => i % 4 !== 3 || v === 255));
  const { body, band } = handMesh();
  for (const part of [body, band]) {
    assert.ok(part.positions.every(Number.isFinite));
    assert.equal(part.positions.length, part.colors.length);
    assert.ok(part.positions.length / 9 < 1200, `${part.positions.length / 9}`);
  }
  // Просто брус: без пальцев, поперёк не толще самой руки.
  assert.ok(body.positions.every((v, i) => i % 3 === 2 || Math.abs(v) < 0.031));
});
