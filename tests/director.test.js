import test from 'node:test';
import assert from 'node:assert/strict';
import { createDirector, EVENTS } from '../src/events/director.js';

const ctx = (extra = {}) => ({
  hour: 23, night: 2, pos: { x: 0, y: 0, z: -12 }, yaw: 0, indoors: true, powered: true,
  monster: null, isFreeAt: () => true, canSee: () => true, ...extra,
});

function run(director, seconds, c) {
  const out = [];
  for (let i = 0; i < seconds; i++) for (const e of director.update(1, c)) out.push({ ...e, t: i });
  return out;
}

test('ночью случаются разные события, не часто и без повторов подряд', () => {
  const events = run(createDirector(), 3000, ctx());
  const kinds = new Set(events.map((e) => e.type));
  for (const k of ['knock', 'steps', 'basement', 'flicker', 'hush', 'silhouette']) assert.ok(kinds.has(k), k);
  for (let i = 1; i < events.length; i++) {
    assert.ok(events[i].t - events[i - 1].t >= EVENTS.gapMin - 1);
    assert.notEqual(events[i].type, events[i - 1].type);
  }
});

test('днём тихо; в лесу нет стуков в доме; без света нечему мигать', () => {
  assert.deepEqual(run(createDirector(), 1000, ctx({ hour: 12 })), []);
  const outside = run(createDirector(), 2000, ctx({ indoors: false }));
  assert.ok(outside.every((e) => ['hush', 'silhouette'].includes(e.type)));
  assert.ok(run(createDirector(), 2000, ctx({ powered: false })).every((e) => e.type !== 'flicker'));
});

test('силуэт исчезает, если отвернуться', () => {
  const d = createDirector();
  d.data.silhouette = { x: 0, z: -30, age: 0 };
  d.update(0.1, ctx());
  assert.ok(d.data.silhouette);
  d.update(0.1, ctx({ yaw: Math.PI }));
  assert.equal(d.data.silhouette, null);
});

test('бывает ночь без монстра — утром следы у двери, вечером их нет', () => {
  let found = false;
  for (let seed = 1; seed < 60 && !found; seed++) {
    const d = createDirector(seed);
    d.update(1, ctx({ hour: 20.9 }));
    d.update(1, ctx({ hour: 21 }));
    if (!d.data.quietNight) continue;
    found = true;
    d.update(1, ctx({ hour: 5.9 }));
    assert.ok(d.update(1, ctx({ hour: 6 })).some((e) => e.type === 'prints'));
    assert.ok(d.data.prints.some((p) => Math.abs(p.x) < 1 && p.z < -7), 'у двери');
    assert.ok(!d.data.quietNight);
    d.update(1, ctx({ hour: 19.9 }));
    d.update(1, ctx({ hour: 20 }));
    assert.equal(d.data.prints.length, 0);
  }
  assert.ok(found);
});

test('в первую ночь монстр приходит всегда', () => {
  for (let seed = 1; seed < 40; seed++) {
    const d = createDirector(seed);
    d.update(1, ctx({ hour: 20.9, night: 1 }));
    d.update(1, ctx({ hour: 21, night: 1 }));
    assert.ok(!d.data.quietNight);
  }
});
