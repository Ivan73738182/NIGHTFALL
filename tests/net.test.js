// Хост и гости разговаривают через память вместо Wi-Fi.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSession } from '../src/game/session.js';
import { createClient, createHost } from '../src/net/protocol.js';

const IDLE = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };

function room(guests = 1) {
  const session = createSession();
  session.clear();
  const roster = { me: 0 };
  session.addPlayer('me', 0);
  const wires = new Map();
  const host = createHost({
    session,
    roster,
    selfId: 'me',
    transport: {
      send: (peer, text) => wires.get(peer)?.client.message(text),
      disconnect: (peer) => wires.delete(peer),
    },
  });
  const join = (peer, id = `guest-${peer}`) => {
    const mirror = createSession();
    const events = [];
    const state = { color: null, rejected: null };
    const client = createClient({
      session: mirror,
      id,
      color: 0,
      transport: { send: (_, text) => host.message(peer, text), disconnect() {} },
      on: {
        welcome: (color) => { state.color = color; },
        events: (list) => events.push(...list),
        rejected: (reason) => { state.rejected = reason; },
      },
    });
    wires.set(peer, { client });
    client.start();
    return { id, mirror, client, events, state, me: () => mirror.players.get(id) };
  };
  const list = Array.from({ length: guests }, (_, i) => join(i + 1));
  /** Секунды игры: хост считает мир, гости шлют своё положение. */
  const run = (seconds) => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      for (const g of list) if (wires.size) g.client.tick(1 / 60, { throttle: 0, steer: 0 });
      session.step(1 / 60, { me: IDLE });
      host.publish(session.drain());
      host.tick(1 / 60);
    }
  };
  return { session, host, roster, join, list, run, wires };
}

const place = (player, x, z) => Object.assign(player.body.pos, { x, y: 0.012, z });

test('гости получают разные цвета и видят всех; пятого не пускают', () => {
  const r = room(3);
  r.run(0.2);
  assert.deepEqual(r.list.map((g) => g.state.color), [1, 2, 3]);
  assert.equal(r.list[0].mirror.players.size, 4);
  assert.equal(r.join(9).state.rejected, 'В комнате уже четыре игрока');
});

test('каждый начинает с фонариком, аптечкой и картой, номера вещей не повторяются', () => {
  const r = room(3);
  const ids = [...r.session.players.values()].flatMap((p) => p.inventory.slots.filter(Boolean).map((i) => i.id));
  assert.equal(ids.length, 12);
  assert.equal(new Set(ids).size, 12);
});

test('один предмет не достаётся двоим', () => {
  const r = room(1);
  const [g] = r.list;
  const host = r.session.players.get('me');
  const remote = r.session.players.get(g.id);
  const wood = r.session.items.spawn('wood', { x: -3, y: 0.012, z: -12.4 });
  for (const p of [host, remote]) {
    place(p, -3, -11.5);
    p.look.yaw = 0;
  }
  place(g.me(), -3, -11.5);
  g.me().look.yaw = 0;
  r.run(0.2);
  const key = `item:${wood.item.id}`;
  assert.equal(r.session.prompt('me').key, key);
  assert.equal(g.mirror.prompt(g.id).key, key);
  r.session.act('me', { type: 'use', key });
  g.client.act({ type: 'use', key });
  r.run(0.2);
  const owners = [host, remote].filter((p) => p.inventory.slots.some((i) => i?.id === wood.item.id));
  assert.deepEqual(owners, [host]);
  assert.equal(g.mirror.items.state.dropped.some((d) => d.item.id === wood.item.id), false);
});

test('погода, время, монстр, двери, машина и фонарик видны гостю', () => {
  const r = room(1);
  const [g] = r.list;
  r.session.home.setWeather('storm', 500);
  r.session.home.data.time = 23;
  r.session.world.doors.set('front', true);
  r.session.car.state.fuel = 33;
  r.session.car.state.lights = true;
  g.client.act({ type: 'torch' });
  r.run(1);
  const m = g.mirror;
  assert.equal(m.home.data.weather, 'storm');
  assert.ok(Math.abs(m.home.data.time - r.session.home.data.time) < 0.2);
  assert.equal(m.world.doors.state().front, true);
  assert.equal(Math.round(m.car.state.fuel), 33);
  assert.equal(m.car.state.lights, true);
  assert.equal(m.monster.state, r.session.monster.state);
  assert.ok(Math.hypot(m.monster.pos.x - r.session.monster.pos.x, m.monster.pos.z - r.session.monster.pos.z) < 0.6);
  const host = r.session.players.get(g.id);
  assert.equal(host.inventory.slots[0].on, true);
  assert.equal(m.players.get(g.id).inventory.slots[0].on, true);
});

test('движение гостя доходит до хоста', () => {
  const r = room(1);
  const [g] = r.list;
  for (let i = 0; i < 60; i++) {
    g.mirror.stepLocal(g.id, { ...IDLE, moveY: 1, yaw: g.me().look.yaw }, 1 / 60);
    r.run(1 / 60);
  }
  r.run(0.2);
  const a = r.session.players.get(g.id).body.pos;
  const b = g.me().body.pos;
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 0.3);
  assert.ok(Math.hypot(b.x - -3, b.z - -11.5) > 1);
});

test('монстр выбирает видимого игрока и бьёт именно его', () => {
  const r = room(1);
  const [g] = r.list;
  r.session.home.data.time = 23;
  r.session.monster.reset();
  const host = r.session.players.get('me');
  const remote = r.session.players.get(g.id);
  place(host, -3, -12);      // в доме
  place(g.me(), 0, 8);       // на улице
  place(remote, 0, 8);
  Object.assign(r.session.monster.pos, { x: 0, y: 0, z: 13 });
  r.session.monster.yaw = Math.PI;
  r.run(16);
  assert.equal(host.vitals.health, 100);
  assert.ok(remote.vitals.health < 100);
  assert.equal(g.me().vitals.health, remote.vitals.health);
});

test('упавшего поднимают аптечкой, таймер общий', () => {
  const r = room(1);
  const [g] = r.list;
  const host = r.session.players.get('me');
  const remote = r.session.players.get(g.id);
  place(host, -3, -11.5);
  place(remote, -3, -12.3);
  place(g.me(), -3, -12.3);
  Object.assign(remote.vitals, { health: 0, state: 'downed', downLeft: 120 });
  r.run(3);
  assert.ok(g.me().vitals.downLeft < 118 && g.me().vitals.downLeft > 115);
  const found = r.session.prompt('me');
  assert.equal(found.key, `revive:${g.id}`);
  r.session.act('me', { type: 'use', key: found.key });
  r.run(3);
  assert.equal(g.me().vitals.state, 'downed', 'подъём не мгновенный');
  assert.ok(r.session.prompt('me').progress > 0.4);
  assert.ok(g.mirror.players.get('me').care.left < 4, 'гость видит, что его поднимают');
  r.run(3.5);
  assert.deepEqual([g.me().vitals.state, g.me().vitals.health], ['alive', 20]);
  assert.equal(host.inventory.slots.some((i) => i?.kind === 'medkit'), false);
});

test('отошёл — подъём прерван, аптечка цела', () => {
  const r = room(1);
  const [g] = r.list;
  const host = r.session.players.get('me');
  const remote = r.session.players.get(g.id);
  place(host, -3, -11.5);
  place(remote, -3, -12.3);
  place(g.me(), -3, -12.3);
  Object.assign(remote.vitals, { health: 0, state: 'downed', downLeft: 120 });
  r.run(0.2);
  r.session.act('me', { type: 'use', key: `revive:${g.id}` });
  r.run(2);
  place(host, -3, -9);
  r.run(6);
  assert.equal(remote.vitals.state, 'downed');
  assert.equal(host.care, null);
  assert.ok(host.inventory.slots.some((i) => i?.kind === 'medkit'));
});

test('через две минуты без помощи — смерть, действия запрещены', () => {
  const r = room(1);
  const [g] = r.list;
  const remote = r.session.players.get(g.id);
  Object.assign(remote.vitals, { health: 0, state: 'downed', downLeft: 0.5 });
  r.run(1);
  assert.equal(g.me().vitals.state, 'dead');
  g.client.act({ type: 'drop', index: 0 });
  assert.ok(remote.inventory.slots[0]);
});

test('передача вещи соседу', () => {
  const r = room(1);
  const [g] = r.list;
  const host = r.session.players.get('me');
  const remote = r.session.players.get(g.id);
  place(host, -3, -11.5);
  place(remote, -3, -12.3);
  place(g.me(), -3, -12.3);
  r.run(0.2);
  assert.equal(g.mirror.giveTarget(g.id).id, 'me');
  g.client.act({ type: 'give', index: 1 });
  r.run(0.2);
  assert.equal(host.inventory.slots.filter((i) => i?.kind === 'medkit').length, 2);
  assert.equal(g.me().inventory.slots[1], null);
});

test('машина: гость за рулём ведёт, хост сидит пассажиром', () => {
  const r = room(1);
  const [g] = r.list;
  const car = r.session.car;
  r.session.world.doors.restore({ garageGate: true });
  const host = r.session.players.get('me');
  place(host, 12.45, -12.65);
  place(g.me(), 9.75, -12.65);
  place(r.session.players.get(g.id), 9.75, -12.65);
  r.run(0.2);
  const driverDoor = g.mirror.prompt(g.id);
  const passenger = r.session.prompt('me');
  assert.ok(driverDoor?.key.startsWith('seat:'), driverDoor?.key);
  assert.ok(passenger?.key.startsWith('seat:'), passenger?.key);
  g.client.act({ type: 'use', key: driverDoor.key });
  r.session.act('me', { type: 'use', key: passenger.key });
  r.run(0.3);
  assert.equal(car.state.seats.filter(Boolean).length, 2);
  assert.ok(g.events.some((e) => e.type === 'teleport' && e.seat >= 0));
});

test('вышедший освобождает место, вернувшись — получает свои вещи и цвет', () => {
  const r = room(2);
  const [a] = r.list;
  const remote = r.session.players.get(a.id);
  remote.inventory.slots[1] = null;
  r.host.closed(1);
  r.run(0.2);
  assert.equal(r.session.online().length, 2);
  assert.equal(r.list[1].mirror.players.has(a.id), false);
  const again = r.join(7, a.id);
  assert.equal(again.state.color, 1);
  assert.equal(again.me().inventory.slots[1], null);
});

test('чужая версия и мусор в сети не ломают хост', () => {
  const r = room(1);
  r.host.message(5, 'не json');
  r.host.message(1, '{"t":"act","a":{"type":"чит"}}');
  r.host.message(1, '{"t":"move","e":0,"pos":{"x":null}}');
  const answers = [];
  r.wires.set(5, { client: { message: (t) => answers.push(JSON.parse(t)) } });
  r.host.message(5, '{"t":"hello","v":0,"id":"old-phone"}');
  assert.equal(answers[0].t, 'reject');
  assert.equal(r.session.players.has('old-phone'), false);
  r.run(0.2);
});

test('комната сохраняется: после загрузки у гостя те же вещи, цвет и место', async () => {
  const { applyRoom, captureRoom } = await import('../src/save/snapshot.js');
  const r = room(2);
  const [a] = r.list;
  const remote = r.session.players.get(a.id);
  remote.inventory.slots[1] = r.session.items.create('wood');
  place(remote, 2, -10);
  r.session.home.data.night = 3;
  const save = JSON.parse(JSON.stringify(captureRoom(r.session, r.roster)));

  const next = createSession();
  next.clear();
  next.addPlayer('me', 0);
  const roster = applyRoom(next, save);
  assert.equal(next.home.data.night, 3);
  assert.equal(next.online().length, 1);
  const host = createHost({ session: next, roster, selfId: 'me', transport: { send() {}, disconnect() {} } });
  host.message(1, JSON.stringify({ t: 'hello', v: 1, id: a.id, color: 3 }));
  const back = next.players.get(a.id);
  assert.equal(back.color, 1);
  assert.equal(back.inventory.slots[1].kind, 'wood');
  assert.equal(back.body.pos.x, 2);
  const fresh = next.items.create('wood');
  assert.ok(![...next.players.values()].some((p) => p.inventory.slots.some((i) => i?.id === fresh.id)));
});
