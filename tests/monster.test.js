import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PLAYER, TICK } from '../src/config.js';
import { overlaps } from '../src/player/collision.js';
import { createMonster } from '../src/monster/brain.js';
import { MONSTER } from '../src/monster/config.js';
import { createNav, inSafeZone } from '../src/monster/nav.js';
import { sense } from '../src/monster/senses.js';
import { createWorld } from '../src/world/collision.js';
import { createRandom } from '../src/world/plan/random.js';

const world = createWorld();
const nav = createNav(world.boxes, world.groundAt);
const still = (x, z, extra = {}) => ({
  pos: { x, z, y: world.groundAt(x, z) }, vel: { x: 0, y: 0, z: 0 }, crouching: false, ...extra,
});
const open = { boxes: [], groundAt: () => 0 };

function run(monster, target, seconds, each) {
  const events = [];
  for (let i = 0; i < seconds / TICK; i++) {
    const e = monster.update(target, TICK);
    if (e) events.push(e);
    each?.(monster);
  }
  return events;
}

/** Монстр не внутри препятствия (узкое тело) и не в доме. */
function checkBody(m) {
  assert.ok(!inSafeZone(m.pos.x, m.pos.z), 'монстр в доме');
  const hit = world.boxes.find((b) => b.max.y > m.pos.y + 0.4 && overlaps(m.pos, 0.3, MONSTER.height, b));
  assert.ok(!hit, `в препятствии у ${m.pos.x.toFixed(2)}, ${m.pos.z.toFixed(2)}`);
}

test('GLB содержит четыре анимации', () => {
  const file = readFileSync(new URL('../public/models/monster.glb', import.meta.url));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)));
  assert.deepEqual(json.animations.map((a) => a.name), ['Idle', 'Walk', 'Run', 'Attack']);
});

test('пути по лесу не задевают препятствия и дом', () => {
  const rnd = createRandom(3);
  for (let n = 0; n < 40; n++) {
    const from = nav.nearestFree(rnd(-27, 27), rnd(-27, 27));
    let prev = from;
    for (const p of nav.findPath(from, { x: rnd(-27, 27), z: rnd(-27, 27) })) {
      assert.ok(nav.lineFree(prev, p));
      prev = p;
    }
  }
});

test('долгое патрулирование и поиск: всегда вне препятствий', () => {
  const m = createMonster(world);
  const rnd = createRandom(11);
  let travelled = 0;
  let last = { ...m.pos };
  for (let n = 0; n < 40; n++) {
    const spot = nav.nearestFree(rnd(-27, 27), rnd(-27, 27));
    run(m, still(spot.x, spot.z, { vel: { x: 5, y: 0, z: 0 } }), 6, (mm) => {
      checkBody(mm);
      travelled += Math.hypot(mm.pos.x - last.x, mm.pos.z - last.z);
      last = { ...mm.pos };
    });
  }
  assert.ok(travelled > 200, `прошёл только ${travelled.toFixed(0)} м`);
});

test('видит впереди, не видит за стеной и за спиной, присед скрывает', () => {
  const m = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 };
  const at = (z, extra) => ({ pos: { x: 0, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, crouching: false, ...extra });
  assert.ok(sense(m, at(10), []).seen);
  assert.ok(!sense(m, at(-10), []).seen);
  assert.ok(!sense(m, at(12, { crouching: true }), []).seen);
  const wall = { min: { x: -2, y: 0, z: 4 }, max: { x: 2, y: 3, z: 5 } };
  assert.ok(!sense(m, at(10), [wall]).seen);
});

test('в доме игрока не обнаружить', () => {
  const m = { pos: { x: 0, y: 0, z: -4 }, yaw: Math.PI };
  const s = sense(m, still(0, -10, { vel: { x: 5, y: 0, z: 0 } }), []);
  assert.ok(!s.seen && !s.heard);
});

test('погоня → атака → попадание', () => {
  const m = createMonster(open);
  const target = still(m.pos.x, m.pos.z + 8);
  target.pos.y = 0;
  const events = run(m, target, MONSTER.spawnGrace + 5);
  assert.ok(events.includes('alert') && events.includes('hit'), events.join());
});

test('потеряв из виду, ищет и потом успокаивается', () => {
  const m = createMonster(open);
  run(m, still(m.pos.x, m.pos.z + 12), MONSTER.spawnGrace + 0.8);
  assert.equal(m.state, 'chase');
  const hidden = still(0, -13); // спрятался в доме
  run(m, hidden, 0.1);
  assert.equal(m.state, 'search');
  run(m, hidden, MONSTER.searchTime + 0.5, (mm) => assert.ok(!inSafeZone(mm.pos.x, mm.pos.z)));
  assert.ok(['idle', 'wander'].includes(m.state));
});

test('от погони можно убежать', () => {
  assert.ok(MONSTER.chaseSpeed < PLAYER.runSpeed);
});
