import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStream } from '../src/net/interp.js';
import { bendWeight, createBender } from '../src/player/bend.js';
import { LEG, poseFor, THIGH } from '../src/player/pose.js';

const joints = [{ x: 0, y: -0.43, band: 0.018 }, { x: 0, y: -0.27, band: 0.04 }];
const source = () => ({ positions: new Float32Array([0, -0.1, 0, 0, -0.35, 0, 0, -0.5, 0]) });

test('колено: бедро на месте, голень уходит назад, длина голени та же', () => {
  const bend = createBender(source(), joints);
  const out = { positions: new Float32Array(9) };
  assert.ok(bend([0, -1.5], out));
  const [, thigh, , sx, sy, , fx, fy] = out.positions;
  assert.ok(Math.abs(thigh + 0.1) < 1e-6, 'выше колена не двигается');
  assert.ok(sx < -0.05 && fx < sx && sy > -0.35, 'голень назад и вверх');
  assert.ok(Math.abs(Math.hypot(sx, sy + 0.27) - 0.08) < 1e-6);
  assert.ok(Math.abs(Math.hypot(fx, fy + 0.27) - 0.23) < 1e-6);
  assert.equal(bend([0, -1.5], out), false, 'те же углы — вершины не переписываем');
});

test('переход у колена плавный', () => {
  let last = 1;
  for (let y = -0.32; y <= -0.22; y += 0.005) {
    const w = bendWeight(y, -0.27, 0.04);
    assert.ok(w <= last && last - w < 0.2);
    last = w;
  }
});

test('присед согнутыми коленями: таз ниже, ступни под корпусом', () => {
  const p = poseFor({ crouching: true });
  for (const [hip, knee] of [[p.legL, p.kneeL], [p.legR, p.kneeR]]) {
    assert.ok(hip > 0.8 && knee > 1.6);
    const foot = THIGH * Math.sin(hip) + (LEG - THIGH) * Math.sin(hip - knee);
    assert.ok(Math.abs(foot) < 0.12, `ступня не уезжает: ${foot}`);
  }
  assert.ok(p.drop > 0.15 && p.drop < 0.3);
});

test('шаг и бег: колени гнутся по очереди, на бегу сильнее, без рывков', () => {
  const max = (speed) => Math.max(...Array.from({ length: 100 }, (_, i) => poseFor({ speed }, i / 10).kneeL));
  assert.ok(max(3) > 0.8 && max(5.4) > max(3) + 0.6);
  let last = poseFor({ speed: 5.4 }, 0);
  for (let phase = 0.05; phase < 13; phase += 0.05) {
    const next = poseFor({ speed: 5.4 }, phase);
    for (const key of Object.keys(next)) assert.ok(Math.abs(next[key] - last[key]) < 0.15, key);
    last = next;
  }
});

test('по сети движение ровное, даже если пакеты приходят неравномерно', () => {
  const stream = createStream(1 / 20);
  const late = [0.02, 0.07, 0.03, 0.02, 0.09, 0.02, 0.04];
  const queue = Array.from({ length: 120 }, (_, i) => ({ at: i / 20 + late[i % late.length], ts: i / 20 }));
  let last = null;
  const steps = [];
  for (let now = 0; now < 5.5; now += 1 / 60) {
    while (queue.length && queue[0].at <= now) {
      const { ts } = queue.shift();
      stream.push(ts, now, { x: ts * 3, z: 0 });
    }
    const x = stream.read(now)?.x;
    if (now > 1 && last !== null) steps.push(x - last);
    last = x ?? null;
  }
  // 3 м/с при 60 кадрах — это 5 см за кадр.
  assert.ok(Math.min(...steps) >= 0, 'назад не дёргается');
  assert.ok(Math.max(...steps) < 0.075, `самый большой шаг ${Math.max(...steps)}`);
});
