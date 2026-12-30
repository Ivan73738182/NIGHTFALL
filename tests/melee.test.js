import test from 'node:test';
import assert from 'node:assert/strict';
import { craft } from '../src/craft/recipes.js';
import { createSession } from '../src/game/session.js';
import { strikeHit } from '../src/game/melee.js';
import { addItem, createInventory, heldItem } from '../src/items/inventory.js';
import { createItemWorld } from '../src/items/world.js';
import { WEAPONS } from '../src/items/weapons.js';
import { createMonster } from '../src/monster/brain.js';
import { MONSTER } from '../src/monster/config.js';
import { createWorld } from '../src/world/collision.js';
import { TICK } from '../src/config.js';

const open = () => [];
const body = { pos: { x: 0, y: 0, z: 0 }, crouching: false };
const monsterAt = (x, z) => ({ pos: { x, y: 0, z }, state: 'patrol' });

test('удар достаёт только то, что близко и перед тобой', () => {
  assert.equal(strikeHit(body, 0, 1.6, monsterAt(0, -1.5), open), 'monster');
  assert.equal(strikeHit(body, 0, 1.6, monsterAt(0, -3), open), null);
  assert.equal(strikeHit(body, 0, 1.6, monsterAt(0, 1.5), open), null);
  assert.equal(strikeHit(body, 0, 1.6, { ...monsterAt(0, -1.5), state: 'away' }, open), null);
});

test('сквозь стену не ударить', () => {
  const wall = () => [{ min: { x: -2, y: 0, z: -0.8 }, max: { x: 2, y: 3, z: -0.6 } }];
  assert.equal(strikeHit(body, 0, 1.6, monsterAt(0, -1.5), wall), 'wall');
});

test('оружие рождается целым: крафт и обыск', () => {
  const items = createItemWorld();
  const inv = createInventory();
  for (const kind of ['planks', 'planks', 'cloth']) addItem(inv, items.create(kind));
  assert.equal(craft(inv, 'club', items.create), 'ok');
  assert.equal(inv.slots.find((i) => i?.kind === 'club').dur, WEAPONS.club.dur);
  items.state.stash.box = ['pipe'];
  const found = createInventory();
  items.search('box', found);
  assert.equal(found.slots[0].dur, WEAPONS.pipe.dur);
});

function armed(kind = 'club') {
  const session = createSession();
  session.clear();
  const p = session.addPlayer('p1', 'red');
  p.inventory.slots[2] = session.items.create(kind);
  session.act('p1', { type: 'select', index: 2 });
  return { session, p };
}

test('между ударами пауза, удар тратит силы', () => {
  const { session, p } = armed();
  session.act('p1', { type: 'attack' });
  session.act('p1', { type: 'attack' });
  assert.equal(p.swing, 1);
  assert.equal(p.vitals.stamina, 100 - WEAPONS.club.stamina);
  for (let t = 0; t < WEAPONS.club.cooldown + 0.1; t += TICK) session.stepLocal('p1', { moveX: 0, moveY: 0, yaw: 0 }, TICK);
  session.act('p1', { type: 'attack' });
  assert.equal(p.swing, 2);
});

test('без оружия и без сил удара нет', () => {
  const { session, p } = armed();
  p.vitals.stamina = 1;
  session.act('p1', { type: 'attack' });
  assert.equal(p.swing, 0);
  p.vitals.stamina = 100;
  session.act('p1', { type: 'select', index: 0 });
  session.act('p1', { type: 'attack' });
  assert.equal(p.swing, 0);
});

test('попадания изнашивают оружие до поломки, взмахи в воздух — нет', () => {
  const { session, p } = armed();
  session.monster.state = 'away';
  Object.assign(p.body.pos, { x: 60, y: 0, z: 60 });
  session.world.between = () => [];
  session.act('p1', { type: 'attack' });
  assert.equal(heldItem(p.inventory).dur, WEAPONS.club.dur);
  for (let i = 0; i < WEAPONS.club.dur; i++) {
    p.attackWait = 0;
    p.vitals.stamina = 100;
    Object.assign(session.monster, { state: 'patrol' });
    Object.assign(session.monster.pos, { x: 60, y: 0, z: 59 });
    p.look.yaw = 0;
    session.act('p1', { type: 'attack' });
  }
  assert.equal(p.inventory.slots[2], null);
  assert.equal(p.inventory.held, null);
});

test('монстра нельзя убить: удар только сбивает с шага и не чаще паузы', () => {
  const monster = createMonster(createWorld());
  monster.reset();
  assert.equal(monster.health, undefined);
  assert.equal(monster.strike({ x: 1, y: 0, z: 1 }), 'stagger');
  for (let i = 0; i < 50; i++) assert.notEqual(monster.strike({ x: 1, y: 0, z: 1 }), 'stagger');
  assert.notEqual(monster.state, 'away');
  const nobody = { id: 'a', pos: { x: 500, y: 0, z: 500 }, vel: { x: 0, y: 0, z: 0 }, crouching: true, noise: 0, downed: true };
  for (let t = 0; t < MONSTER.staggerTime + 0.1; t += TICK) monster.update(nobody, TICK);
  assert.equal(monster.stagger, 0);
  for (let t = 0; t < MONSTER.staggerPause; t += TICK) monster.update(nobody, TICK);
  assert.equal(monster.strike({ x: 1, y: 0, z: 1 }), 'stagger');
});

test('гость видит взмах и прочность из снимка хоста', () => {
  const { session } = armed('axe');
  session.act('p1', { type: 'attack' });
  const guest = createSession();
  guest.mirror(session.snapshot(), 'other');
  const copy = guest.players.get('p1');
  assert.equal(copy.swing, 1);
  assert.equal(heldItem(copy.inventory).dur, WEAPONS.axe.dur);
});
