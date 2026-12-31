import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSession } from '../src/game/session.js';
import { BUILDING } from '../src/world/plan/building.js';
import { autoPan, CAMERAS, DESK, nearDesk, viewPoint } from '../src/world/plan/cameras.js';
import { FURNITURE } from '../src/world/plan/props.js';

const distance = (b, p) => Math.hypot(...['x', 'y', 'z'].map((k) => Math.max(b.min[k] - p[k], 0, p[k] - b.max[k])));
const walls = BUILDING.filter((b) => b.material !== 'glass');

test('камеры не залезают в стены, как бы ни повернулись', () => {
  for (const c of CAMERAS) {
    for (let pan = -c.sweep; pan <= c.sweep + 1e-9; pan += c.sweep / 6) {
      const head = Math.min(...walls.map((b) => distance(b, c)));
      assert.ok(head > 0.16, `${c.id}: корпус в стене (${head.toFixed(2)})`);
      const eye = viewPoint(c, c.yaw + pan);
      assert.ok(walls.every((b) => distance(b, eye) > 0.08), `${c.id}: объектив в стене`);
      // Перед объективом есть на что смотреть: полметра чисто.
      const ahead = {
        x: eye.x - Math.sin(c.yaw + pan) * 0.5, y: eye.y - 0.18, z: eye.z - Math.cos(c.yaw + pan) * 0.5,
      };
      assert.ok(walls.every((b) => distance(b, ahead) > 0), `${c.id}: смотрит в стену`);
    }
  }
});

test('камеры есть и в доме, и снаружи, и они крутятся', () => {
  assert.ok(CAMERAS.filter((c) => c.outside).length >= 4);
  assert.ok(CAMERAS.filter((c) => !c.outside).length >= 3);
  CAMERAS.forEach((c, i) => {
    const pans = Array.from({ length: 40 }, (_, t) => autoPan(c, i, t));
    assert.ok(Math.max(...pans) - Math.min(...pans) > c.sweep, c.id);
  });
});

test('встать можно на свободное место рядом со стулом', () => {
  assert.ok(nearDesk(DESK.stand));
  const solid = [...BUILDING, ...FURNITURE.map((f) => f.coll).filter(Boolean)];
  const { x, y, z } = DESK.stand;
  assert.ok(!solid.some((b) => b.min.x < x + 0.3 && b.max.x > x - 0.3 && b.min.z < z + 0.3 &&
    b.max.z > z - 0.3 && b.min.y < y + 1.7 && b.max.y > y + 0.1));
});

const seatPlayer = (session, id) => {
  const p = session.players.get(id);
  Object.assign(p.body.pos, DESK.stand);
  p.look.yaw = 0;
  session.act(id, { type: 'use', key: 'desk' });
  return p;
};

test('за компьютер садится один, встаёт по кнопке; камеры тратят аккумулятор', () => {
  const session = createSession();
  session.clear();
  session.addPlayer('a', 0);
  session.addPlayer('b', 1);
  const a = seatPlayer(session, 'a');
  assert.ok(a.desk);
  assert.deepEqual(a.body.pos, DESK.seat);
  assert.equal(session.prompt('a'), null);
  const b = seatPlayer(session, 'b');
  assert.ok(!b.desk, 'стул один');
  session.step(1 / 60, { a: { moveX: 1, moveY: 1, yaw: 0, run: true, crouch: false, jump: true } });
  assert.deepEqual(a.body.pos, DESK.seat, 'сидя не ходят');
  assert.ok(session.snapshot().players.find((p) => p.id === 'a').desk, 'друг видит, что сидит');

  const spent = (watching) => {
    session.home.data.battery = 50;
    session.home.data.panels = false;
    a.desk = watching;
    for (let i = 0; i < 60; i++) session.step(1 / 60, {});
    return 50 - session.home.data.battery;
  };
  assert.ok(spent(true) > spent(false) + 0.05);
  a.desk = true;
  session.act('a', { type: 'stand' });
  assert.ok(!a.desk);
  assert.deepEqual(a.body.pos, DESK.stand);
});

test('упавший не остаётся за столом', () => {
  const session = createSession();
  session.clear();
  session.addPlayer('a', 0);
  const a = seatPlayer(session, 'a');
  a.vitals.state = 'downed';
  a.vitals.downLeft = 60;
  session.step(1 / 60, {});
  assert.ok(!a.desk);
});
