import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { createNav } from '../src/monster/nav.js';
import { isFree } from '../src/player/collision.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { createWorld } from '../src/world/collision.js';
import { BUILDINGS, FLOOR, OUTER_DOORS } from '../src/world/plan/buildings.js';
import { roadAt } from '../src/world/plan/roads.js';
import { roofShape } from '../src/world/plan/roofshape.js';
import { SITES, turn } from '../src/world/plan/sites.js';
import { groundHeight, waterDepth } from '../src/world/plan/terrain.js';

const openAll = (world) => {
  for (const d of world.doors.list) world.doors.set(d.def.id, true);
  world.doors.update(2);
  return world;
};
const STEP = 0.2;

/** Куда можно дойти пешком по этажу y, начав с улицы (с запасом в ширину игрока). */
function reach(world, b, y, start) {
  const boxes = world.around(b, 16);
  const site = SITES.find((s) => s.id === b.id);
  const free = (x, z) => isFree({ x, y: y + 0.36, z }, 0.3, 1.4, boxes);
  const seen = new Set();
  const key = (i, j) => `${i},${j}`;
  const queue = [[Math.round((start.x - b.x) / STEP), Math.round((start.z - b.z) / STEP)]];
  seen.add(key(...queue[0]));
  while (queue.length) {
    const [i, j] = queue.pop();
    for (const [a, c] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      const x = b.x + a * STEP;
      const z = b.z + c * STEP;
      if (Math.abs(x - b.x) > site.hw + 3 || Math.abs(z - b.z) > site.hd + 3 || seen.has(key(a, c)) || !free(x, z)) continue;
      seen.add(key(a, c));
      queue.push([a, c]);
    }
  }
  return { has: (x, z) => seen.has(key(Math.round((x - b.x) / STEP), Math.round((z - b.z) / STEP))), free, site };
}

/** Точки по обе стороны двери. */
const sides = (d, gap = 0.7) => [-1, 1].map((s) => (d.axis === 'x' ? { x: d.at, z: d.fixed + s * gap } : { x: d.fixed + s * gap, z: d.at }));

test('зданий четырнадцать видов, стоят на суше, не на дороге и не друг на друге', () => {
  assert.equal(new Set(BUILDINGS.map((b) => b.type)).size, 14);
  for (const s of SITES) {
    for (let x = s.x - s.hw - 1; x <= s.x + s.hw + 1; x += 1) {
      for (let z = s.z - s.hd - 1; z <= s.z + s.hd + 1; z += 1) {
        assert.ok(roadAt(x, z).edge > 0.5, `${s.id} на дороге`);
        assert.equal(waterDepth(x, z), 0, `${s.id} в воде`);
      }
    }
    for (const o of SITES) {
      if (o !== s) assert.ok(Math.abs(o.x - s.x) > o.hw + s.hw + 1 || Math.abs(o.z - s.z) > o.hd + s.hd + 1, `${s.id} × ${o.id}`);
    }
  }
});

test('земля под зданиями ровная, а подход к ним без обрывов', () => {
  for (const b of BUILDINGS) {
    const s = SITES.find((o) => o.id === b.id);
    for (let x = -s.hw - 1; x <= s.hw + 1; x += 1) {
      for (let z = -s.hd - 1; z <= s.hd + 1; z += 1) {
        assert.ok(Math.abs(groundHeight(s.x + x, s.z + z) - b.y) < 0.05, `${b.id}: пол висит`);
      }
    }
    for (let a = 0; a < Math.PI * 2; a += 0.4) {
      let before = null;
      for (let r = 0; r < 14; r += 0.5) {
        const h = groundHeight(b.x + Math.cos(a) * r, b.z + Math.sin(a) * r);
        if (before !== null) assert.ok(Math.abs(h - before) < 0.33, `${b.id}: ступенька ${Math.abs(h - before)}`);
        before = h;
      }
    }
  }
});

test('с открытыми дверями можно дойти с улицы до обеих сторон каждой двери первого этажа', () => {
  const world = openAll(createWorld());
  for (const b of BUILDINGS) {
    const [fx, fz] = turn(b.rot, 0, 1);
    const site = SITES.find((s) => s.id === b.id);
    const out = (b.rot % 2 ? site.hw : site.hd) + 2.2;
    const map = reach(world, b, b.y + FLOOR, { x: b.x + fx * out, z: b.z + fz * out });
    for (const d of b.doors.filter((o) => Math.abs(o.y - b.y) < 0.5)) {
      for (const p of sides(d)) {
        const near = [-0.4, 0, 0.4].some((u) => [-0.4, 0, 0.4].some((v) => map.has(p.x + u, p.z + v)));
        assert.ok(near, `${d.id}: не подойти (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
      }
    }
    // Нет отрезанных комнат: почти всё свободное место внутри достижимо.
    let free = 0;
    let got = 0;
    for (let x = b.x - site.hw + 0.5; x < b.x + site.hw - 0.4; x += STEP) {
      for (let z = b.z - site.hd + 0.5; z < b.z + site.hd - 0.4; z += STEP) {
        const gx = b.x + Math.round((x - b.x) / STEP) * STEP;
        const gz = b.z + Math.round((z - b.z) / STEP) * STEP;
        if (!map.free(gx, gz)) continue;
        free++;
        if (map.has(gx, gz)) got++;
      }
    }
    assert.ok(got / free > 0.93, `${b.id}: достижимо ${Math.round((got / free) * 100)}%`);
  }
});

test('в большом доме можно подняться на второй этаж и спуститься', () => {
  const world = openAll(createWorld());
  const b = BUILDINGS.find((o) => o.type === 'bigHouse');
  const at = (x, z) => {
    const [dx, dz] = turn(b.rot, x, z);
    return { x: b.x + dx, z: b.z + dz };
  };
  const p = createPlayer({ ...at(-6.15, 1.4), y: b.y + 0.07 });
  const walk = (to) => {
    for (let i = 0; i < 600 && Math.hypot(to.x - p.pos.x, to.z - p.pos.z) > 0.15; i++) {
      const yaw = Math.atan2(p.pos.x - to.x, p.pos.z - to.z);
      stepPlayer(p, { moveX: 0, moveY: 1, yaw }, 1 / 60, world.around(p.pos), world.groundAt);
    }
    assert.ok(Math.hypot(to.x - p.pos.x, to.z - p.pos.z) <= 0.4, `не дошёл: ${JSON.stringify(p.pos)}`);
  };
  walk(at(-6.15, -4.3));
  assert.ok(p.pos.y > b.y + 2.9, `наверху ${p.pos.y - b.y}`);
  walk(at(-3.4, -4));
  assert.ok(p.pos.y > b.y + 2.9, 'пол второго этажа держит');
  walk(at(-6.15, -4.3));
  walk(at(-6.15, 1.4));
  assert.ok(p.pos.y < b.y + 0.3, `внизу ${p.pos.y - b.y}`);
});


test('монстр проходит в двери и распахивает закрытые', () => {
  const session = createSession();
  const { world, monster } = session;
  const nav = createNav(world.boxes, world.groundAt, world.waterAt, world.trunks);
  let blocked = 0;
  for (const d of OUTER_DOORS.filter((o) => o.kind === 'swing')) {
    const b = BUILDINGS.find((o) => d.id.startsWith(`${o.id}:`));
    if (d.y > b.y + 0.5) continue;
    const spots = [-0.25, 0, 0.25].map((u) => (d.axis === 'x' ? { x: d.at + u, z: d.fixed } : { x: d.fixed, z: d.at + u }));
    if (!spots.some((p) => nav.isFreeAt(p.x, p.z))) blocked++;
  }
  assert.equal(blocked, 0);

  session.addPlayer('me', 0);
  const door = world.doors.list.find((d) => d.def.outer && !d.open && d.def.kind === 'swing');
  const d = door.def;
  const front = d.axis === 'x' ? { x: d.at, z: d.fixed + 1 } : { x: d.fixed + 1, z: d.at };
  Object.assign(monster, { state: 'patrol' });
  Object.assign(monster.pos, { ...front, y: d.y });
  session.step(1 / 60);
  assert.equal(door.open, true);
});

test('после перезапуска двери возвращаются в исходное положение', () => {
  const session = createSession();
  const before = session.world.doors.state();
  for (const id of Object.keys(before)) session.world.doors.set(id, !before[id]);
  session.restart();
  assert.deepEqual(session.world.doors.state(), before);
});

test('крыши построены из целых чисел и лежат над зданием', () => {
  for (const b of BUILDINGS) {
    for (const roof of b.roofs) {
      const shape = roofShape(b, roof);
      assert.ok(shape.position.every(Number.isFinite));
      assert.equal(shape.position.length / 3, shape.uv.length / 2);
      assert.ok(shape.position.filter((_, i) => i % 3 === 1).every((y) => y > b.y + 1.9));
    }
  }
});

test('у зданий нет совпадающих видимых поверхностей (Z-fighting)', () => {
  for (const b of BUILDINGS) {
    const parts = [...b.parts, ...b.furniture.flatMap((f) => f.parts)];
    const clashes = [];
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        const p = parts[i];
        const q = parts[j];
        for (const axis of ['x', 'y', 'z']) {
          for (const side of ['min', 'max']) {
            if (axis === 'y' && side === 'min') continue;
            if (Math.abs(p[side][axis] - q[side][axis]) > 0.002) continue;
            if (['x', 'y', 'z'].filter((k) => k !== axis).every((k) => Math.min(p.max[k], q.max[k]) - Math.max(p.min[k], q.min[k]) > 0.005)) {
              clashes.push(`${p.material}/${q.material} ${axis}=${p[side][axis].toFixed(2)}`);
            }
          }
        }
      }
    }
    assert.deepEqual(clashes.slice(0, 5), [], `${b.id}: ${clashes.length}`);
  }
});
