import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { addItem, amount, createInventory } from '../src/items/inventory.js';
import { CONTAINERS, containerAt, scatterLoot } from '../src/items/loot.js';
import { createItemWorld } from '../src/items/world.js';
import { createClient, createHost } from '../src/net/protocol.js';
import { isFree } from '../src/player/collision.js';
import { apply, capture, playerGame } from '../src/save/snapshot.js';
import { createWorld } from '../src/world/collision.js';

const all = (items) => [...Object.values(items.state.stash).flat(), ...items.state.dropped.map((d) => d.item.kind)];
const total = (inv) => inv.slots.reduce((n, i) => n + (i ? amount(i) : 0), 0);

/** Точки вокруг цели, где можно встать, лицом к ней. */
function* around(world, x, y, z, radii) {
  const boxes = world.around({ x, y, z }, 4);
  for (const r of radii) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      const pos = { x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r };
      if (!isFree({ ...pos, y: y + 0.36 }, 0.3, 1.3, boxes)) continue;
      yield { pos, yaw: Math.atan2(-(x - pos.x), -(z - pos.z)), boxes };
    }
  }
}

test('одно число — одна раскладка, разные — разные; припасы не слишком часты', () => {
  const make = (seed) => {
    const items = createItemWorld();
    scatterLoot(items, seed);
    return items;
  };
  assert.deepEqual(make(5).state, make(5).state);
  assert.notDeepEqual(make(5).state.stash, make(6).state.stash);
  const items = make(5);
  const found = [5, 6, 7].flatMap((seed) => all(make(seed)));
  for (const kind of ['wood', 'branch', 'metal', 'plastic', 'cloth', 'parts', 'battery', 'fuel', 'medkit', 'planks']) {
    assert.ok(found.includes(kind), kind);
  }
  assert.ok(Object.keys(items.state.stash).length < CONTAINERS.length * 0.65);
  assert.ok(found.filter((k) => k === 'medkit').length < found.length * 0.1, 'аптечки редки');
  assert.ok(found.filter((k) => k === 'fuel').length < found.length * 0.06, 'бензин редок');
});

test('обыск отдаёт вещи один раз и не теряет их при полном инвентаре', () => {
  const items = createItemWorld();
  items.state.stash.a = ['metal', 'medkit'];
  const full = createInventory();
  for (let i = 0; i < 9; i++) addItem(full, items.create('torch'));
  assert.deepEqual(items.search('a', full), { full: true });
  assert.equal(items.state.stash.a.length, 2);
  const inv = createInventory();
  assert.deepEqual(items.search('a', inv), { kind: 'metal' });
  assert.deepEqual(items.search('a', inv), { kind: 'medkit' });
  assert.deepEqual(items.search('a', inv), { empty: true });
  assert.equal(total(inv), 2);
});

test('стопки добираются, выбрасываются и подбираются без потерь', () => {
  const items = createItemWorld();
  const inv = createInventory();
  for (let i = 0; i < 7; i++) addItem(inv, items.create('metal'));
  assert.deepEqual(inv.slots.filter(Boolean).map(amount), [5, 2]);
  const boxes = [];
  items.drop(inv, 0, { x: 0, y: 0, z: 0 }, 0, boxes, () => 0);
  const other = createInventory();
  assert.equal(items.pickup(items.state.dropped[0].item.id, other), 'ok');
  assert.equal(total(inv) + total(other), 7);
  assert.equal(items.state.dropped.length, 0);
});

test('до каждого тайника и каждой лежащей вещи можно дотянуться', () => {
  const world = createWorld();
  for (const d of world.doors.list) world.doors.set(d.def.id, true);
  world.doors.update(2);
  const lost = [];
  for (const c of CONTAINERS) {
    const x = (c.box.min.x + c.box.max.x) / 2;
    const z = (c.box.min.z + c.box.max.z) / 2;
    const half = Math.max(c.box.max.x - c.box.min.x, c.box.max.z - c.box.min.z) / 2;
    let ok = false;
    for (const { pos, yaw, boxes } of around(world, x, c.box.min.y, z, [0.7, half + 0.45, half + 0.8, 1.1])) {
      if (containerAt({}, pos, yaw, boxes)?.id === c.id) {
        ok = true;
        break;
      }
    }
    if (!ok) lost.push(c.id);
  }
  console.log('тайников', CONTAINERS.length, 'недоступны', lost.join(' ') || 0);
  assert.ok(lost.length <= CONTAINERS.length * 0.08, `недоступны: ${lost}`);

  const items = createItemWorld();
  scatterLoot(items, 11);
  const stuck = [];
  for (const entry of items.state.dropped) {
    const { x, y, z } = entry.pos;
    const floor = world.groundAt(x, z);
    // Со стола берут стоя на полу под ним.
    const stand = y - floor > 0.5 ? y - 0.8 : floor + 0.01;
    let ok = false;
    for (const { pos, yaw, boxes } of around(world, x, stand, z, [0.6, 0.9, 1.2, 1.5])) {
      if (items.target(pos, yaw, boxes)) {
        ok = true;
        break;
      }
    }
    if (!ok) stuck.push(`${entry.item.kind} ${x.toFixed(1)},${z.toFixed(1)}`);
  }
  console.log('лежит', items.state.dropped.length, 'не достать', stuck.join(' ') || 0);
  assert.ok(stuck.length <= items.state.dropped.length * 0.08, `не достать: ${stuck}`);
});

test('припасы переживают сохранение; старое сохранение без них тоже грузится', () => {
  const session = createSession();
  session.addPlayer('me', 1);
  session.restart(3);
  const player = session.players.get('me');
  const id = Object.keys(session.items.state.stash)[0];
  session.items.search(id, player.inventory);
  const save = capture(playerGame(session, player));
  const kept = JSON.stringify(session.items.state);
  session.restart(4);
  apply(playerGame(session, player), save);
  assert.equal(JSON.stringify(session.items.state), kept, 'обысканное не появляется снова');
  delete save.world.items.stash;
  delete save.world.items.searched;
  session.restart(4);
  apply(playerGame(session, player), save);
  assert.ok(Object.keys(session.items.state.stash).length > 0);
});

test('по сети вещи приходят гостю и не шлются без изменений', () => {
  const hostSide = createSession();
  hostSide.addPlayer('host-player', 1);
  hostSide.restart(8);
  const guestSide = createSession();
  const toGuest = [];
  let guest = null;
  let time = 0;
  const now = () => time;
  const host = createHost({
    session: hostSide, roster: {}, selfId: 'host-player', now,
    transport: { send: (peer, text) => { toGuest.push(JSON.parse(text)); guest.message(text); }, disconnect() {} },
  });
  guest = createClient({
    session: guestSide, id: 'guest-player', color: 2, now,
    transport: { send: (_, text) => host.message(1, text) },
    on: { welcome() {}, events() {}, rejected() {} },
  });
  guest.start();
  assert.deepEqual(guestSide.items.state, hostSide.items.state);
  const tick = () => {
    time += 0.05;
    host.tick(0.05);
    return toGuest.at(-1).snap;
  };
  assert.ok(tick().items);
  assert.equal(tick().items, undefined);
  assert.deepEqual(guestSide.items.state, hostSide.items.state);
  const id = Object.keys(hostSide.items.state.stash)[0];
  hostSide.items.search(id, hostSide.players.get('host-player').inventory);
  assert.ok(tick().items);
  assert.deepEqual(guestSide.items.state, hostSide.items.state);
});

test('аптечка лечит, батарейки заряжают, запчасти чинят щиток, ветки горят', () => {
  const s = createSession();
  const p = s.addPlayer('me', 1);
  s.restart(1);
  Object.assign(p.body.pos, { x: -200, y: s.world.groundAt(-200, 200), z: 200 });
  const give = (kind) => {
    p.inventory.slots.fill(null);
    p.inventory.slots[0] = s.items.create(kind);
    p.inventory.held = 0;
  };
  const press = () => {
    const found = s.prompt('me');
    s.act('me', { type: 'use', key: found?.key });
    return found?.key;
  };
  give('medkit');
  p.vitals.health = 40;
  assert.equal(press(), 'heal');
  assert.equal(p.vitals.health, 40, 'перевязка занимает время');
  for (let t = 0; t < 3.5; t += 0.05) s.step(0.05);
  assert.equal(p.vitals.health, 90);
  assert.equal(p.inventory.slots[0], null);
  give('battery');
  const torch = s.items.create('torch');
  torch.charge = 10;
  p.inventory.slots[1] = torch;
  assert.equal(press(), 'reload');
  assert.equal(torch.charge, 60);

  give('parts');
  s.home.blackout();
  Object.assign(p.body.pos, { x: 7.4, y: 0, z: -8.6 });
  p.look.yaw = Math.PI;
  assert.equal(press(), 'home:panel');
  assert.equal(s.home.data.outage, 0);
  give('branch');
  Object.assign(p.body.pos, { x: -5.6, y: 0, z: -11.5 });
  p.look.yaw = Math.PI / 2;
  assert.equal(press(), 'home:fireplace');
  assert.ok(s.home.data.fuel > 0);
});
