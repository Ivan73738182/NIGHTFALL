// Полная синхронизация и плавность по сети. Часы поддельные: можно задать задержку и разброс.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSession } from '../src/game/session.js';
import { createStream } from '../src/net/interp.js';
import { createClient, createHost } from '../src/net/protocol.js';

const IDLE = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };
const DT = 1 / 60;

/** Хост и один гость. Сообщения идут lag секунд ± spread, по порядку, как в TCP. */
function room({ lag = 0.03, spread = 0 } = {}) {
  let time = 100;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const queue = [];
  const last = {};
  const post = (to, run) => {
    last[to] = Math.max(last[to] ?? 0, time + lag + random() * spread);
    queue.push({ at: last[to], run });
  };
  const session = createSession();
  session.clear();
  session.addPlayer('me', 0);
  const mirror = createSession();
  let client = null;
  const host = createHost({
    session, roster: { me: 0 }, selfId: 'me', now: () => time,
    transport: { send: (_, text) => post('guest', () => client.message(text)), disconnect() {} },
  });
  client = createClient({
    session: mirror, id: 'guest-1', color: 1, now: () => time + 500, // часы телефонов разные
    transport: { send: (_, text) => post('host', () => host.message(1, text)), disconnect() {} },
    on: { welcome() {}, events() {}, rejected: (r) => assert.fail(r) },
  });
  client.start();
  const input = { throttle: 0, steer: 0 };
  const command = { ...IDLE };
  const mine = { ...IDLE };
  const run = (seconds, each) => {
    for (let t = 0; t < seconds - 1e-9; t += DT) {
      time += DT;
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= time) queue.shift().run();
      if (client.ready()) {
        client.drive(DT, input);
        mirror.stepLocal('guest-1', command, DT);
        client.tick(DT, input);
      }
      session.step(DT, { me: mine });
      host.publish(session.drain());
      host.tick(DT);
      each?.();
    }
  };
  run(0.5);
  return {
    session, mirror, host, client, run, input, command, mine,
    guest: () => session.players.get('guest-1'),
    self: () => mirror.players.get('guest-1'),
  };
}

test('поток рисует ровное движение при неровном приходе пакетов', () => {
  const stream = createStream(0.05);
  let seed = 3;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const inbox = [];
  let arrival = 0;
  for (let i = 0; i < 200; i++) {
    arrival = Math.max(arrival, i * 0.05 + 0.02 + random() * 0.06);
    inbox.push({ ts: i * 0.05, at: arrival });
  }
  const steps = [];
  let before = null;
  for (let now = 0; now < 9.5; now += DT) {
    while (inbox.length && inbox[0].at <= now) {
      const m = inbox.shift();
      stream.push(m.ts, m.at, { x: m.ts * 4, y: 0, z: 0, yaw: 0 });
    }
    const at = stream.read(now);
    if (at && now > 3) {
      if (before !== null) steps.push(at.x - before);
      before = at.x;
    }
  }
  const ideal = 4 * DT;
  assert.ok(Math.min(...steps) > -0.01, 'без рывков назад');
  assert.ok(Math.max(...steps) < ideal * 2.5, `без скачков вперёд: ${Math.max(...steps)}`);
  assert.ok(stream.delay() < 0.2, 'задержка остаётся небольшой');
});

test('поворот идёт по короткой дуге, а перенос не «скользит»', () => {
  const stream = createStream(0.05);
  stream.push(0, 0, { x: 0, y: 0, z: 0, yaw: 3.1 });
  stream.push(0.05, 0.05, { x: 0, y: 0, z: 0, yaw: -3.1 });
  assert.ok(Math.abs(stream.read(0.09).yaw) > 3);
  stream.push(0.1, 0.1, { x: 40, y: 0, z: 0, yaw: 0 });
  assert.equal(stream.read(0.1).x, 40);
});

test('присед виден обоим', () => {
  const r = room();
  r.command.crouch = true;
  r.run(0.5);
  assert.equal(r.guest().body.crouching, true);
  r.command.crouch = false;
  r.mine.crouch = true;
  r.run(0.5);
  assert.equal(r.guest().body.crouching, false);
  assert.equal(r.mirror.players.get('me').body.crouching, true, 'гость видит присевшего хоста');
});

test('предмет в руке и фонарик видны обоим', () => {
  const r = room();
  r.client.act({ type: 'select', index: 1 });
  assert.equal(r.self().inventory.held, 1, 'у себя сразу');
  r.session.act('me', { type: 'select', index: 0 });
  r.session.act('me', { type: 'torch' });
  r.run(0.3);
  assert.equal(r.guest().inventory.held, 1);
  const hostOnGuest = r.mirror.players.get('me').inventory;
  assert.equal(hostOnGuest.held, 0);
  assert.equal(hostOnGuest.slots[0].on, r.session.players.get('me').inventory.slots[0].on);
});

test('свой фонарик переключается сразу и не мигает назад при медленной сети', () => {
  const r = room({ lag: 0.15 });
  r.client.act({ type: 'select', index: 0 });
  r.run(0.6);
  const lit = () => Boolean(r.self().inventory.slots[0].on);
  const was = lit();
  r.client.act({ type: 'torch' });
  assert.equal(lit(), !was);
  const seen = [];
  r.run(0.8, () => seen.push(lit()));
  assert.ok(seen.every((v) => v === !was));
  assert.equal(Boolean(r.guest().inventory.slots[0].on), !was);
});

test('время, погода и свет одинаковые', () => {
  const r = room();
  r.session.home.data.time = 23.5;
  r.session.home.setWeather('storm');
  r.session.home.data.battery = 41;
  r.run(0.3);
  const a = r.session.home.data;
  const b = r.mirror.home.data;
  assert.ok(Math.abs(a.time - b.time) < 0.05);
  assert.equal(b.night, a.night);
  assert.equal(b.weather, 'storm');
  assert.ok(Math.abs(a.battery - b.battery) < 1);
});

function seat(r, id, at) {
  r.session.car.enter(at, id);
  r.run(0.3);
}

test('фары: водитель-гость включает их сразу, хост видит', () => {
  const r = room({ lag: 0.1 });
  seat(r, 'guest-1', 0);
  r.client.act({ type: 'torch' });
  assert.equal(r.mirror.car.state.lights, true);
  r.run(0.5);
  assert.equal(r.session.car.state.lights, true);
  assert.equal(r.mirror.car.state.lights, true);
});

test('фары, включённые хостом за рулём, видит гость', () => {
  const r = room();
  seat(r, 'me', 0);
  r.session.act('me', { type: 'torch' });
  r.run(0.2);
  assert.equal(r.mirror.car.state.lights, true);
});

test('руль гостя отзывается сразу и сходится с хостом', () => {
  const r = room({ lag: 0.12, spread: 0.03 });
  seat(r, 'guest-1', 0);
  const start = r.mirror.car.state.z;
  r.input.throttle = 1;
  r.run(0.1);
  assert.notEqual(r.mirror.car.state.z, start, 'машина тронулась до ответа хоста');
  let back = 0;
  let before = start;
  const sign = Math.sign(r.mirror.car.state.z - start);
  r.run(1, () => {
    const { z } = r.mirror.car.state;
    if ((z - before) * sign < -0.02) back += 1;
    before = z;
  });
  assert.equal(back, 0, 'машину не дёргает назад');
  r.input.throttle = 0;
  r.run(5);
  const { x, z } = r.session.car.state;
  assert.ok(Math.hypot(r.mirror.car.state.x - x, r.mirror.car.state.z - z) < 0.4);
});

test('гость видит плавное положение хоста и монстра', () => {
  const r = room();
  const me = r.session.players.get('me');
  const x = me.body.pos.x;
  let biggest = 0;
  let before = null;
  r.run(1, () => {
    me.body.pos.x += 0.03;
    const pose = r.client.pose('me');
    if (pose && before !== null && pose.x > x + 0.3) biggest = Math.max(biggest, Math.abs(pose.x - before));
    before = pose?.x ?? null;
  });
  assert.ok(biggest > 0 && biggest < 0.075, `шаг ${biggest}`);
  assert.ok(r.client.pose('monster'));
  assert.ok(r.host.pose('guest-1'));
});
