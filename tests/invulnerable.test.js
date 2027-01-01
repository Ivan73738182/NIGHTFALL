import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { createMonster } from '../src/monster/brain.js';
import { MONSTER } from '../src/monster/config.js';
import { createWorld } from '../src/world/collision.js';
import { GUN } from '../src/items/weapons.js';
import { TICK } from '../src/config.js';

const IDLE = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };

/** Игроки стоят вокруг монстра и лупят без остановки: сил, патронов и прочности не жалко. */
function siege(kind, players, seconds) {
  const session = createSession();
  session.clear();
  session.world.between = () => [];
  session.world.wards = () => [];
  session.home.data.time = 23;
  const { monster } = session;
  const spot = { x: 0, z: 5 }; // на его территории у дома
  const team = Array.from({ length: players }, (_, i) => {
    const p = session.addPlayer(`p${i}`, 'white');
    p.inventory.slots[2] = session.items.create(kind);
    session.act(p.id, { type: 'select', index: 2 });
    return p;
  });
  Object.assign(monster.pos, { ...spot, y: session.world.groundAt(spot.x, spot.z) });
  monster.state = 'patrol';
  team.forEach((p, i) => {
    const x = spot.x + Math.sin(i * 1.6) * 1.5;
    const z = spot.z + 6 + i * 0.6;
    Object.assign(p.body.pos, { x, y: session.world.groundAt(x, z), z });
  });
  const stats = { attacks: 0, hitsOnMonster: 0, stunned: 0, ticks: 0, damaged: false, states: new Set() };
  for (let t = 0; t < seconds; t += TICK) {
    for (const p of team) {
      if (p.vitals.state !== 'alive') continue;
      const dx = monster.pos.x - p.body.pos.x;
      const dz = monster.pos.z - p.body.pos.z;
      p.look.yaw = Math.atan2(-dx, -dz);
      p.look.pitch = 0;
      const item = p.inventory.slots[2];
      if (item) Object.assign(item, kind === 'pistol' ? { ammo: GUN.mag } : { dur: 40 });
      p.vitals.stamina = 100;
      const before = p.swing;
      session.act(p.id, { type: 'attack' });
      stats.attacks += p.swing - before;
    }
    session.step(TICK, Object.fromEntries(team.map((p) => [p.id, IDLE])));
    for (const e of session.drain()) if ((e.type === 'shot' || e.type === 'swing') && e.hit === 'monster') stats.hitsOnMonster += 1;
    stats.ticks += 1;
    if (monster.stagger > 0) stats.stunned += 1;
    stats.states.add(monster.state);
    stats.damaged ||= team.some((p) => p.vitals.health < 100);
  }
  return { session, monster, team, stats };
}

for (const kind of ['pistol', 'axe', 'pipe', 'club']) {
  test(`четверо с оружием «${kind}» не убивают монстра и не держат его на месте`, () => {
    const { monster, stats } = siege(kind, 4, 30);
    assert.ok(stats.hitsOnMonster > 3, `попаданий ${stats.hitsOnMonster}`);
    assert.ok(!stats.states.has('away'));
    assert.equal(monster.health, undefined);
    // Сбит с шага меньше восьмой части времени, и он всё равно добирается до людей.
    assert.ok(stats.stunned / stats.ticks < 0.125, `стоял ${stats.stunned / stats.ticks}`);
    assert.ok(stats.damaged, 'монстр так никого и не достал');
  });
}

test('удар в любом состоянии не убирает его из мира', () => {
  const nobody = { id: 'a', pos: { x: 500, y: 0, z: 500 }, vel: { x: 0, y: 0, z: 0 }, crouching: true, noise: 0, downed: true };
  for (const state of ['patrol', 'investigate', 'observe', 'search', 'hunt', 'lost', 'attack', 'return', 'raid', 'leave']) {
    const monster = createMonster(createWorld());
    monster.reset();
    monster.state = state;
    for (let i = 0; i < 100; i++) {
      monster.strike({ x: monster.pos.x + 1, y: 0, z: monster.pos.z + 1 });
      monster.update(nobody, TICK);
    }
    assert.notEqual(monster.state, 'away', state);
  }
});

test('выстрел в уходящего утром злит его, и игрок об этом узнаёт', () => {
  const session = createSession();
  session.clear();
  session.world.between = () => [];
  session.home.data.time = 7;
  const p = session.addPlayer('p1', 'white');
  p.inventory.slots[2] = session.items.create('pistol');
  session.act('p1', { type: 'select', index: 2 });
  const { monster } = session;
  monster.state = 'return';
  Object.assign(monster.pos, { x: 60, y: session.world.groundAt(60, 55), z: 55 });
  Object.assign(p.body.pos, { x: 60, y: session.world.groundAt(60, 60), z: 60 });
  p.look.yaw = 0;
  p.look.pitch = 0;
  session.act('p1', { type: 'attack' });
  assert.equal(monster.enraged, true);
  assert.ok(session.drain().some((e) => e.type === 'say' && /Не надо/.test(e.text)));
});

test('первое попадание объясняет, что убить его нельзя', () => {
  const { session, team } = siege('pistol', 1, 0);
  Object.assign(session.monster.pos, { x: 0, z: 3 });
  const p = team[0];
  p.look.yaw = 0;
  session.monster.pos.y = p.body.pos.y;
  const said = () => session.drain().filter((e) => e.type === 'say' && /не берёт/.test(e.text)).length;
  session.drain();
  session.act(p.id, { type: 'attack' });
  assert.equal(said(), 1);
  p.attackWait = 0;
  session.act(p.id, { type: 'attack' });
  assert.equal(said(), 0);
});

test('после обычной паузы удар снова сбивает', () => {
  assert.ok(MONSTER.staggerTime < MONSTER.staggerPause / 8);
});
