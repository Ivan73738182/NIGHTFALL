import test from 'node:test';
import assert from 'node:assert/strict';
import { createHome } from '../src/home/state.js';
import { lampLit, STREET_LAMPS } from '../src/world/plan/lamps.js';
import { roadAt } from '../src/world/plan/roads.js';
import { QUALITY } from '../src/quality.js';

const at = (time, extra = {}) => {
  const home = createHome();
  Object.assign(home.data, { time, ...extra });
  return home;
};

test('фонарей достаточно, есть домашние и сломанные, на дороге не стоят', () => {
  assert.ok(STREET_LAMPS.length >= 16, `${STREET_LAMPS.length}`);
  assert.equal(STREET_LAMPS.filter((l) => l.home).length, 2);
  assert.ok(STREET_LAMPS.some((l) => l.broken));
  assert.ok(STREET_LAMPS.some((l) => l.flicker));
  for (const l of STREET_LAMPS.filter((l) => !l.home)) assert.ok(roadAt(l.x, l.z).edge > -0.6, `на полотне ${l.x}, ${l.z}`);
});

test('горят ночью, днём выключены, разбитые не горят никогда', () => {
  const good = STREET_LAMPS.filter((l) => !l.broken && !l.flicker);
  assert.ok(good.every((l) => !lampLit(l, at(12))));
  assert.ok(good.every((l) => lampLit(l, at(23))));
  assert.ok(good.every((l) => lampLit(l, at(3))));
  assert.ok(STREET_LAMPS.filter((l) => l.broken).every((l) => !lampLit(l, at(23))));
});

test('домашние зависят от аккумулятора, уличные — от аварии', () => {
  const mine = STREET_LAMPS.find((l) => l.home);
  const road = STREET_LAMPS.find((l) => !l.home && !l.broken && !l.flicker);
  assert.ok(!lampLit(mine, at(23, { battery: 0 })));
  assert.ok(lampLit(road, at(23, { battery: 0 })));
  assert.ok(!lampLit(mine, at(23, { outage: 60 })));
  assert.ok(!lampLit(road, at(23, { outage: 60 })));
});

test('на низком качестве настоящих источников нет', () => {
  assert.equal(QUALITY.low.streetLights, 0);
  assert.ok(QUALITY.high.streetLights <= 2);
});
