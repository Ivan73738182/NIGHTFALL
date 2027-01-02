import test from 'node:test';
import assert from 'node:assert/strict';
import { createCreatures } from '../src/audio/creatures.js';
import { acoustics } from '../src/audio/spatial.js';

const ear = { x: 0, y: 1.6, z: 0 };
const wall = { min: { x: -3, y: 0, z: -3.1 }, max: { x: 3, y: 3, z: -2.9 } };

test('дальше — тише, за стеной или закрытой дверью — тише и глуше', () => {
  const near = acoustics(ear, { x: 0, y: 0, z: -6 });
  const far = acoustics(ear, { x: 0, y: 0, z: -20 });
  const behind = acoustics(ear, { x: 0, y: 0, z: -6 }, [wall]);
  assert.ok(near.gain > far.gain);
  assert.ok(behind.gain < near.gain && behind.cutoff < near.cutoff);
});

const run = (creatures, seconds, world) => {
  const out = [];
  for (let t = 0; t < seconds; t += 0.05) out.push(...creatures.update(0.05, world(t)));
  return out;
};

test('шаги монстра идут по пройденному пути, из того места, где он сейчас', () => {
  const c = createCreatures(() => 0.5);
  const events = run(c, 3, (t) => ({ ear, monster: { pos: { x: 0, y: 0, z: -20 + t * 3 }, state: 'chase' } }));
  const steps = events.filter((e) => e.kind === 'heavy');
  assert.ok(steps.length >= 5 && steps.length <= 6);
  assert.ok(steps.at(-1).pos.z > steps[0].pos.z);
});

test('потеряв цель, монстр рычит ещё несколько секунд, а ушедший молчит', () => {
  const c = createCreatures(() => 0.5);
  const beast = { pos: { x: 0, y: 0, z: -10 }, state: 'chase' };
  run(c, 4, () => ({ ear, monster: beast }));
  beast.state = 'patrol';
  assert.ok(run(c, 5, () => ({ ear, monster: beast })).some((e) => e.kind === 'growl'));
  beast.state = 'away';
  assert.equal(run(c, 20, () => ({ ear, monster: beast })).length, 0);
});

test('шаги игроков: свои помечены, перенос с места на место не считается', () => {
  const c = createCreatures();
  const walk = run(c, 2, (t) => ({ ear, players: [{ id: 'me', self: true, pos: { x: t * 2, y: 0, z: 0 } }] }));
  assert.ok(walk.length >= 2 && walk.every((e) => e.kind === 'foot' && e.self));
  const jump = c.update(0.05, { ear, players: [{ id: 'me', pos: { x: 90, y: 0, z: 0 } }] });
  assert.equal(jump.length, 0);
});
