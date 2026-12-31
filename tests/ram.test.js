import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createSession } from '../src/game/session.js';
import { createRam, nearHome } from '../src/monster/ram.js';
import { RAM } from '../src/monster/ramconfig.js';
import { ramPose } from '../src/monster/ramgait.js';

const DT = 0.05;

/** Ровное поле; wall(x, z) — где прохода нет. */
function field({ hour = 23, wall = () => false } = {}) {
  const world = { boxes: [], groundAt: () => 0, hour: () => hour };
  const free = (x, z) => !wall(x, z);
  const nav = { isFreeAt: free, findPath: (from, to) => [{ ...to }] };
  return createRam(world, nav);
}
const man = (x, z, extra = {}) => ({ id: 'me', pos: { x, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, noise: 14, ...extra });

/** Ставит Барана в точку и даёт прожить до события want. */
function until(ram, target, want, seconds = 20, move) {
  for (let t = 0; t < seconds; t += DT) {
    move?.(target, t);
    const got = ram.update([target], DT);
    if ((got?.type ?? got) === want) return got;
  }
  return null;
}
function placed(options) {
  const ram = field(options);
  Object.assign(ram, { state: 'roam' });
  Object.assign(ram.pos, { x: 100, y: 0, z: 100 });
  return ram;
}

test('днём его нет, ночью приходит в лес поодаль от людей и дома', () => {
  const day = field({ hour: 12 });
  const target = man(60, 60);
  until(day, target, 'alert', 90);
  assert.equal(day.state, 'away');
  const ram = field();
  for (let t = 0; t < RAM.appearAfter + 5 && ram.state === 'away'; t += DT) ram.update([target], DT);
  assert.equal(ram.state, 'roam');
  assert.ok(Math.hypot(ram.pos.x - 60, ram.pos.z - 60) >= 30);
  assert.ok(!nearHome(ram.pos.x, ram.pos.z));
});

test('сначала предупреждает, потом несётся и бьёт стоящего', () => {
  const ram = placed();
  const target = man(100, 112);
  assert.equal(until(ram, target, 'alert', 1), 'alert');
  let waited = 0;
  while (ram.update([target], DT) !== 'charge') waited += DT;
  assert.ok(waited >= RAM.telegraph - 0.1, `всего ${waited}`);
  assert.deepEqual(until(ram, target, 'hit', 4), { type: 'hit', id: 'me' });
  assert.equal(ram.state, 'flee');
});

test('шаг в сторону во время рывка спасает', () => {
  const ram = placed();
  const target = man(100, 112);
  until(ram, target, 'charge', 5);
  target.pos.x += 2.5;
  assert.equal(until(ram, target, 'hit', 2), null);
  assert.equal(ram.state, 'recover');
});

test('врезается в преграду и оглушён', () => {
  let solid = false;
  const ram = placed({ wall: (x, z) => solid && z > 105 && z < 106 });
  const target = man(100, 112);
  until(ram, target, 'charge', 5);
  solid = true;
  assert.equal(until(ram, target, 'crash', 3), 'crash');
  assert.equal(ram.state, 'stunned');
});

test('у дома, в машине на ходу и лежачего не трогает', () => {
  for (const target of [man(0, -5), man(100, 108, { shielded: true }), man(100, 108, { downed: true })]) {
    const ram = placed();
    if (nearHome(target.pos.x, target.pos.z)) Object.assign(ram.pos, { x: 0, z: 25 });
    assert.equal(until(ram, target, 'alert', 4), null);
  }
});

test('неуязвим: удар только сбивает рывок и не каждый раз', () => {
  const ram = placed();
  until(ram, man(100, 112), 'charge', 5);
  assert.equal(ram.strike(), 'stagger');
  assert.equal(ram.state, 'recover');
  assert.equal(ram.strike(), 'shrug');
  assert.equal(ram.health, undefined);
});

test('в игре: удар снимает здоровье и виден гостю', () => {
  const host = createSession();
  host.clear();
  const p = host.addPlayer('me', 0);
  host.home.data.time = 23;
  Object.assign(host.ram, { state: 'charge' });
  const before = p.vitals.health;
  host.ram.update = () => ({ type: 'hit', id: 'me' });
  host.step(DT);
  assert.equal(p.vitals.health, before - RAM.damage);
  assert.ok(host.drain().some((e) => e.type === 'ram' && e.kind === 'hit'));
  const guest = createSession();
  Object.assign(host.ram.pos, { x: 40, z: 50 });
  guest.mirror(host.snapshot(), 'other');
  assert.equal(guest.ram.state, 'charge');
  assert.equal(guest.ram.pos.x, 40);
});

test('кости в модели и в походке совпадают', () => {
  const glb = readFileSync(new URL('../public/models/ram.glb', import.meta.url));
  const gltf = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)));
  const names = new Set(gltf.skins[0].joints.map((j) => gltf.nodes[j].name));
  assert.equal(names.size, 17);
  for (const state of ['roam', 'alert', 'charge', 'stunned']) {
    for (const speed of [0, 1.5, 9]) {
      const { bones } = ramPose({ state, speed, time: 0.4 }, 0.3, 1);
      for (const [name, turn] of Object.entries(bones)) {
        assert.ok(names.has(name), name);
        assert.ok(turn.every(Number.isFinite), name);
      }
    }
  }
});
