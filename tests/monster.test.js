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
  assert.ok(travelled > 100, `прошёл только ${travelled.toFixed(0)} м`);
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

test('в доме игрока не увидеть сквозь стену, но видно через окно', () => {
  const behindWall = { pos: { x: 0.9, y: 0, z: -4 }, yaw: Math.PI };
  assert.ok(!sense(behindWall, still(1.2, -12), world.boxes).seen);
  const atWindow = { pos: { x: -5.6, y: 0, z: -6.8 }, yaw: Math.PI };
  const inside = still(-5.6, -10); // в стороне от переплёта окна
  inside.pos.y = 0.012; // на полу первого этажа, а не в подвале
  const s = sense(atWindow, inside, world.boxes, true);
  assert.ok(s.seen && s.indoors);
});

test('фонарик виден дальше, стены глушат шум', () => {
  const m = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 };
  const at = (z, extra) => ({ pos: { x: 0, y: 0, z }, vel: { x: 0, y: 0, z: 0 }, crouching: false, ...extra });
  assert.ok(!sense(m, at(25), []).seen);
  assert.ok(sense(m, at(25, { light: true }), []).seen);
  const wall = { min: { x: -2, y: 0, z: 4 }, max: { x: 2, y: 3, z: 4.3 } };
  assert.ok(sense(m, at(10, { noise: 14 }), []).heard);
  assert.ok(!sense(m, at(10, { noise: 14 }), [wall]).heard);
});

test('погоня → атака → попадание', () => {
  const m = createMonster(open);
  const events = [];
  for (let i = 0; i < 25 / TICK; i++) {
    const target = { pos: { x: m.pos.x + Math.sin(m.yaw) * 1.5, y: 0, z: m.pos.z + Math.cos(m.yaw) * 1.5 },
      vel: { x: 0, y: 0, z: 0 }, crouching: false };
    const e = m.update(target, TICK);
    if (e) events.push(e);
    if (e === 'hit') break;
  }
  assert.ok(events.includes('alert') && events.includes('hit'), events.join());
});

/** Монстр в открытом поле заметил игрока перед собой. */
function hunting(clock) {
  const m = createMonster({ ...open, ...clock });
  for (let i = 0; i < 60 / TICK && m.state !== 'hunt'; i++) {
    m.update(still(m.pos.x + Math.sin(m.yaw) * 10, m.pos.z + Math.cos(m.yaw) * 10), TICK);
  }
  assert.equal(m.state, 'hunt');
  return m;
}

test('5 секунд не видит и не слышит — поиск, потеря цели, патруль', () => {
  const m = hunting();
  const gone = still(0, -13, { downed: false, vel: { x: 0, y: 0, z: 0 } });
  const states = [];
  const note = (mm) => { if (states.at(-1) !== mm.state) states.push(mm.state); };
  run(m, gone, 9, note);
  assert.deepEqual(states, ['hunt', 'search', 'lost', 'patrol']);
});

test('днём его нет; ночью приходит, в 06:00 уходит в лес и исчезает', () => {
  const clock = { hour: 12 };
  const m = createMonster({ ...world, hour: () => clock.hour }, 3);
  assert.equal(m.state, 'away');
  const hidden = still(0, -13);
  assert.deepEqual(run(m, hidden, 5), []);
  clock.hour = 22;
  assert.ok(run(m, hidden, 40, checkBody).includes('appeared'));
  clock.hour = 6.1;
  assert.ok(run(m, hidden, 90, (mm) => mm.state !== 'away' && checkBody(mm)).includes('vanished'));
  assert.equal(m.state, 'away');
});

test('тихая ночь: не появляется', () => {
  const m = createMonster({ ...open, hour: () => 23, quietNight: () => true });
  assert.deepEqual(run(m, still(0, 0), 30), []);
  assert.equal(m.state, 'away');
});

test('преследуешь после 06:00 — впадает в ярость', () => {
  const clock = { hour: 23 };
  const m = createMonster({ ...open, hour: () => clock.hour });
  clock.hour = 6.5;
  Object.assign(m.pos, { x: 0, z: 0 });
  run(m, still(0, -13), 0.5);
  assert.equal(m.state, 'return');
  const events = [];
  for (let i = 0; i < 5 / TICK && !m.enraged; i++) {
    const e = m.update(still(m.pos.x - 3, m.pos.z), TICK);
    if (e) events.push(e);
  }
  assert.ok(events.includes('enraged') && m.enraged);
  run(m, still(0, -13), 12);
  assert.ok(!m.enraged && ['return', 'away', 'patrol'].includes(m.state), m.state);
});

test('дверь и свет привлекают: идёт проверить и смотрит в окно', () => {
  const m = createMonster(world);
  Object.assign(m.pos, { x: -6, z: -3.8, y: world.groundAt(-6, -3.8) });
  const quiet = still(0, -13, { noise: 0 });
  run(m, quiet, MONSTER.spawnGrace);
  Object.assign(m.pos, { x: -6, z: -3.8, y: world.groundAt(-6, -3.8) });
  m.hear({ x: -6, y: 0, z: -9 }, 40);
  run(m, quiet, 0.1);
  assert.equal(m.state, 'investigate');
  run(m, quiet, 4, checkBody);
  assert.equal(m.state, 'observe');
});

test('долгая ночь у дома: не застревает', () => {
  const m = createMonster(world, 21);
  const hidden = still(0, -13);
  let last = { ...m.pos };
  let still30 = 0;
  let longest = 0;
  const states = new Set();
  run(m, hidden, 900, (mm) => {
    checkBody(mm);
    states.add(mm.state);
    still30 = Math.hypot(mm.pos.x - last.x, mm.pos.z - last.z) < 0.001 ? still30 + TICK : 0;
    longest = Math.max(longest, still30);
    last = { ...mm.pos };
  });
  assert.ok(longest < MONSTER.observeMax + 6, `стоял ${longest.toFixed(0)} с`);
  assert.ok(states.has('patrol') && states.has('observe'), [...states].join());
});

test('от погони можно убежать', () => {
  assert.ok(MONSTER.chaseSpeed < PLAYER.runSpeed);
});
