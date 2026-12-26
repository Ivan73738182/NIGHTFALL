// Поведение: idle → wander → chase → attack, потеряв цель — search.
import { createRandom } from '../world/plan/random.js';
import { HALF_SIZE } from '../world/plan/terrain.js';
import { MONSTER } from './config.js';
import { createNav, inSafeZone } from './nav.js';
import { lineOfSight, sense } from './senses.js';

export const MONSTER_SPAWN = { x: 22, z: -24 };

export function createMonster(world, seed = 5) {
  const nav = createNav(world.boxes, world.groundAt);
  const rnd = createRandom(seed);
  const m = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, state: 'idle', time: 0 };
  const wards = () => world.wards?.() ?? [];
  const warded = (x, z) => wards().some((w) => Math.hypot(x - w.x, z - w.z) < w.radius);
  /** Шаг запрещён, только если ведёт вглубь зоны: выйти из неё всегда можно. */
  const intoWard = (x, z) => wards().some((w) => {
    const next = Math.hypot(x - w.x, z - w.z);
    return next < w.radius && next <= Math.hypot(m.pos.x - w.x, m.pos.z - w.z);
  });

  /** Огонь разгорелся, когда монстр был рядом: пятится наружу. */
  function retreat(dt) {
    const ward = wards().find((w) => Math.hypot(m.pos.x - w.x, m.pos.z - w.z) < w.radius);
    if (!ward) return false;
    const away = Math.atan2(m.pos.x - ward.x, m.pos.z - ward.z);
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
      const x = m.pos.x + Math.sin(away + turn) * MONSTER.searchSpeed * dt;
      const z = m.pos.z + Math.cos(away + turn) * MONSTER.searchSpeed * dt;
      if (!nav.isFreeAt(x, z) || intoWard(x, z)) continue;
      m.pos.x = x;
      m.pos.z = z;
      m.pos.y = world.groundAt(x, z);
      m.speed = MONSTER.searchSpeed;
      break;
    }
    turnTo(ward.x, ward.z, dt);
    path = [];
    return true;
  }
  let recover = 0;
  let landed = false;
  let path, repath, notice, unseen, grace, lastKnown, searchLeft, struck;

  function setState(state) {
    m.state = state;
    m.time = 0;
    path = [];
    repath = 0;
  }

  m.reset = () => {
    const spot = nav.nearestFree(MONSTER_SPAWN.x, MONSTER_SPAWN.z);
    Object.assign(m.pos, { x: spot.x, z: spot.z, y: world.groundAt(spot.x, spot.z) });
    m.yaw = 0;
    m.speed = 0;
    notice = 0;
    unseen = 0;
    grace = MONSTER.spawnGrace;
    lastKnown = null;
    struck = false;
    recover = 0;
    landed = false;
    setState('idle');
  };

  function randomPoint(cx, cz, radius) {
    for (let i = 0; i < 40; i++) {
      const x = cx + rnd(-radius, radius);
      const z = cz + rnd(-radius, radius);
      if (nav.isFreeAt(x, z)) return { x, z };
    }
    return nav.nearestFree(cx, cz);
  }

  function turnTo(x, z, dt) {
    let d = Math.atan2(x - m.pos.x, z - m.pos.z) - m.yaw;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    m.yaw += Math.max(-MONSTER.turnRate * dt, Math.min(MONSTER.turnRate * dt, d));
  }

  /** Идёт по пути; true — пришли. Шаг только по свободным клеткам. */
  function follow(speed, dt) {
    let left = speed * dt;
    let moved = 0;
    while (left > 1e-6 && path.length) {
      const next = path[0];
      const dx = next.x - m.pos.x;
      const dz = next.z - m.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) {
        path.shift();
        continue;
      }
      const step = Math.min(d, left);
      const x = m.pos.x + (dx / d) * step;
      const z = m.pos.z + (dz / d) * step;
      if (!nav.isFreeAt(x, z) || intoWard(x, z)) {
        path = [];
        break;
      }
      turnTo(next.x, next.z, dt);
      m.pos.x = x;
      m.pos.z = z;
      moved += step;
      left -= step;
    }
    m.pos.y = world.groundAt(m.pos.x, m.pos.z);
    m.speed = moved / dt;
    return path.length === 0;
  }

  const goTo = (point) => { path = nav.findPath(m.pos, point); };

  function canReach(target, range) {
    if (inSafeZone(target.pos.x, target.pos.z) || warded(target.pos.x, target.pos.z)) return false;
    if (Math.hypot(target.pos.x - m.pos.x, target.pos.z - m.pos.z) > range) return false;
    if (Math.abs(target.pos.y - m.pos.y) > 1.6) return false;
    const at = (p, h) => ({ x: p.x, y: p.y + h, z: p.z });
    return lineOfSight(at(m.pos, 1.2), at(target.pos, 0.8), world.boxes);
  }

  /** Один тик. target: { pos, vel, crouching }. Возвращает 'alert' | 'hit' | null. */
  m.update = (target, dt) => {
    let event = null;
    m.time += dt;
    grace = Math.max(0, grace - dt);
    const s = grace > 0 ? { seen: false, heard: false, distance: Infinity } : sense(m, target, world.boxes);
    m.speed = 0;

    // Упавшего не преследует — уходит, и его можно будет поднять.
    if (target.downed) {
      notice = 0;
      if (m.state === 'chase') setState('idle');
    }

    if (retreat(dt)) return event;

    // После удачного удара замирает: у игрока есть шанс убежать.
    if (recover > 0 && m.state !== 'attack') {
      recover -= dt;
      turnTo(target.pos.x, target.pos.z, dt);
      return event;
    }

    if (m.state === 'attack') {
      turnTo(target.pos.x, target.pos.z, dt);
      if (!struck && m.time >= MONSTER.attackHitAt) {
        struck = true;
        if (!target.downed && canReach(target, MONSTER.attackHitRange)) {
          event = 'hit';
          landed = true;
        }
      }
      if (m.time >= MONSTER.attackTime) {
        setState('chase');
        if (landed) recover = MONSTER.recoverTime;
        landed = false;
      }
      return event;
    }

    if (s.seen) notice += dt * Math.max(1, 8 / Math.max(s.distance, 1));
    else notice = Math.max(0, notice - dt);

    if (m.state !== 'chase' && notice >= MONSTER.noticeTime) {
      setState('chase');
      unseen = 0;
      lastKnown = { x: target.pos.x, z: target.pos.z };
      event = 'alert';
    } else if (m.state !== 'chase' && s.heard) {
      // Услышал — идёт проверить, откуда звук.
      lastKnown = { x: target.pos.x, z: target.pos.z };
      if (m.state !== 'search') setState('search');
      else repath = Math.min(repath, 0.3);
      searchLeft = MONSTER.searchTime;
    }

    if (m.state === 'chase') {
      const hidden = inSafeZone(target.pos.x, target.pos.z);
      unseen = s.seen ? 0 : unseen + dt;
      if (!hidden && unseen < MONSTER.loseTime) lastKnown = { x: target.pos.x, z: target.pos.z };
      if (canReach(target, MONSTER.attackRange)) {
        setState('attack');
        struck = false;
      } else if (hidden || unseen >= MONSTER.loseTime) {
        setState('search');
        notice = 0;
        searchLeft = MONSTER.searchTime;
      } else {
        if ((repath -= dt) <= 0) {
          goTo(lastKnown);
          repath = 0.35;
        }
        follow(MONSTER.chaseSpeed, dt);
        if (!path.length) turnTo(target.pos.x, target.pos.z, dt);
      }
    } else if (m.state === 'search') {
      searchLeft -= dt;
      repath -= dt;
      if (searchLeft <= 0) {
        setState('idle');
      } else if (!path.length && repath <= 0) {
        // Сначала точка, где видел в последний раз, потом круги вокруг неё.
        goTo(lastKnown);
        if (Math.hypot(path.at(-1).x - m.pos.x, path.at(-1).z - m.pos.z) < 1) {
          goTo(randomPoint(lastKnown.x, lastKnown.z, 6));
        }
        repath = 1.2;
      } else if (follow(MONSTER.searchSpeed, dt)) {
        m.yaw += Math.sin(m.time * 2.3) * 1.8 * dt; // оглядывается
      }
    } else if (m.state === 'wander') {
      if (follow(MONSTER.patrolSpeed, dt)) setState('idle');
    } else if (m.time > 3) {
      setState('wander');
      goTo(randomPoint(0, 0, HALF_SIZE - 3));
    }
    return event;
  };

  m.reset();
  return m;
}
