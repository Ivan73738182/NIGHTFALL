import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER, TICK } from '../src/config.js';
import { isFree } from '../src/player/collision.js';
import { CAR, createCar, SEATS, toWorld } from '../src/car/car.js';
import { createItemWorld } from '../src/items/world.js';
import { count } from '../src/items/inventory.js';
import { createNav } from '../src/monster/nav.js';
import { createWorld } from '../src/world/collision.js';
import { ROAD } from '../src/world/plan/terrain.js';

function setup() {
  const world = createWorld();
  const car = createCar(world);
  return { world, car };
}
const drive = (car, seconds, input, blockers) => {
  for (let i = 0; i < Math.round(seconds / TICK); i++) car.update(TICK, input, blockers);
};
const openGate = (world) => {
  world.doors.set('garageGate', true);
  for (let i = 0; i < 90; i++) world.doors.update(TICK, []);
};

test('четыре места: в одно не сесть вдвоём, к каждому есть подход', () => {
  const { car, world } = setup();
  assert.equal(SEATS.length, 4);
  SEATS.forEach((seat, i) => {
    const p = toWorld(car.state, Math.sign(seat.x) * 1.35, seat.z);
    p.y = 0.02;
    assert.ok(isFree(p, PLAYER.halfWidth, PLAYER.standHeight, world.boxes), `место ${i}`);
    assert.equal(car.nearestSeat(p), i);
    assert.ok(car.enter(i, `p${i}`));
    assert.ok(!car.enter(i, 'лишний'));
  });
  for (let i = 0; i < 4; i++) {
    const out = car.exit(`p${i}`);
    assert.ok(out && isFree(out, PLAYER.halfWidth, PLAYER.standHeight, world.boxes), `выход ${i}`);
  }
});

test('закрытые ворота держат, в открытые выезжает на дорогу', () => {
  const { car, world } = setup();
  car.enter(0, 'я');
  drive(car, 4, { throttle: 1, steer: 0 });
  assert.ok(car.state.z < -9.9, 'не прошла сквозь ворота');
  openGate(world);
  drive(car, 2.5, { throttle: 1, steer: 0 });
  assert.ok(car.state.z > -3, `выехала: z=${car.state.z.toFixed(1)}`);
});

test('вся лесная дорога проезжается', () => {
  const { car, world } = setup();
  openGate(world);
  car.enter(0, 'я');
  const s = car.state;
  for (const [x, z] of ROAD.slice(1)) {
    let reached = false;
    for (let i = 0; i < 25 / TICK && !reached; i++) {
      // Простой «водитель»: рулит на следующую точку дороги.
      let turn = Math.atan2(-(x - s.x), -(z - s.z)) - s.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      car.update(TICK, { throttle: 0.4, steer: Math.max(-1, Math.min(1, -turn * 2.5)) });
      reached = Math.hypot(x - s.x, z - s.z) < 2;
    }
    assert.ok(reached, `застряла у ${s.x.toFixed(1)}, ${s.z.toFixed(1)} по пути к ${x}, ${z}`);
  }
});

test('без бензина не едет, в движении расходует, канистра заправляет', () => {
  const { car, world } = setup();
  openGate(world);
  car.enter(0, 'я');
  car.state.fuel = 0;
  drive(car, 2, { throttle: 1 });
  assert.equal(car.state.speed, 0);
  const items = createItemWorld();
  const inv = items.loadout();
  items.pickup(items.spawn('fuel', { x: 0, y: 0, z: 0 }).item.id, inv);
  assert.ok(car.refuel(inv));
  assert.equal(car.state.fuel, CAR.canister);
  assert.equal(count(inv, 'fuel'), 0);
  drive(car, 2, { throttle: 1 });
  assert.ok(car.state.z > -11 && car.state.fuel < CAR.canister);
});

test('без водителя стоит; на ходу не выйти; монстр на пути останавливает', () => {
  const { car, world } = setup();
  openGate(world);
  car.enter(1, 'пассажир');
  drive(car, 2, { throttle: 1 });
  assert.equal(car.state.speed, 0);
  car.enter(0, 'я');
  drive(car, 1, { throttle: 1 });
  assert.equal(car.exit('я'), null);
  const ahead = toWorld(car.state, 0, -3);
  drive(car, 3, { throttle: 1 }, [{ x: ahead.x, z: ahead.z, r: 0.5 }]);
  assert.equal(car.state.speed, 0);
});

test('машина не сбивает навигацию монстра', () => {
  const { world } = setup();
  assert.ok(createNav(world.boxes, world.groundAt).isFreeAt(11.1, 5));
});
