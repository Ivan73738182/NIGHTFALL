import test from 'node:test';
import assert from 'node:assert/strict';
import { createSoundscape, place, waterNear } from '../src/audio/soundscape.js';
import { RIVERS } from '../src/world/plan/geography.js';
import { trunksIn } from '../src/world/flora/plan.js';

const ctx = (extra) => ({
  pos: { x: -150, y: 0, z: -120 }, isDay: true, hour: 12, weather: 'clear',
  indoors: false, underground: false, hushed: false, ...extra,
});

/** Минуты слушаем и собираем всё, что прозвучало. */
function listen(extra, seconds = 180) {
  const scape = createSoundscape(3);
  const kinds = new Set();
  const levels = {};
  let beds;
  for (let i = 0; i < seconds * 10; i++) {
    const out = scape.update(0.1, ctx(extra));
    out.events.forEach((e) => {
      kinds.add(e.kind);
      levels[e.kind] = Math.max(levels[e.kind] ?? 0, e.level);
      assert.ok([e.x, e.y, e.z, e.level].every(Number.isFinite), e.kind);
    });
    beds = out.beds;
  }
  return { kinds, beds, levels };
}

test('вода слышна у реки и не слышна вдали', () => {
  const [ax, az] = RIVERS[0].points[3];
  assert.ok(waterNear(ax, az).level > 0.9);
  assert.ok(waterNear(ax + 12, az - 10).level > 0.1);
  assert.equal(waterNear(0, -14), null);
});

test('в лесу днём — дневные птицы и листва, ночью — ночные', () => {
  assert.ok(trunksIn(-164, -134, -136, -106).length > 5, 'точка теста в лесу');
  const day = listen({});
  assert.ok(['chirp', 'trill', 'whistle'].some((k) => day.kinds.has(k)));
  assert.ok(!day.kinds.has('owl') && !day.kinds.has('cricket'));
  assert.ok(day.beds.leaves > 0);
  const night = listen({ isDay: false, hour: 23 });
  assert.ok(night.kinds.has('cricket'));
  assert.ok(night.kinds.has('owl') || night.kinds.has('nightbird'));
  assert.ok(!night.kinds.has('chirp'));
});

test('гроза: ветер и листва громче, птицы почти молчат', () => {
  const calm = listen({});
  const storm = listen({ weather: 'storm' });
  assert.ok(storm.beds.leaves > calm.beds.leaves);
  for (const bird of ['chirp', 'trill', 'whistle']) {
    assert.ok((storm.levels[bird] ?? 0) < (calm.levels[bird] ?? 1) * 0.3, bird);
  }
  assert.ok(storm.kinds.has('treeCreak'));
});

test('у дома скрипят доски, в тишине лес замолкает', () => {
  assert.ok(listen({ pos: { x: -3, y: 0, z: -11 }, indoors: true }).kinds.has('houseCreak'));
  const hush = listen({ hushed: true });
  assert.equal(hush.kinds.size, 0);
  assert.equal(hush.beds.leaves, 0);
});

test('звук справа идёт в правое ухо и тише издалека', () => {
  const me = { x: 0, y: 0, z: 0 };
  const right = { x: 1, z: 0 };
  assert.ok(place(me, right, { x: 10, y: 0, z: 0 }).pan > 0.5);
  assert.ok(place(me, right, { x: -10, y: 0, z: 0 }).pan < -0.5);
  assert.ok(place(me, right, { x: 30, z: 0 }).gain < place(me, right, { x: 5, z: 0 }).gain);
});
