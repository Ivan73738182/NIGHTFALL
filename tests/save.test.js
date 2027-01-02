import test from 'node:test';
import assert from 'node:assert/strict';
import { createCar } from '../src/car/car.js';
import { createDirector } from '../src/events/director.js';
import { createHome } from '../src/home/state.js';
import { count, heldItem } from '../src/items/inventory.js';
import { createItemWorld } from '../src/items/world.js';
import { createMonster } from '../src/monster/brain.js';
import { createPlayer } from '../src/player/physics.js';
import { createVitals, damage } from '../src/player/vitals.js';
import { createSlots, SLOT_COUNT, SAVE_VERSION } from '../src/save/slots.js';
import { apply, capture, playerGame } from '../src/save/snapshot.js';
import { loadSettings, normalize, saveSettings } from '../src/settings.js';
import { createWorld } from '../src/world/collision.js';

const memory = () => {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: (k) => map.delete(k) };
};

function newGame() {
  const world = createWorld();
  const home = createHome();
  world.hour = () => home.data.time;
  const director = createDirector();
  const car = createCar(world);
  const items = createItemWorld();
  const monster = createMonster(world);
  return {
    world, home, director, car, items, monster,
    player: createPlayer(world.spawn), look: { yaw: 0, pitch: 0 },
    inventory: items.loadout(), vitals: createVitals(),
  };
}

import { createSession } from '../src/game/session.js';
test('всё состояние мира переживает сохранение и загрузку', () => {
  const g = newGame();
  Object.assign(g.home.data, { night: 7, time: 22.5, battery: 13, fuel: 200, woodbox: 0, panels: true, outage: 40 });
  g.home.data.docked.push(g.items.create('torch'));
  g.world.doors.set('front', true);
  g.items.spawn('wood', { x: 1, y: 0.012, z: -10 });
  damage(g.vitals);
  Object.assign(g.player.pos, { x: 2, y: 3.2, z: -12 });
  g.look.yaw = 1.5;
  g.car.state.fuel = 7;
  g.car.state.x = 11;
  g.car.state.z = 4;
  g.car.enter(0, 'me');
  g.director.data.quietNight = true;

  const slots = createSlots(memory());
  assert.ok(slots.write('solo', 1, capture(g, 1000)));
  const saved = slots.read('solo', 1);
  assert.equal(saved.info.night, 7);
  assert.equal(saved.info.savedAt, 1000);

  const fresh = newGame();
  const loaded = apply(fresh, saved);
  assert.deepEqual(fresh.home.data, g.home.data);
  assert.equal(fresh.world.doors.state().front, true);
  const door = fresh.world.doors.list.find((d) => d.def.id === 'front');
  assert.equal(door.progress, 1);
  assert.deepEqual(fresh.items.state, g.items.state);
  assert.deepEqual(fresh.player.pos, g.player.pos);
  assert.equal(fresh.look.yaw, 1.5);
  assert.equal(loaded.vitals.health, 50);
  assert.equal(heldItem(loaded.inventory).kind, 'torch');
  assert.equal(count(loaded.inventory, 'medkit'), 1);
  assert.equal(fresh.car.state.fuel, 7);
  assert.equal(fresh.car.seatOf('me'), 0);
  assert.ok(Math.abs(fresh.car.boxes[1].min.z - (4 - 0.82)) < 1e-9, 'коробки машины переехали');
  assert.equal(fresh.monster.state, 'away', 'тихая ночь сохранилась');
  assert.ok(fresh.items.create('wood').id > g.items.state.dropped.at(-1).item.id, 'номера не повторяются');
});

test('3 одиночных и 5 LAN слотов независимы; мусор не роняет игру', () => {
  const store = memory();
  const slots = createSlots(store);
  assert.deepEqual(SLOT_COUNT, { solo: 3, lan: 5 });
  assert.equal(slots.list('lan').length, 5);
  slots.write('solo', 0, capture(newGame()));
  assert.equal(slots.read('lan', 0), null);
  assert.equal(slots.read('solo', 1), null);
  assert.ok(!slots.write('solo', 3, {}));
  store.setItem('nightfall.save.solo.2', '{мусор');
  assert.ok(slots.read('solo', 2).damaged);
  slots.remove('solo', 0);
  assert.equal(slots.read('solo', 0), null);
  const broken = createSlots({ getItem() { throw new Error('нет'); }, setItem() { throw new Error('полно'); }, removeItem() {} });
  assert.ok(broken.read('solo', 0).damaged);
  assert.ok(!broken.write('solo', 0, {}));
});

test('настройки сохраняются и не выходят за пределы', () => {
  const store = memory();
  assert.equal(loadSettings(store).quality, 'high');
  saveSettings(store, normalize({ sensitivity: 9, sfx: -1, quality: 'low', fps: 30, showFps: true }));
  const loaded = loadSettings(store);
  const picked = Object.fromEntries(['sensitivity', 'sfx', 'music', 'quality', 'fps', 'showFps', 'color', 'controls'].map((k) => [k, loaded[k]]));
  assert.deepEqual(picked, { sensitivity: 2, sfx: 0, music: 0.7, quality: 'low', fps: 30, showFps: true, color: 0, controls: 'touch' });
});

test('управление: по умолчанию телефон, мышь с клавиатурой запоминается', () => {
  assert.equal(normalize().controls, 'touch');
  assert.equal(normalize({ controls: 'desktop' }).controls, 'desktop');
  assert.equal(normalize({ controls: 'геймпад' }).controls, 'touch');
});

test('испорченная запись заменяется предыдущей копией, удаление убирает обе', () => {
  const map = new Map();
  const slots = createSlots({
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  });
  const save = (night) => ({ version: SAVE_VERSION, info: { night }, world: {} });
  slots.write('solo', 0, save(1));
  slots.write('solo', 0, save(2));
  assert.equal(slots.read('solo', 0).info.night, 2);
  map.set('nightfall.save.solo.0', '{"version":1,"inf'); // запись оборвалась
  assert.equal(slots.read('solo', 0).info.night, 1);
  slots.write('solo', 0, save(3)); // мусор в копию не попадает
  map.set('nightfall.save.solo.0', 'мусор');
  assert.equal(slots.read('solo', 0).info.night, 1);
  slots.remove('solo', 0);
  assert.equal(map.size, 0);
});

test('если на копию нет места, основная всё равно пишется', () => {
  const map = new Map();
  const slots = createSlots({
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (k.endsWith('.bak')) throw new Error('quota');
      map.set(k, v);
    },
    removeItem: (k) => map.delete(k),
  });
  const save = { version: SAVE_VERSION, info: {}, world: {} };
  assert.ok(slots.write('solo', 0, save));
  assert.ok(slots.write('solo', 0, save));
});

test('новое из этапов 4–8 переживает сохранение: фонари, двери, прочность, патроны, события', () => {
  const session = createSession();
  session.clear();
  const p = session.addPlayer('me', 1);
  session.home.data.fixedLamps[2] = 1;
  session.home.data.braced.front = 1;
  p.inventory.slots[2] = { ...session.items.create('pistol'), ammo: 2 };
  p.inventory.slots[3] = { ...session.items.create('axe'), dur: 7 };
  p.inventory.slots[4] = { ...session.items.create('ammo'), n: 9 };
  session.director.data.recent = ['knock', 'hush'];
  const saved = JSON.parse(JSON.stringify(capture(playerGame(session, p))));

  const other = createSession();
  other.clear();
  const q = other.addPlayer('me', 1);
  const loaded = apply(playerGame(other, q), saved);
  assert.equal(other.home.data.fixedLamps[2], 1);
  assert.equal(other.home.data.braced.front, 1);
  assert.equal(loaded.inventory.slots[2].ammo, 2);
  assert.equal(loaded.inventory.slots[3].dur, 7);
  assert.equal(loaded.inventory.slots[4].n, 9);
  assert.deepEqual(other.director.data.recent, ['knock', 'hush']);
});
