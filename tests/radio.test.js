import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lookPoint, MARK_RANGE, onScreen, RADIO_PAUSE } from '../src/game/radio.js';
import { createSession } from '../src/game/session.js';

const eye = { x: 0, y: 1.6, z: 0 };
const view = { ...eye, yaw: 0, pitch: 0, fov: 70, aspect: 2 };

test('метка ставится на первую преграду, на землю или на предел', () => {
  const wall = { min: { x: -2, y: 0, z: -11 }, max: { x: 2, y: 3, z: -10 } };
  assert.ok(Math.abs(lookPoint(eye, 0, 0, () => [wall], () => 0).z + 10) < 1e-9);
  const down = lookPoint(eye, 0, -0.4, () => [], () => 0);
  assert.ok(Math.abs(down.y) < 0.25 && down.z < -3 && down.z > -5);
  assert.ok(Math.abs(lookPoint(eye, 0, 0, () => [], () => 0).z + MARK_RANGE) < 1e-9);
});

test('метка на экране: впереди в центре, сбоку и сзади — у края', () => {
  const front = onScreen({ x: 0, y: 1.6, z: -10 }, view);
  assert.ok(Math.abs(front.x - 0.5) < 1e-9 && Math.abs(front.y - 0.5) < 1e-9 && !front.off);
  assert.ok(onScreen({ x: 3, y: 1.6, z: -10 }, view).x > 0.5);
  assert.ok(onScreen({ x: 0, y: 4, z: -10 }, view).y < 0.5);
  for (const [point, right] of [[{ x: 5, y: 1.6, z: 8 }, true], [{ x: -5, y: 1.6, z: 8 }, false]]) {
    const back = onScreen(point, view);
    assert.ok(back.off && (right ? back.x > 0.75 : back.x < 0.25));
  }
  // Повернулись к метке — она снова в центре.
  const turned = onScreen({ x: -10, y: 1.6, z: 0 }, { ...view, yaw: Math.PI / 2 });
  assert.ok(Math.abs(turned.x - 0.5) < 1e-9 && !turned.off);
});

test('сигнал виден всем, не чаще раза в паузу; лежачий может позвать, мёртвый нет', () => {
  const session = createSession();
  session.clear();
  const p = session.addPlayer('a', 2);
  session.drain();
  const sent = (msg) => {
    session.act('a', { type: 'radio', msg });
    return session.drain().filter((e) => e.type === 'radio');
  };
  const [first] = sent('help');
  assert.equal(first.color, 2);
  assert.equal(first.to, undefined);
  assert.equal(first.point.x, p.body.pos.x);
  assert.equal(sent('here').length, 0, 'слишком часто');
  for (let t = 0; t < RADIO_PAUSE + 0.1; t += 0.05) session.step(0.05, {});
  session.drain();
  p.vitals.state = 'downed';
  p.vitals.downLeft = 60;
  assert.equal(sent('help').length, 1);
  p.radioWait = 0;
  p.vitals.state = 'dead';
  assert.equal(sent('help').length, 0);
  p.vitals.state = 'alive';
  assert.equal(sent('чушь').length, 0);
  assert.equal(sent('toString').length, 0);
});
