import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAutoScale, nearestLamps, needsRestart, QUALITY, recommended } from '../src/quality.js';
import { loadSettings, normalize, saveSettings } from '../src/settings.js';

const memory = () => {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
};

test('каждый уровень дешевле следующего', () => {
  const { low, medium, high } = QUALITY;
  for (const key of ['pixelRatio', 'shadows', 'grass', 'lamps', 'friendLights', 'far', 'mist', 'clouds', 'rain', 'treeDetail', 'plantRange']) {
    assert.ok(low[key] < medium[key] && medium[key] < high[key], key);
  }
  assert.ok(!low.antialias && low.liteModels);
});

test('при первом запуске качество по памяти, дальше — выбор игрока', () => {
  assert.deepEqual([1, 2, 3, 4, 6, 8, null].map(recommended), ['low', 'low', 'medium', 'medium', 'high', 'high', 'medium']);
  const store = memory();
  assert.equal(loadSettings(store, 2).quality, 'low');
  saveSettings(store, normalize({ quality: 'high' }));
  assert.equal(loadSettings(store, 2).quality, 'high');
});

test('перезапуск нужен только когда меняются сглаживание или модели', () => {
  assert.equal(needsRestart('high', 'medium'), false);
  assert.equal(needsRestart('high', 'low'), true);
  assert.equal(needsRestart('low', 'low'), false);
});

test('автоподстройка снижает чёткость только при долгих просадках и не ниже предела', () => {
  const auto = createAutoScale();
  for (const fps of [20, 20, 20, 60, 20, 20]) assert.equal(auto.sample(fps, 60), 1);
  auto.sample(20, 60);
  assert.equal(auto.sample(20, 60), 0.9);
  let scale = 1;
  for (let i = 0; i < 100; i++) scale = auto.sample(10, 60);
  assert.equal(scale, 0.6);
  for (let i = 0; i < 30; i++) scale = auto.sample(60, 60);
  assert.equal(scale, 0.7, 'ровно 15 секунд — чёткость возвращается');
  assert.equal(auto.reset(), 1);
  for (let i = 0; i < 20; i++) assert.equal(auto.sample(30, 30), 1, '30 из 30 — это норма');
});

test('свет достаётся ближайшим лампам того же этажа', () => {
  const lamps = [{ id: 'near', x: 1, y: 2.7, z: 0 }, { id: 'upstairs', x: 0, y: 5.7, z: 0 }, { id: 'far', x: 5, y: 2.7, z: 0 }];
  assert.deepEqual(nearestLamps(lamps, { x: 0, y: 1.6, z: 0 }, 2).map((l) => l.id), ['near', 'far']);
  assert.equal(nearestLamps(lamps, { x: 0, y: 0, z: 0 }, 5).length, 3);
});
