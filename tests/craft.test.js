import test from 'node:test';
import assert from 'node:assert/strict';
import { BENCHES, benchNear, craft, have, missing, RECIPES, REPAIRS, spend } from '../src/craft/recipes.js';
import { createSession } from '../src/game/session.js';
import { addItem, createInventory } from '../src/items/inventory.js';
import { lampLit, STREET_LAMPS } from '../src/world/plan/lamps.js';
import { MONSTER } from '../src/monster/config.js';
import { TICK } from '../src/config.js';

let next = 1;
const create = (kind) => ({ id: next++, kind });
const bag = (list) => {
  const inv = createInventory();
  for (const [kind, n] of Object.entries(list)) for (let i = 0; i < n; i++) addItem(inv, create(kind));
  return inv;
};

test('крафт списывает ровно столько, сколько нужно', () => {
  const inv = bag({ cloth: 4, plastic: 2 });
  assert.equal(craft(inv, 'medkit', create), 'ok');
  assert.equal(have(inv, 'medkit'), 1);
  assert.equal(have(inv, 'cloth'), 1);
  assert.equal(have(inv, 'plastic'), 1);
});

test('не хватает — ничего не тратится', () => {
  const inv = bag({ cloth: 2, plastic: 1 });
  assert.equal(craft(inv, 'medkit', create), 'missing');
  assert.equal(have(inv, 'cloth'), 2);
  assert.deepEqual(missing(inv, RECIPES[0].cost).map((m) => m.kind), ['cloth']);
  assert.equal(spend(inv, REPAIRS.lamp), false);
  assert.equal(have(inv, 'plastic'), 1);
});

test('полный инвентарь не съедает припасы', () => {
  const inv = bag({ cloth: 5, plastic: 2 });
  for (let i = 0; i < 9; i++) addItem(inv, create('torch'));
  assert.equal(craft(inv, 'medkit', create), 'full');
  assert.equal(have(inv, 'cloth'), 5);
});

function game(pos) {
  const s = createSession();
  s.clear?.();
  const p = s.addPlayer('me', 0);
  Object.assign(p.body.pos, pos);
  p.inventory = createInventory();
  return { s, p, give: (list) => Object.entries(list).forEach(([k, n]) => {
    for (let i = 0; i < n; i++) addItem(p.inventory, s.items.create(k));
  }) };
}

test('крафт только у верстака', () => {
  assert.ok(benchNear({ x: 10.6, y: 0.012, z: -15.6 }));
  assert.ok(!benchNear({ x: 10.6, y: 3.2, z: -15.6 }));
  assert.ok(BENCHES.length >= 3);
  const far = game({ x: -3, y: 0.012, z: -10 });
  far.give({ planks: 2 });
  far.s.act('me', { type: 'craft', recipe: 'wood' });
  assert.equal(have(far.p.inventory, 'planks'), 2);
  const near = game({ x: 10.6, y: 0.014, z: -15.6 });
  near.give({ planks: 2 });
  near.s.act('me', { type: 'craft', recipe: 'wood' });
  assert.equal(have(near.p.inventory, 'wood'), 1);
  assert.equal(have(near.p.inventory, 'planks'), 0);
});

test('починенный фонарь горит и переживает сохранение', () => {
  const index = STREET_LAMPS.findIndex((l) => l.broken);
  const lamp = STREET_LAMPS[index];
  const { s, p, give } = game({ x: lamp.postX + 0.8, y: lamp.ground, z: lamp.postZ });
  s.home.data.time = 23;
  assert.ok(!lampLit(lamp, s.home));
  assert.match(s.prompt('me').text, /не хватает/);
  give(REPAIRS.lamp);
  const found = s.prompt('me');
  assert.equal(found.key, `lamp:${index}`);
  s.act('me', { type: 'use', key: found.key });
  assert.ok(lampLit(lamp, s.home));
  assert.equal(have(p.inventory, 'parts'), 0);
  assert.equal(JSON.parse(JSON.stringify(s.snapshot().home)).fixedLamps[index], 1);
});

test('укреплённую дверь монстр ломает дольше', () => {
  const time = (braced) => {
    const { s } = game({ x: 4, y: 0.012, z: -10 });
    if (braced) Object.assign(s.home.data.braced, { front: 1, back: 1, garageSide: 1 });
    s.home.data.time = 23;
    s.monster.reset();
    Object.assign(s.monster.pos, { x: 0, y: 0, z: -4.6 });
    let at = null;
    for (let t = 0; t < 90 && at === null; t += TICK) {
      s.home.data.battery = 0;
      s.step(TICK);
      if (s.world.doors.list.find((d) => d.def.id === 'front').open) at = t;
    }
    assert.ok(at !== null, 'не выломал');
    if (braced) assert.ok(!s.home.data.braced.front, 'доски сломаны');
    return at;
  };
  assert.ok(time(true) - time(false) > MONSTER.doorBreak * 2);
});

test('доски в руке у закрытой двери — укрепить', () => {
  const { s, give } = game({ x: 0, y: 0.012, z: -9 });
  s.players.get('me').look.yaw = Math.PI; // лицом к двери (+z)
  give({ planks: 3, metal: 1 });
  s.act('me', { type: 'select', index: 0 });
  const found = s.prompt('me');
  assert.equal(found.key, 'brace:front');
  s.act('me', { type: 'use', key: found.key });
  assert.ok(s.home.data.braced.front);
});
