// Мозг Барана. Без Three.js.
// away → roam → alert → charge → recover | stunned → flee → roam
import { createRandom } from '../world/plan/random.js';
import { MONSTER } from './config.js';
import { HOME_CENTRE, RAM } from './ramconfig.js';
import { sense } from './senses.js';

export const nearHome = (x, z) => Math.hypot(x - HOME_CENTRE.x, z - HOME_CENTRE.z) < RAM.homeRadius;

export function createRam(world, nav, seed = 11) {
  const rnd = createRandom(seed);
  const m = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, state: 'away', time: 0, stagger: 0 };
  let path = [];
  let repath = 0;
  let wait = RAM.appearAfter;
  let cooldown = 0;
  let braced = 0;
  let prey = null;     // id того, на кого нацелился
  let mark = null;     // где видел его в последний раз
  let run = null;      // рывок: { x, z, left }

  const inWay = (a, b) => world.between?.(a, b) ?? world.boxes;
  const isNight = () => {
    const hour = world.hour?.();
    return hour === undefined || hour >= MONSTER.activeFrom || hour < MONSTER.activeTo;
  };
  const free = (x, z) => !nearHome(x, z) && nav.isFreeAt(x, z) &&
    !(world.carBody?.() ?? []).some(({ pos }) => Math.hypot(x - pos.x, z - pos.z) < 1.5);
  /** Кого вообще можно выбрать: стоит в лесу, а не у дома и не в машине на ходу. */
  const fair = (t) => !t.downed && !t.shielded && !nearHome(t.pos.x, t.pos.z);

  function setState(state) {
    m.state = state;
    m.time = 0;
    path = [];
    repath = 0;
  }

  /** Свободная точка кольцом вокруг центра. */
  function around(centre, from, to) {
    for (let i = 0; i < 24; i++) {
      const a = rnd(0, Math.PI * 2);
      const d = rnd(from, to);
      const x = centre.x + Math.sin(a) * d;
      const z = centre.z + Math.cos(a) * d;
      if (free(x, z)) return { x, z };
    }
    return null;
  }

  function put(point) {
    Object.assign(m.pos, { x: point.x, z: point.z, y: world.groundAt(point.x, point.z) });
  }

  function face(point, dt) {
    const want = Math.atan2(point.x - m.pos.x, point.z - m.pos.z);
    const turn = Math.atan2(Math.sin(want - m.yaw), Math.cos(want - m.yaw));
    m.yaw += Math.max(-RAM.turnRate * dt, Math.min(RAM.turnRate * dt, turn));
  }

  /** Шаг; false — дальше нельзя. */
  function advance(dx, dz) {
    const x = m.pos.x + dx;
    const z = m.pos.z + dz;
    if (!free(x, z)) return false;
    put({ x, z });
    return true;
  }

  function walk(goal, speed, dt) {
    if ((repath -= dt) <= 0 || !path.length) {
      path = nav.findPath(m.pos, goal);
      repath = 1.5;
    }
    while (path.length && Math.hypot(path[0].x - m.pos.x, path[0].z - m.pos.z) < 0.4) path.shift();
    const next = path[0];
    if (!next) return false;
    face(next, dt);
    const d = Math.hypot(next.x - m.pos.x, next.z - m.pos.z);
    const step = Math.min(d, speed * dt);
    if (!advance(((next.x - m.pos.x) / d) * step, ((next.z - m.pos.z) / d) * step)) {
      path = [];
      return false;
    }
    m.speed = speed;
    return true;
  }

  let goal = null;

  m.reset = () => {
    m.state = 'away';
    m.time = m.speed = m.stagger = cooldown = braced = 0;
    m.yaw = 0;
    wait = RAM.appearAfter;
    path = [];
    goal = prey = mark = run = null;
    Object.assign(m.pos, { x: 0, y: 0, z: 0 });
  };

  /** Удар или выстрел: вреда нет, только сбивает с шага (и не каждый раз). */
  m.strike = () => {
    if (m.state === 'away') return null;
    if (braced > 0) return 'shrug';
    braced = RAM.staggerPause;
    m.stagger = RAM.staggerTime;
    if (m.state === 'charge' || m.state === 'alert') {
      cooldown = RAM.cooldown;
      setState('recover');
    }
    return 'stagger';
  };

  function notice(targets) {
    let best = null;
    for (const t of targets) {
      if (!fair(t)) continue;
      const s = sense(m, t, inWay(m.pos, t.pos));
      if (!(s.seen || s.heard) || s.distance > RAM.noticeRange) continue;
      if (!best || s.distance < best.distance) best = { t, distance: s.distance };
    }
    return best?.t ?? null;
  }

  /** targets — как у главного монстра. Возвращает 'alert' | 'charge' | 'crash' | { type: 'hit', id } | null. */
  m.update = (targets, dt) => {
    m.speed = 0;
    if (!isNight() || world.quietNight?.()) {
      if (m.state !== 'away') setState('away');
      wait = RAM.appearAfter;
      return null;
    }
    braced = Math.max(0, braced - dt);
    cooldown = Math.max(0, cooldown - dt);
    const alive = targets.filter((t) => !t.downed);
    if (m.state === 'away') {
      wait -= dt;
      if (wait > 0 || !alive.length) return null;
      // Появляется в лесу поодаль, не на глазах.
      const spot = around(alive[0].pos, RAM.spawnFrom, RAM.spawnTo);
      if (!spot || alive.some((t) => Math.hypot(t.pos.x - spot.x, t.pos.z - spot.z) < RAM.spawnClear)) return null;
      put(spot);
      goal = null;
      setState('roam');
      return null;
    }
    m.time += dt;
    if (m.stagger > 0) {
      m.stagger = Math.max(0, m.stagger - dt);
      return null;
    }

    if (m.state === 'roam') {
      // Все далеко — перебирается поближе.
      if (alive.length && alive.every((t) => Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z) > 90)) {
        const spot = around(alive[0].pos, RAM.spawnFrom, RAM.spawnTo);
        if (spot) put(spot);
        goal = null;
      }
      // Перезарядился — снова идёт на ту же жертву, даже если она сзади.
      const again = targets.find((t) => t.id === prey && fair(t) &&
        Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z) < RAM.noticeRange);
      const seen = cooldown ? null : again ?? notice(targets);
      if (seen) {
        prey = seen.id;
        mark = { x: seen.pos.x, z: seen.pos.z };
        setState('alert');
        return 'alert';
      }
      if (!goal || Math.hypot(goal.x - m.pos.x, goal.z - m.pos.z) < 1.5 || m.time > 14) {
        const out = alive.filter((t) => !nearHome(t.pos.x, t.pos.z));
        const centre = out.length ? out[Math.floor(rnd(0, out.length))].pos : HOME_CENTRE;
        goal = around(centre, out.length ? 12 : RAM.homeRadius + 4, out.length ? 30 : RAM.homeRadius + 22);
        m.time = 0;
        path = [];
      }
      if (goal && !walk(goal, RAM.roamSpeed, dt)) goal = null;
      return null;
    }

    const target = targets.find((t) => t.id === prey);
    if (m.state === 'alert') {
      if (target && fair(target)) mark = { x: target.pos.x + target.vel.x * 0.25, z: target.pos.z + target.vel.z * 0.25 };
      face(mark, dt);
      if (m.time < RAM.telegraph) return null;
      const dx = mark.x - m.pos.x;
      const dz = mark.z - m.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      run = { x: dx / d, z: dz / d, left: d + RAM.overrun };
      m.yaw = Math.atan2(run.x, run.z);
      setState('charge');
      return 'charge';
    }

    if (m.state === 'charge') {
      // Мелкими шагами: иначе на рывке проскочит и ствол, и человека.
      let step = Math.min(RAM.chargeSpeed * dt, run.left);
      while (step > 1e-6) {
        const part = Math.min(step, 0.3);
        step -= part;
        run.left -= part;
        const hit = targets.find((t) => !t.downed && !t.shielded && Math.abs(t.pos.y - m.pos.y) < 1.6 &&
          Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z) < RAM.hitRadius);
        if (hit) {
          prey = hit.id;
          mark = { x: hit.pos.x, z: hit.pos.z };
          cooldown = RAM.cooldown;
          setState('flee');
          return { type: 'hit', id: hit.id };
        }
        if (!advance(run.x * part, run.z * part)) {
          cooldown = RAM.cooldown;
          setState('stunned');
          return 'crash';
        }
      }
      m.speed = RAM.chargeSpeed;
      if (run.left <= 1e-6 || m.time > RAM.chargeMax) {
        cooldown = RAM.cooldown;
        setState('recover');
      }
      return null;
    }

    if (m.state === 'flee') {
      const away = Math.atan2(m.pos.x - mark.x, m.pos.z - mark.z);
      // Упёрся — пробуем свернуть.
      for (const turn of [0, 0.8, -0.8, 1.6, -1.6, 2.6]) {
        const a = away + turn;
        if (advance(Math.sin(a) * RAM.fleeSpeed * dt, Math.cos(a) * RAM.fleeSpeed * dt)) {
          face({ x: m.pos.x + Math.sin(a), z: m.pos.z + Math.cos(a) }, dt);
          m.speed = RAM.fleeSpeed;
          break;
        }
      }
      if (m.time > RAM.fleeTime) {
        goal = null;
        setState('roam');
      }
      return null;
    }

    if (m.time > (m.state === 'stunned' ? RAM.stunTime : RAM.recoverTime)) {
      goal = null;
      setState('roam');
    }
    return null;
  };

  return m;
}
