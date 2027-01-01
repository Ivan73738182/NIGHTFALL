import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSession } from '../src/game/session.js';
import { BODY, separate } from '../src/player/bodies.js';
import { cellPlants, cellRocks, cellSolids, trunksIn } from '../src/world/flora/plan.js';

const DT = 1 / 60;
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const walk = { moveX: 0, moveY: 1, yaw: 0, run: true, crouch: false, jump: false };

function pair() {
  const session = createSession();
  session.clear();
  const a = session.addPlayer('a', 0);
  const b = session.addPlayer('b', 1);
  session.monster.update = () => null;
  session.ram.update = () => null;
  session.monster.state = session.ram.state = 'away';
  for (const [p, z] of [[a, 6], [b, 4]]) Object.assign(p.body.pos, { x: 0, y: session.world.groundAt(0, z), z });
  return { session, a, b };
}

test('сквозь друга и зверей не пройти', () => {
  const { session, a, b } = pair();
  for (let i = 0; i < 90; i++) {
    session.stepLocal('a', walk, DT);
    assert.ok(gap(a.body.pos, b.body.pos) >= BODY.player - 0.02, `вошёл в друга: ${gap(a.body.pos, b.body.pos)}`);
  }
  b.desk = true;
  session.monster.state = 'patrol';
  Object.assign(session.monster.pos, { x: a.body.pos.x, y: a.body.pos.y, z: a.body.pos.z - 2 });
  for (let i = 0; i < 90; i++) {
    session.stepLocal('a', walk, DT);
    assert.ok(gap(a.body.pos, session.monster.pos) >= BODY.monster - 0.02);
  }
});

test('лежачего обойти не мешает: его можно поднять', () => {
  const { session, a, b } = pair();
  b.vitals.state = 'downed';
  const z = b.body.pos.z;
  for (let i = 0; i < 90; i++) session.stepLocal('a', walk, DT);
  assert.ok(a.body.pos.z < z);
});

test('отталкивание не вдавливает в стену', () => {
  const wall = { min: { x: 0.35, y: 0, z: -5 }, max: { x: 1, y: 3, z: 5 } };
  const pos = { x: 0, y: 0, z: 0 };
  separate(pos, [{ x: -0.1, y: 0, z: 0, min: 0.62 }], 0.3, 1.7, [wall]);
  assert.ok(pos.x <= 0.35 - 0.3 + 1e-9, `${pos.x}`);
});

test('камни в большом мире твёрдые, у валуна и боковые', () => {
  let rocks = 0;
  let boulders = 0;
  for (let i = -8; i <= 8; i++) {
    for (let j = -8; j <= 8; j++) {
      for (const b of cellRocks(i, j)) {
        const found = trunksIn(b.min.x, b.min.z, b.max.x, b.max.z);
        assert.ok(found.includes(b));
        rocks += 1;
      }
      for (const o of cellSolids(i, j)) {
        if (o.kind !== 'boulder') continue;
        assert.equal(o.more.length, 2);
        assert.ok(trunksIn(o.x - 3, o.z - 3, o.x + 3, o.z + 3).includes(o.more[0]));
        boulders += 1;
      }
    }
  }
  assert.ok(rocks > 10 && boulders > 0, `${rocks} ${boulders}`);
});
