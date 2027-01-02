import test from 'node:test';
import assert from 'node:assert/strict';
import { inflateSync } from 'node:zlib';
import { createSession } from '../src/game/session.js';
import { CONTAINERS, restockLoot, scatterLoot } from '../src/items/loot.js';
import { createItemWorld } from '../src/items/world.js';
import { fallYaw } from '../src/player/fall.js';
import { ITEMS } from '../src/items/inventory.js';
import { ICON_SIZE, iconPixels, iconPng } from '../src/items/icons.js';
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

test('у каждого предмета своя лёгкая модель, значок из неё же', () => {
  for (const kind of Object.keys(ITEMS)) {
    const { positions, colors } = toolMesh(kind);
    assert.equal(positions.length, colors.length);
    assert.ok(positions.length / 9 > 100 && positions.length / 9 < 1900, `${kind}: ${positions.length / 9}`);
    assert.ok(positions.every(Number.isFinite), kind);
    // Не проваливается в пол (пистолет держат за рукоять, у него ноль в середине).
    const low = Math.min(...positions.filter((_, i) => i % 3 === 1));
    if (kind !== 'pistol') assert.ok(low > -0.035, `${kind}: ${low}`);
    const pixels = iconPixels(kind);
    const filled = pixels.filter((v, i) => i % 4 === 3 && v > 200).length;
    assert.ok(filled > ICON_SIZE * ICON_SIZE * 0.08, `${kind}: значок почти пустой`);
    // Настоящий PNG: распаковывается в те же пиксели.
    const png = Buffer.from(iconPng(kind));
    const data = inflateSync(png.subarray(png.indexOf('IDAT') + 4, png.indexOf('IEND') - 8));
    assert.deepEqual([...data.subarray(1, ICON_SIZE * 4 + 1)], [...pixels.subarray(0, ICON_SIZE * 4)]);
  }
});
