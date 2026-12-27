import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { joinRoster, PLAYER_COLORS } from '../src/player/colors.js';
import { poseFor } from '../src/player/pose.js';
import { loadSettings, normalize, saveSettings } from '../src/settings.js';

test('четверо получают разные цвета, пятому места нет', () => {
  const roster = {};
  const colors = ['a', 'b', 'c', 'd'].map((id) => joinRoster(roster, id, 1));
  assert.deepEqual([...colors].sort(), [0, 1, 2, 3]);
  assert.equal(colors[0], 1);
  assert.equal(joinRoster(roster, 'e', 0), null);
});

test('после переподключения и загрузки цвет тот же', () => {
  const roster = {};
  joinRoster(roster, 'host', 3);
  joinRoster(roster, 'friend', 2);
  const saved = JSON.parse(JSON.stringify(roster));
  assert.equal(joinRoster(saved, 'friend', 0), 2);
  assert.equal(joinRoster(saved, 'host'), 3);
});

test('цвет запоминается в настройках, мусор отбрасывается', () => {
  const map = new Map();
  const storage = { getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  saveSettings(storage, normalize({ color: 3 }));
  assert.equal(loadSettings(storage).color, 3);
  assert.equal(normalize({ color: 9 }).color, 0);
  assert.equal(normalize({ color: '2' }).color, 0);
  assert.equal(PLAYER_COLORS.length, 4);
});

test('позы: шаг в противофазе, присед ниже, упавший лежит', () => {
  const walk = poseFor({ speed: 3 }, 1);
  assert.ok(walk.legL > 0.3 && walk.legR < -0.3);
  assert.ok(walk.armL < 0 && walk.armR > 0);
  assert.ok(poseFor({ crouching: true }).drop > 0.1);
  assert.equal(poseFor({}).drop, 0);
  assert.equal(poseFor({ downed: true, speed: 3 }).lie, 1);
  assert.ok(poseFor({ seated: true }).legL > 1.2);
});

test('player.glb: шесть частей, треугольники не потеряны, вершины общие', () => {
  const file = readFileSync(new URL('../public/models/player.glb', import.meta.url));
  const doc = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString());
  assert.deepEqual(doc.nodes.map((n) => n.name), ['Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR']);
  const primitives = doc.meshes.map((m) => m.primitives[0]);
  const triangles = primitives.reduce((n, p) => n + doc.accessors[p.indices].count / 3, 0);
  assert.equal(triangles, 9703);
  assert.equal(new Set(primitives.map((p) => p.attributes.POSITION)).size, 1);
});
