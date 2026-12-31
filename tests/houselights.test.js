import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BUILDING } from '../src/world/plan/building.js';
import { assignLights, bulbPoint, HOUSE_LAMPS, lampFixtures, lightPoint } from '../src/world/plan/houselights.js';

const inside = (b, p) => ['x', 'y', 'z'].every((k) => p[k] > b.min[k] && p[k] < b.max[k]);
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('свет стоит у своего плафона и не внутри стены', () => {
  for (const l of HOUSE_LAMPS) {
    const light = lightPoint(l);
    assert.ok(near(light, bulbPoint(l)) < 0.25, `${l.id}: свет далеко от плафона`);
    assert.ok(!BUILDING.some((b) => inside(b, light)), `${l.id}: свет внутри стены`);
    assert.ok(lampFixtures().some((f) => f.material === 'lamp' && inside(f, bulbPoint(l))), `${l.id}: нет плафона`);
  }
});

test('потолочные лампы прикручены к настоящему потолку, бра — к стене', () => {
  for (const l of HOUSE_LAMPS) {
    const mount = l.kind === 'wall' ? { x: l.x - l.side * 0.08, y: l.y + 0.1, z: l.z } : { x: l.x, y: l.ceil + 0.01, z: l.z };
    assert.ok(BUILDING.some((b) => inside(b, mount)), `${l.id}: висит в воздухе`);
  }
});

const slots = (count) => Array.from({ length: count }, () => ({ lamp: null, level: 0 }));
const settle = (list, eye) => {
  for (let i = 0; i < 30; i++) assignLights(list, eye, 0.05);
  return list.map((s) => s.lamp.id);
};

test('даже на низком качестве горит лампа той комнаты, где стоишь', () => {
  for (const l of HOUSE_LAMPS) {
    const eye = { x: l.x + (l.side ?? 0) * 0.5, y: l.floor + 1.6, z: l.z };
    assert.ok(settle(slots(2), eye).includes(l.id), l.id);
  }
});

test('источник переходит к другой лампе плавно: сначала гаснет', () => {
  const list = slots(1);
  settle(list, { x: -4.7, y: 1.6, z: -12 });
  assignLights(list, { x: 4.7, y: 1.6, z: -10.6 }, 0.05);
  assert.equal(list[0].lamp.id, 'living');
  assert.ok(list[0].level < 1 && list[0].level > 0);
  assert.deepEqual(settle(list, { x: 4.7, y: 1.6, z: -10.6 }), ['kitchen']);
});
