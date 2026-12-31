import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pistolMesh } from '../src/items/pistolshape.js';
import { createRam } from '../src/monster/ram.js';
import { RAM } from '../src/monster/ramconfig.js';
import { BUILDING, HOUSE } from '../src/world/plan/building.js';
import { DOORS } from '../src/world/plan/doors.js';
import { flamePixels, sparkAt, SPARKS } from '../src/world/plan/flames.js';
import { INTERIOR } from '../src/world/plan/interior.js';
import { FURNITURE } from '../src/world/plan/props.js';
import { underHouse } from '../src/world/plan/terrain.js';

test('ни в одном дверном проёме нет полок и мебели', () => {
  const things = [...INTERIOR, ...FURNITURE.flatMap((f) => f.parts)];
  for (const d of DOORS) {
    const along = d.axis === 'x' ? 'x' : 'z';
    const across = d.axis === 'x' ? 'z' : 'x';
    const blocking = things.filter((b) =>
      b.max[along] > d.at - d.w / 2 + 0.06 && b.min[along] < d.at + d.w / 2 - 0.06 &&
      b.max[across] > d.fixed - 0.3 && b.min[across] < d.fixed + 0.3 &&
      b.max.y > d.y + 0.15 && b.min.y < d.y + d.h - 0.05);
    assert.deepEqual(blocking.map((b) => b.material), [], d.id);
  }
});

test('юбка земли не строится внутри дома', () => {
  assert.ok(underHouse(0, -12), 'стык кусков проходит через подвал');
  assert.ok(underHouse(HOUSE.minX, HOUSE.minZ) && underHouse(HOUSE.maxX, HOUSE.maxZ));
  assert.ok(!underHouse(0, 0) && !underHouse(12, -12));
  assert.ok(BUILDING.length);
});

test('баран перезаряжается три секунды и нападает снова', () => {
  const world = { boxes: [], groundAt: () => 0, hour: () => 1 };
  const nav = { isFreeAt: () => true, findPath: (a, b) => [b] };
  const ram = createRam(world, nav);
  const prey = { id: 'a', pos: { x: 0, y: 0, z: 60 }, vel: { x: 0, y: 0, z: 0 }, noise: 10 };
  const hits = [];
  let time = 0;
  for (; time < 200 && hits.length < 3; time += 1 / 60) {
    // Жертва стоит; баран появляется сам, потом держим его рядом с ней в поле слуха.
    const event = ram.update([prey], 1 / 60);
    if (ram.state === 'roam' && !hits.length && Math.hypot(ram.pos.x - prey.pos.x, ram.pos.z - prey.pos.z) > 10) {
      Object.assign(ram.pos, { x: prey.pos.x + 8, z: prey.pos.z });
      ram.yaw = -Math.PI / 2;
    }
    if (event?.type === 'hit') hits.push(time);
  }
  assert.equal(hits.length, 3);
  assert.equal(RAM.cooldown, 3);
  for (let i = 1; i < 3; i++) {
    const gap = hits[i] - hits[i - 1];
    assert.ok(gap >= 3 && gap < 7, `между ударами ${gap.toFixed(1)} с`);
  }
});

test('пистолет: объёмный, по размеру как прежний и не тяжёлый', () => {
  const { positions, colors } = pistolMesh();
  assert.equal(positions.length, colors.length);
  assert.ok(positions.length / 9 < 1100, `треугольников ${positions.length / 9}`);
  const range = (axis) => {
    const v = positions.filter((_, i) => i % 3 === axis);
    return [Math.min(...v), Math.max(...v)];
  };
  assert.ok(range(0)[1] - range(0)[0] < 0.05);
  assert.ok(range(2)[0] > -0.16 && range(2)[1] < 0.085, 'дуло смотрит в −Z');
  assert.ok(colors.every((c) => c >= 0 && c <= 1));
});

test('пламя прозрачно по краям, искры не улетают', () => {
  const data = flamePixels(32);
  const alpha = (x, y) => data[(y * 32 + x) * 4 + 3];
  assert.equal(alpha(0, 16), 0);
  assert.equal(alpha(16, 31), 0);
  assert.ok(alpha(16, 10) > 200);
  for (let t = 0; t < 20; t += 0.37) {
    for (let i = 0; i < SPARKS; i++) {
      const [x, y, z] = sparkAt(i, t);
      assert.ok(Math.abs(x) < 0.25 && y > 0 && y < 1.4 && Math.abs(z) < 0.35);
    }
  }
});
