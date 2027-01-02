import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { eyeLayout, eyePosition, planePoint } from '../src/vr/stereo.js';
import { neighbour } from '../src/ui/focus.js';

test('каждый глаз в своей половине экрана, картинки зеркальны', () => {
  const [left, right] = eyeLayout(800, 360, { scale: 1, spread: 0.02 });
  assert.deepEqual([left.half.x, left.half.w, right.half.x], [0, 400, 400]);
  assert.equal(left.view.x, -16);
  assert.equal(right.view.x, 416);
});

test('масштаб не меняет пропорции', () => {
  const [a] = eyeLayout(800, 360, { scale: 1 });
  const [b] = eyeLayout(800, 360, { scale: 0.7 });
  assert.ok(Math.abs(a.view.w / a.view.h - b.view.w / b.view.h) < 0.01);
});

test('глаза разнесены на межзрачковое расстояние вдоль «вправо» головы', () => {
  const head = { x: 0, y: 1.6, z: 0 };
  const side = { x: 0, y: 0, z: 1 };
  const l = eyePosition(head, side, -1, 64);
  const r = eyePosition(head, side, 1, 64);
  assert.ok(Math.abs(r.z - l.z - 0.064) < 1e-9);
  assert.equal(l.x, r.x);
});

test('метка друга переносится на плоскость интерфейса и не уходит за край', () => {
  const size = { w: 1.7, h: 1.2 };
  assert.deepEqual(planePoint(0.5, 0.5, 84, 1.1, size, 1.4), { x: 0.5, y: 0.5 });
  assert.equal(planePoint(1, 0.5, 84, 1.1, size, 1.4).x, 0.95);
});

test('крестовина идёт к соседней кнопке', () => {
  const items = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 50 }];
  assert.equal(neighbour(items, 0, 'right'), 1);
  assert.equal(neighbour(items, 0, 'down'), 2);
  assert.equal(neighbour(items, 0, 'up'), 0);
});

test('гироскоп и датчики не используются нигде', () => {
  const files = (dir) => readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
  for (const file of [...files('src'), ...files('resources/android/java')]) {
    assert.doesNotMatch(readFileSync(file, 'utf8'), /deviceorientation|devicemotion|SensorManager|Gyroscope/i, file);
  }
});
