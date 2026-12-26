import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../src/config.js';
import { isFree } from '../src/player/collision.js';
import { HOME, SPOTS } from '../src/home/config.js';
import { findInteraction } from '../src/home/interactions.js';
import { createHome } from '../src/home/state.js';
import { count } from '../src/items/inventory.js';
import { createItemWorld } from '../src/items/world.js';
import { createMonster } from '../src/monster/brain.js';
import { createWorld } from '../src/world/collision.js';

/** Держим погоду неизменной, чтобы тест не зависел от случая. */
function run(home, seconds, torches = [], weather = home.data.weather) {
  const events = [];
  for (let i = 0; i < Math.round(seconds / TICK); i++) {
    home.data.weatherLeft = 100;
    home.data.weather = weather;
    events.push(...home.update(TICK, torches));
  }
  return events;
}

test('панели включаются днём за 5 секунд и заряжают аккумулятор', () => {
  const h = createHome();
  assert.ok(h.startPanels());
  run(h, 4.8);
  assert.ok(!h.data.panels);
  assert.ok(run(h, 0.4).includes('panelsOn'));
  const before = h.data.battery;
  run(h, 30);
  assert.ok(h.data.battery > before + 5);
});

test('ночью и в грозу панели не включить и не заряжают', () => {
  const night = createHome();
  night.data.time = 23;
  assert.equal(night.panelBlock(), 'Недостаточно солнечного света');
  assert.ok(!night.startPanels());
  night.data.panels = true;
  const b = night.data.battery;
  run(night, 10);
  assert.ok(night.data.battery < b);
  const storm = createHome();
  storm.data.weather = 'storm';
  assert.ok(!storm.startPanels());
});

test('облака и дождь замедляют зарядку', () => {
  const gain = (weather) => {
    const h = createHome();
    h.data.panels = true;
    run(h, 20, [], weather);
    return h.data.battery - HOME.startBattery;
  };
  assert.ok(gain('clear') > gain('cloudy') && gain('cloudy') > gain('rain'));
});

test('авария на 5 минут гасит свет и зарядку, камин горит', () => {
  const h = createHome();
  const torch = { charge: 10, on: false };
  h.data.docked.push(torch);
  h.data.fuel = 400;
  h.data.panels = true;
  h.blackout();
  const b = h.data.battery;
  run(h, 299);
  assert.ok(!h.powered() && h.burning());
  assert.equal(h.data.battery, b);
  assert.equal(torch.charge, 10);
  assert.ok(run(h, 2).includes('restored'));
  assert.ok(h.powered() && torch.charge > 10);
});

test('пустой аккумулятор: света и зарядки нет', () => {
  const h = createHome();
  h.data.battery = 0;
  const torch = { charge: 10, on: false };
  h.data.docked.push(torch);
  run(h, 5);
  assert.ok(!h.powered());
  assert.equal(torch.charge, 10);
});

test('гроза иногда выбивает электричество', () => {
  let outages = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const h = createHome(seed);
    h.setWeather('storm', 120);
    for (let i = 0; i < 120 / TICK; i++) if (h.update(TICK).includes('outage')) outages++;
  }
  assert.ok(outages > 6 && outages < 20, `аварий: ${outages}`);
});

test('камин: нужны дрова, огонь гаснет, когда прогорят', () => {
  const h = createHome();
  const items = createItemWorld();
  const inv = items.loadout();
  const at = (id) => findInteraction(h, inv, { x: SPOTS[id].x + 0.5, y: SPOTS[id].y, z: SPOTS[id].z }, Math.PI / 2, items.create);
  assert.equal(at('fireplace').run, undefined);
  at('woodbox').run();
  assert.equal(count(inv, 'wood'), 1);
  at('fireplace').run();
  assert.ok(h.burning() && count(inv, 'wood') === 0);
  run(h, HOME.logBurn + 1);
  assert.ok(!h.burning());
});

test('зарядная станция принимает и отдаёт фонарик', () => {
  const h = createHome();
  const items = createItemWorld();
  const inv = items.loadout();
  const torch = inv.slots[0];
  torch.charge = 20;
  const use = () => findInteraction(h, inv, { x: SPOTS.charger.x, y: 0, z: SPOTS.charger.z + 1 }, 0, items.create);
  use().run();
  assert.equal(count(inv, 'torch'), 0);
  run(h, 30);
  assert.ok(torch.charge > 45);
  use().run();
  assert.equal(count(inv, 'torch'), 1);
  assert.equal(h.data.docked.length, 0);
});

test('ко всем точкам можно подойти', () => {
  const world = createWorld();
  for (const [id, spot] of Object.entries(SPOTS)) {
    const home = createHome();
    const items = createItemWorld();
    const inv = items.loadout();
    let ok = false;
    for (let a = 0; a < 32 && !ok; a++) {
      for (const r of [0.6, 0.9, 1.2, 1.5]) {
        const pos = { x: spot.x + Math.sin((a * Math.PI) / 16) * r, y: spot.y + 0.02, z: spot.z + Math.cos((a * Math.PI) / 16) * r };
        const yaw = Math.atan2(-(spot.x - pos.x), -(spot.z - pos.z));
        if (isFree(pos, 0.3, 1.8, world.boxes) && findInteraction(home, inv, pos, yaw, items.create)?.id === id) ok = true;
      }
    }
    assert.ok(ok, id);
  }
});

test('монстр не заходит в защитную зону огня', () => {
  const world = { boxes: [], groundAt: () => 0, wards: () => [{ x: 0, z: 10, radius: 4 }] };
  const m = createMonster(world);
  m.pos.x = 0; m.pos.z = 0;
  const target = { pos: { x: 0, y: 0, z: 10 }, vel: { x: 0, y: 0, z: 0 }, crouching: false };
  for (let i = 0; i < 25 / TICK; i++) {
    assert.notEqual(m.update(target, TICK), 'hit');
    assert.ok(Math.hypot(m.pos.x, m.pos.z - 10) >= 4 - 1e-9);
  }
});

test('огонь разгорелся рядом с монстром — он выходит из зоны, а не застревает', () => {
  const fire = { on: false };
  const world = { boxes: [], groundAt: () => 0, wards: () => (fire.on ? [{ x: 0, z: 0, radius: 4 }] : []) };
  const m = createMonster(world);
  m.pos.x = 1; m.pos.z = 0.5;
  fire.on = true;
  const target = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, crouching: false };
  for (let i = 0; i < 4 / TICK; i++) assert.notEqual(m.update(target, TICK), 'hit');
  assert.ok(Math.hypot(m.pos.x, m.pos.z) >= 4 - 0.1);
});

test('у границы огня монстр останавливается и смотрит на игрока', () => {
  const world = { boxes: [], groundAt: () => 0, wards: () => [{ x: 0, z: 0, radius: 4 }] };
  const m = createMonster(world);
  const target = { pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, crouching: false };
  // Пережидаем защиту после появления, потом ставим лицом к игроку.
  for (let i = 0; i < 7 / TICK; i++) m.update({ ...target, downed: true }, TICK);
  m.pos.x = 0; m.pos.z = 9; m.yaw = Math.PI; // дом занимает z от -20 до -8, поэтому стоим с другой стороны
  // Игрок шумит — монстр идёт на звук, а не бродит мимо.
  for (let i = 0; i < 12 / TICK; i++) m.update({ ...target, noise: 14 }, TICK);
  assert.ok(Math.hypot(m.pos.x, m.pos.z) < 5, 'подошёл к границе');
  assert.equal(m.speed, 0);
  assert.equal(m.state, 'observe');
  assert.ok(Math.cos(m.yaw - Math.PI) > 0.98, 'смотрит на игрока');
});

test('события: камин погас, аккумулятор садится и пустеет; тепло рядом с огнём', () => {
  const h = createHome();
  h.data.time = 23;
  h.data.fuel = 1;
  assert.ok(h.warmth({ ...SPOTS.fireplace, x: SPOTS.fireplace.x + 1 }) > 0.9);
  assert.equal(h.warmth({ x: SPOTS.fireplace.x, y: 3.2, z: SPOTS.fireplace.z }), 0);
  assert.ok(run(h, 2).includes('fireOut'));
  assert.equal(h.warmth(SPOTS.fireplace), 0);
  h.data.battery = HOME.lowBattery + 0.01;
  assert.ok(run(h, 1).includes('lowBattery'));
  assert.ok(h.data.flow < 0);
  h.data.battery = 0.01;
  assert.ok(run(h, 1).includes('batteryEmpty'));
});
