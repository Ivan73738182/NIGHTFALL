import test from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/game/session.js';
import { createPlayer, stepPlayer } from '../src/player/physics.js';
import { createWorld } from '../src/world/collision.js';
import { cellPlants, cellSolids, CELL } from '../src/world/flora/plan.js';
import { puddleSpots, roadAt, ROAD_PATHS } from '../src/world/plan/roads.js';
import { BRIDGES, deckAt, surfaceHeight, waterDepth } from '../src/world/plan/terrain.js';
import { bridgeParts, puddleShape, roadStrips } from '../src/world/plan/roadshape.js';

/** Точки по осевой линии дороги через полметра. */
function* along(road) {
  for (let i = 1; i < road.samples.length; i++) {
    const a = road.samples[i - 1];
    const b = road.samples[i];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) * 2);
    for (let k = 0; k < n; k++) yield { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
  }
}

test('все дороги проходимы: нет ступенек и глубокой воды', () => {
  for (const road of ROAD_PATHS) {
    let previous = null;
    for (const p of along(road)) {
      const h = surfaceHeight(p.x, p.z);
      assert.ok(waterDepth(p.x, p.z) < 0.34, `${road.id}: вода ${p.x | 0} ${p.z | 0}`);
      if (previous !== null) {
        assert.ok(Math.abs(h - previous) < (road.graded ? 0.16 : 0.3), `${road.id}: ступенька ${p.x | 0} ${p.z | 0}`);
      }
      previous = h;
    }
  }
});

test('мосты стоят над реками, настил над водой', () => {
  assert.ok(BRIDGES.length >= 5, `${BRIDGES.length}`);
  for (const { samples } of BRIDGES) {
    const middle = samples[Math.floor(samples.length / 2)];
    assert.ok(deckAt(middle.x, middle.z) > -0.6);
    assert.equal(waterDepth(middle.x, middle.z), 0);
  }
});

test('машина проезжает по каждой дороге, не застревая', () => {
  const session = createSession();
  const { car, world } = session;
  car.enter(0, 'me');
  for (const road of ROAD_PATHS.filter((r) => r.graded)) {
    const path = [...along(road)].filter((p) => Math.max(Math.abs(p.x), Math.abs(p.z)) > 38 && Math.abs(p.x) < 232);
    const [first, next] = [path[0], path[8]];
    Object.assign(car.state, {
      x: first.x, z: first.z, y: world.groundAt(first.x, first.z),
      yaw: Math.atan2(first.x - next.x, first.z - next.z), speed: 0, steer: 0, fuel: 100,
    });
    let at = 0;
    for (let frame = 0; frame < 60 * 240 && at < path.length - 12; frame++) {
      // Простой автопилот: рулим на точку впереди по дороге.
      while (at < path.length - 1 && Math.hypot(path[at].x - car.state.x, path[at].z - car.state.z) < 6) at++;
      const to = path[at];
      let turn = Math.atan2(car.state.x - to.x, car.state.z - to.z) - car.state.yaw;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      car.update(1 / 60, { throttle: car.state.speed < 6 ? 0.7 : 0, steer: Math.max(-1, Math.min(1, -turn * 2.5)) });
      car.state.fuel = 100;
    }
    assert.ok(at >= path.length - 12, `${road.id}: застряла у ${car.state.x | 0} ${car.state.z | 0} (${at}/${path.length})`);
  }
});

test('по мосту можно пройти, а из реки под настил не зайти', () => {
  const world = createWorld();
  for (const { samples, road } of BRIDGES) {
    const a = samples[0];
    const b = samples[samples.length - 1];
    const p = createPlayer({ x: a.x, y: world.groundAt(a.x, a.z) + 0.02, z: a.z });
    const yaw = Math.atan2(a.x - b.x, a.z - b.z);
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    for (let i = 0; i < 1200 && Math.hypot(p.pos.x - a.x, p.pos.z - a.z) < length - 1; i++) {
      stepPlayer(p, { moveX: 0, moveY: 1, yaw, run: false }, 1 / 60, world.around(p.pos), world.groundAt);
      assert.ok(p.pos.y > -0.7, `${road.id}: провалился`);
    }
    assert.ok(Math.hypot(p.pos.x - a.x, p.pos.z - a.z) >= length - 1.5, `${road.id}: не прошёл мост`);
    // Из воды сбоку прямо под настил.
    const m = samples[Math.floor(samples.length / 2)];
    const nx = -(b.z - a.z) / length;
    const nz = (b.x - a.x) / length;
    const from = { x: m.x + nx * (road.half + 2), z: m.z + nz * (road.half + 2) };
    const swimmer = createPlayer({ x: from.x, y: world.groundAt(from.x, from.z) + 0.02, z: from.z });
    for (let i = 0; i < 300; i++) {
      stepPlayer(swimmer, { moveX: 0, moveY: 1, yaw: Math.atan2(nx, nz), run: false }, 1 / 60, world.around(swimmer.pos), world.groundAt);
    }
    assert.equal(deckAt(swimmer.pos.x, swimmer.pos.z), null, `${road.id}: выскочил на настил`);
  }
});

test('лес расступается перед дорогами', () => {
  for (let i = -15; i < 15; i++) {
    for (let j = -15; j < 15; j++) {
      for (const o of cellSolids(i, j)) {
        if (Math.max(Math.abs(o.x), Math.abs(o.z)) >= 37) assert.ok(roadAt(o.x, o.z).edge >= 1.5, `${o.kind} на дороге ${o.x | 0} ${o.z | 0}`);
      }
    }
  }
  for (const p of along(ROAD_PATHS[0])) {
    for (const o of cellPlants(Math.floor(p.x / CELL), Math.floor(p.z / CELL))) {
      if (Math.max(Math.abs(o.x), Math.abs(o.z)) >= 37) assert.ok(roadAt(o.x, o.z).edge >= 0.25);
    }
  }
  assert.ok(puddleSpots().length > 30);
});

test('полотно, мосты и лужи построены без дыр в числах, лужи смотрят вверх', () => {
  const strips = roadStrips();
  assert.ok(strips.length > 60);
  for (const s of strips) {
    assert.ok(s.position.every(Number.isFinite));
    assert.equal(s.position.length / 3, s.uv.length / 2);
    assert.ok(s.index.every((i) => i < s.position.length / 3));
  }
  const { wood, stone } = bridgeParts();
  for (const p of [...wood, ...stone]) assert.ok(Object.values(p).every(Number.isFinite));
  const up = ({ position: v, index }) => {
    const [a, b, c] = index.slice(0, 3).map((i) => [v[i * 3], v[i * 3 + 2]]);
    return (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
  };
  assert.ok(up(puddleShape()));
  assert.ok(up(strips[0]), 'лента смотрит вверх');
});
