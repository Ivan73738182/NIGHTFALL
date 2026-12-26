import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../src/config.js';
import { HOME } from '../src/home/config.js';
import { createHome } from '../src/home/state.js';
import { createMonster } from '../src/monster/brain.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { createVitals, damage, noiseLabel, revive, stepVitals, VITALS } from '../src/player/vitals.js';

const idle = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };

function play(v, p, cmd, seconds) {
  for (let i = 0; i < Math.round(seconds / TICK); i++) {
    stepPlayer(p, stepVitals(v, { ...idle, ...cmd }, p, TICK), TICK, [], () => 0);
  }
}

test('бег тратит выносливость, без неё только шаг, потом восстановление', () => {
  const v = createVitals();
  const p = createPlayer();
  play(v, p, { moveY: 1 }, 5);
  assert.equal(v.stamina, 100);
  play(v, p, { moveY: 1, run: true }, 11);
  assert.ok(v.exhausted);
  assert.ok(Math.hypot(p.vel.x, p.vel.z) < 3.01);
  play(v, p, {}, 4);
  assert.ok(!v.exhausted && v.stamina >= VITALS.staminaReturn);
});

test('шум: тихо в приседе, шумно шагом, очень шумно бегом и после прыжка', () => {
  const v = createVitals();
  const p = createPlayer();
  play(v, p, { moveY: 1, crouch: true }, 1);
  assert.equal(noiseLabel(v.noise), 'Тихо');
  play(v, p, { moveY: 1 }, 1);
  assert.equal(noiseLabel(v.noise), 'Шумно');
  play(v, p, { moveY: 1, run: true }, 1);
  assert.equal(noiseLabel(v.noise), 'Очень шумно');
  play(v, p, {}, 2);
  play(v, p, { jump: true }, TICK);
  play(v, p, {}, 0.8);
  assert.equal(noiseLabel(v.noise), 'Очень шумно');
});

test('два удара валят, 2 минуты без помощи — смерть, аптечка даёт 20 HP', () => {
  const v = createVitals();
  const p = createPlayer();
  assert.ok(damage(v));
  assert.equal(v.health, 50);
  assert.ok(!damage(v), 'сразу после удара есть защита');
  play(v, p, {}, 2);
  damage(v);
  assert.equal(v.state, 'downed');
  const z = p.pos.z;
  play(v, p, { moveY: 1, jump: true }, 2);
  assert.equal(p.pos.z, z);
  const copy = { ...v };
  assert.ok(revive(copy) && copy.health === 20);
  play(v, p, {}, VITALS.downTime);
  assert.equal(v.state, 'dead');
  assert.ok(!revive(v));
});

test('сутки длятся 24 минуты и считают ночи', () => {
  assert.equal(HOME.hourSeconds * 24, 24 * 60);
  const h = createHome();
  assert.equal(h.data.night, 1);
  for (let i = 0; i < (24 * 60) / TICK; i++) h.update(TICK);
  assert.equal(h.data.night, 2);
  h.reset();
  assert.equal(h.data.night, 1);
});

test('после удара монстр замирает, лежачего не трогает', () => {
  const m = createMonster({ boxes: [], groundAt: () => 0 });
  const target = { pos: { x: m.pos.x, y: 0, z: m.pos.z + 6 }, vel: { x: 0, y: 0, z: 0 }, crouching: false, noise: 0 };
  const hits = [];
  for (let i = 0; i < 20 / TICK; i++) if (m.update(target, TICK) === 'hit') hits.push(i * TICK);
  assert.ok(hits.length >= 2 && hits[1] - hits[0] >= 3.5, hits.join());
  target.downed = true;
  for (let i = 0; i < 5 / TICK; i++) assert.notEqual(m.update(target, TICK), 'hit');
  assert.ok(!['chase', 'attack'].includes(m.state), m.state);
});
