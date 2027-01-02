import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { CONTAINERS, restockLoot, scatterLoot } from '../src/items/loot.js';
import { createItemWorld } from '../src/items/world.js';
import { fallYaw } from '../src/player/fall.js';
import { iconSvg } from '../src/items/icons.js';
import { toolMesh } from '../src/items/toolshapes.js';

const pos = { x: 0, y: 0, z: 0 };

test('на открытом месте ложится как стоял', () => {
  assert.equal(fallYaw(pos, 0.7, () => []), 0.7);
});

test('за спиной стена — ложится в другую сторону, не в неё', () => {
  const wall = { min: { x: -4, y: 0, z: 0.4 }, max: { x: 4, y: 3, z: 0.6 } };
  const yaw = fallYaw(pos, 0, () => [wall]);
  assert.ok(Math.cos(yaw) * 1.8 < 0.4, 'голова не дальше стены');
});

test('прожитая ночь: обысканные шкафы наполняются, нетронутое и пистолет остаются', () => {
  const items = createItemWorld();
  scatterLoot(items, 5);
  const gun = Object.keys(items.state.stash).find((id) => items.state.stash[id].includes('pistol'));
  for (const c of CONTAINERS) {
    if (c.id === gun) continue;
    delete items.state.stash[c.id];
    items.state.searched[c.id] = 1;
  }
  restockLoot(items, 9);
  assert.ok(Object.keys(items.state.stash).length > CONTAINERS.length * 0.4);
  assert.ok(items.state.stash[gun].includes('pistol'));
  const all = Object.values(items.state.stash).flat();
  assert.equal(all.filter((k) => k === 'pistol').length, 1);
});

test('сессия: утром припасы появляются снова', () => {
  const s = createSession();
  s.addPlayer('me', 0);
  s.restart(3);
  s.items.state.stash = {};
  for (let i = 0; i < 40000 && !Object.keys(s.items.state.stash).length; i++) s.step(0.1);
  assert.ok(Object.keys(s.items.state.stash).length > 10);
  assert.equal(s.home.data.night, 2);
});

test('модели фонарика и оружия: лёгкие, без мусора, значок из той же модели', () => {
  for (const kind of ['torch', 'club', 'pipe', 'axe']) {
    const { positions, colors } = toolMesh(kind);
    assert.equal(positions.length, colors.length);
    assert.ok(positions.length / 9 < 1600, kind);
    assert.ok(positions.every(Number.isFinite));
    assert.ok(iconSvg(kind).includes('<path'));
  }
});
