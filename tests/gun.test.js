import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { shotHit } from '../src/game/melee.js';
import { heldItem } from '../src/items/inventory.js';
import { CONTAINERS, scatterLoot } from '../src/items/loot.js';
import { createItemWorld } from '../src/items/world.js';
import { GUN } from '../src/items/weapons.js';
import { TICK } from '../src/config.js';

const open = () => [];
const flat = () => 0;
const body = { pos: { x: 60, y: 0, z: 60 }, crouching: false };
const monsterAt = (dz) => ({ pos: { x: 60, y: 0, z: 60 + dz }, state: 'patrol' });

test('выстрел летит по взгляду и не дальше своей дальности', () => {
  assert.equal(shotHit(body, 0, 0, GUN.range, monsterAt(-15), open, flat), 'monster');
  assert.equal(shotHit(body, 0, 0, GUN.range, monsterAt(-30), open, flat), null);
  assert.equal(shotHit(body, 0, 0, GUN.range, monsterAt(15), open, flat), null);
  assert.equal(shotHit(body, 0.5, 0, GUN.range, monsterAt(-15), open, flat), null);
  assert.equal(shotHit(body, 0, 0.6, GUN.range, monsterAt(-15), open, flat), null);
});

test('стена и холм закрывают цель', () => {
  const wall = () => [{ min: { x: 55, y: 0, z: 52 }, max: { x: 65, y: 3, z: 52.3 } }];
  const hill = (x, z) => (z < 55 && z > 50 ? 4 : 0);
  assert.equal(shotHit(body, 0, 0, GUN.range, monsterAt(-15), wall, flat), null);
  assert.equal(shotHit(body, 0, 0, GUN.range, monsterAt(-15), open, hill), null);
});

test('в каждом новом мире есть пистолет и патроны', () => {
  for (const seed of [1, 7, 42, 999, 123456]) {
    const items = createItemWorld();
    scatterLoot(items, seed);
    const lists = Object.values(items.state.stash);
    assert.equal(lists.filter((l) => l.includes('pistol')).length, 1);
    assert.ok(lists.some((l) => l.includes('ammo')));
    const id = CONTAINERS.find((c) => items.state.stash[c.id]?.[0] === 'pistol').id;
    const inv = { slots: Array(9).fill(null), held: null };
    assert.equal(items.search(id, inv).kind, 'pistol');
    assert.equal(inv.slots[0].ammo, GUN.mag / 2);
  }
});

function armed() {
  const session = createSession();
  session.clear();
  const p = session.addPlayer('p1', 'red');
  p.inventory.slots[2] = session.items.create('pistol');
  p.inventory.slots[3] = session.items.create('ammo');
  session.act('p1', { type: 'select', index: 2 });
  const wait = (s) => {
    for (let t = 0; t < s; t += TICK) session.stepLocal('p1', { moveX: 0, moveY: 0, yaw: 0 }, TICK);
  };
  return { session, p, wait };
}

test('патроны кончаются, перезарядка берёт из запаса и не создаёт лишних', () => {
  const { session, p, wait } = armed();
  const gun = () => heldItem(p.inventory);
  for (let i = 0; i < 6; i++) {
    session.act('p1', { type: 'attack' });
    wait(GUN.cooldown + 0.1);
  }
  assert.equal(gun().ammo, 0);
  assert.equal(p.swing, GUN.mag / 2);
  session.act('p1', { type: 'reload' });
  assert.equal(gun().ammo, GUN.pack);
  assert.equal(session.spare(p.inventory), 0);
  assert.equal(p.inventory.slots[3], null);
  session.act('p1', { type: 'attack' }); // ещё перезаряжается
  assert.equal(gun().ammo, GUN.pack);
  wait(GUN.reload);
  session.act('p1', { type: 'attack' });
  assert.equal(gun().ammo, GUN.pack - 1);
  session.act('p1', { type: 'reload' }); // нечем
  assert.equal(gun().ammo, GUN.pack - 1);
});

test('выстрел не убивает монстра, а только сбивает с шага', () => {
  const { session, p } = armed();
  Object.assign(p.body.pos, { x: 60, y: 0, z: 60 });
  p.look.yaw = 0;
  p.look.pitch = 0;
  session.world.between = () => [];
  Object.assign(session.monster, { state: 'patrol' });
  Object.assign(session.monster.pos, { x: 60, y: session.world.groundAt(60, 56), z: 56 });
  p.body.pos.y = session.world.groundAt(60, 60);
  session.act('p1', { type: 'attack' });
  const events = session.drain();
  assert.equal(events.find((e) => e.type === 'shot').hit, 'monster');
  assert.ok(session.monster.stagger > 0);
  assert.notEqual(session.monster.state, 'away');
});

test('патроны в стволе и запас доходят до гостя', () => {
  const { session } = armed();
  session.act('p1', { type: 'attack' });
  const guest = createSession();
  guest.mirror(session.snapshot(), 'other');
  const copy = guest.players.get('p1');
  assert.equal(heldItem(copy.inventory).ammo, GUN.mag / 2 - 1);
  assert.equal(guest.spare(copy.inventory), GUN.pack);
});
