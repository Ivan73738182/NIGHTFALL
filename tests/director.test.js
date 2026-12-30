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

const ghost = (extra) => ({ x: 0, z: -30, age: 0, stare: 0, seen: false, leaving: 0, ...extra });
const tick = (d, seconds, c) => {
  for (let t = 0; t < seconds; t += 0.1) d.update(0.1, c);
};

test('силуэт ждёт, пока его заметят, и пропадает, если отвернуться', () => {
  const d = createDirector();
  d.data.silhouette = ghost();
  tick(d, 1, ctx({ yaw: Math.PI }));
  assert.ok(d.data.silhouette, 'ещё не видели — стоит');
  tick(d, 1, ctx());
  assert.ok(d.data.silhouette.seen);
  d.update(0.1, ctx({ yaw: Math.PI }));
  assert.equal(d.data.silhouette, null);
});

test('смотришь в упор или подходишь — он уходит', () => {
  const d = createDirector();
  d.data.silhouette = ghost();
  tick(d, EVENTS.silhouetteStare + 0.2, ctx());
  assert.ok(d.data.silhouette.leaving > 0);
  assert.notEqual(d.data.silhouette.x, 0);
  tick(d, 0.6, ctx());
  assert.equal(d.data.silhouette, null);
  d.data.silhouette = ghost({ z: -18 });
  d.update(0.1, ctx());
  assert.equal(d.data.silhouette, null);
});

test('в LAN силуэт не пропадает, пока хоть один на него смотрит', () => {
  const d = createDirector();
  d.data.silhouette = ghost();
  const viewers = [{ pos: { x: 0, y: 0, z: -12 }, yaw: Math.PI }, { pos: { x: 1, y: 0, z: -12 }, yaw: 0 }];
  tick(d, 1, ctx({ viewers, yaw: Math.PI }));
  assert.ok(d.data.silhouette?.seen);
});

test('появляется сбоку, у дерева и не в доме', () => {
  let made = 0;
  for (let seed = 1; seed < 80; seed++) {
    const d = createDirector(seed);
    const c = ctx({ indoors: false, pos: { x: 60, y: 0, z: 60 }, nearTree: () => true, inHome: () => false });
    d.data.nextIn = 0;
    if (!d.update(0.1, c).some((e) => e.type === 'silhouette')) continue;
    made += 1;
    const s = d.data.silhouette;
    const angle = Math.abs(Math.atan2(-(s.x - 60), -(s.z - 60)));
    assert.ok(angle > 0.28 && angle < 0.67, `угол ${angle}`);
  }
  assert.ok(made > 3);
});

test('на улице мигает фонарик; шаги наверху только когда там никого', () => {
  const lit = run(createDirector(), 3000, ctx({ indoors: false, torch: true }));
  assert.ok(lit.some((e) => e.type === 'flicker'));
  const upstairs = [{ pos: { x: 0, y: 0, z: -12 }, yaw: 0 }, { pos: { x: 0, y: 3.2, z: -12 }, yaw: 0 }];
  assert.ok(run(createDirector(), 3000, ctx({ viewers: upstairs })).every((e) => e.type !== 'steps'));
});

test('два последних события не повторяются', () => {
  const events = run(createDirector(), 4000, ctx()).map((e) => e.type);
  for (let i = 2; i < events.length; i++) assert.ok(!events.slice(i - 2, i).includes(events[i]), `${events[i]} снова`);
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
