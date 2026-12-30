import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../src/config.js';
import { overlaps } from '../src/player/collision.js';
import { createMonster } from '../src/monster/brain.js';
import { createIndoor, LEVELS, ROOMS } from '../src/monster/indoor.js';
import { inSafeZone } from '../src/monster/nav.js';
import { createWorld } from '../src/world/collision.js';
import { createSession } from '../src/game/session.js';

const indoor = createIndoor();
const door = { x: 0, z: -4.6, level: 1 };

test('из двора есть путь в каждую комнату всех этажей', () => {
  for (const room of ROOMS) {
    const path = indoor.findPath(door, room);
    const end = path.at(-1);
    assert.equal(end.level, room.level, `этаж ${room.level} у ${room.x}, ${room.z}`);
    assert.ok(Math.hypot(end.x - room.x, end.z - room.z) < 1.2, `не дошёл до ${room.x}, ${room.z}, level ${room.level}`);
  }
});

/** Мир с выключателем: монстр у крыльца, игрок в комнате. */
function scene(dark) {
  const world = createWorld();
  const state = { dark, opened: [] };
  world.dark = () => state.dark;
  world.openDoor = (id) => { state.opened.push(id); world.doors.set(id, true); world.doors.update(5); };
  const monster = createMonster(world);
  Object.assign(monster.pos, { x: 0, y: 0, z: -4 });
  return { world, state, monster };
}
const player = (x, y, z) => ({ id: 'a', pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 }, crouching: false });

function run(monster, target, seconds, each) {
  const events = [];
  for (let i = 0; i < seconds / TICK; i++) {
    const e = monster.update(target, TICK);
    if (e) events.push(e);
    if (each?.(monster)) break;
  }
  return events;
}

test('при свете монстр в дом не заходит', () => {
  const { monster } = scene(false);
  run(monster, player(-4, 0.012, -10), 60, (m) => assert.ok(!inSafeZone(m.pos.x, m.pos.z)));
});

for (const [name, x, y, z] of [['гостиной', -3, 0.012, -10], ['спальне наверху', -4, 3.2, -10], ['подвале', 4, -3, -13], ['гараже', 11.2, 0.014, -13]]) {
  test(`без света находит и бьёт игрока в ${name}`, () => {
    const { monster } = scene(true);
    let hit = false;
    const events = run(monster, player(x, y, z), 120, () => false);
    hit = events.includes('hit');
    assert.ok(hit, `не дошёл: ${monster.state} ${monster.pos.x.toFixed(1)} ${monster.pos.y.toFixed(1)} ${monster.pos.z.toFixed(1)}`);
    assert.ok(Math.abs(monster.pos.y - y) < 1.7);
  });
}

test('в доме не проходит сквозь стены и мебель', () => {
  const { world, monster } = scene(true);
  run(monster, player(-4, 3.2, -10), 60, (m) => {
    if (m.state !== 'raid' || !LEVELS.some((l) => Math.abs(m.pos.y - l) < 0.05)) return false;
    const inner = world.boxes.find((b) => !b.breakable && !world.doors.boxes.includes(b)
      && b.max.y > m.pos.y + 0.5 && overlaps(m.pos, 0.15, 1.6, b));
    assert.ok(!inner, `внутри препятствия у ${m.pos.x.toFixed(2)}, ${m.pos.y.toFixed(2)}, ${m.pos.z.toFixed(2)}`);
    return false;
  });
});

test('закрытую дверь сначала ломает со стуком', () => {
  const { monster, state } = scene(true);
  const events = run(monster, player(-3, 0.012, -10), 90);
  assert.ok(events.some((e) => e.type === 'bang'));
  assert.ok(state.opened.length > 0);
});

test('свет вернулся — выходит из дома', () => {
  const { monster, state } = scene(true);
  const target = player(-4, 3.2, -10);
  run(monster, target, 90, (m) => m.pos.y > 3);
  assert.ok(monster.pos.y > 3, 'поднялся на второй этаж');
  state.dark = false;
  run(monster, target, 60, (m) => m.state === 'patrol');
  assert.equal(monster.state, 'patrol');
  assert.ok(!inSafeZone(monster.pos.x, monster.pos.z), 'остался в доме');
  assert.ok(Math.abs(monster.pos.y) < 0.5);
});

test('в игре: пустой аккумулятор впускает монстра', () => {
  const s = createSession();
  s.clear?.();
  const p = s.addPlayer('me', 0);
  s.home.data.time = 23;
  s.home.data.battery = 0;
  s.monster.reset();
  Object.assign(p.body.pos, { x: -3, y: 0.012, z: -10 });
  let entered = false;
  for (let i = 0; i < 180 / TICK && !entered; i++) {
    s.home.data.battery = 0;
    s.step(TICK);
    entered = inSafeZone(s.monster.pos.x, s.monster.pos.z);
  }
  assert.ok(entered);
});

test('по лестницам идёт плавно, без прыжков по высоте', () => {
  for (const [x, y, z] of [[-4, 3.2, -10], [4, -3, -13]]) {
    const { monster, state } = scene(true);
    let last = 0;
    let worst = 0;
    run(monster, player(x, y, z), 60, (m) => {
      worst = Math.max(worst, Math.abs(m.pos.y - last));
      last = m.pos.y;
      return false;
    });
    state.dark = false; // и на обратном пути тоже
    run(monster, player(x, y, z), 40, (m) => {
      worst = Math.max(worst, Math.abs(m.pos.y - last));
      last = m.pos.y;
      return false;
    });
    assert.ok(worst < 0.15, `скачок ${worst.toFixed(2)} м к этажу ${y}`);
  }
});

test('после выхода из дома не застревает у стен', () => {
  for (const [x, y, z] of [[-3, 0.012, -10], [-4, 3.2, -10], [4, -3, -13], [11.2, 0.014, -13]]) {
    const { monster, state } = scene(true);
    run(monster, player(x, y, z), 120, () => false);
    state.dark = false;
    const away = player(150, 0, 150);
    run(monster, away, 60, (m) => m.state === 'patrol');
    assert.equal(monster.state, 'patrol', `не вышел: ${x}, ${y}, ${z}`);
    const from = { ...monster.pos };
    let far = 0;
    run(monster, away, 40, (m) => {
      far = Math.max(far, Math.hypot(m.pos.x - from.x, m.pos.z - from.z));
      return far > 4;
    });
    assert.ok(far > 4, `застрял у ${from.x.toFixed(1)}, ${from.z.toFixed(1)}`);
  }
});
