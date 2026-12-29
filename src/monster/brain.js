// Поведение монстра. Неуязвим: у него просто нет здоровья.
// patrol → investigate → observe → search → hunt → lost → patrol; attack — удар;
// return — утром уходит в лес, away — днём его нет.
// Монстр знает о игроке только то, что увидел или услышал (lastKnown).
import { createRandom } from '../world/plan/random.js';
import { HALF_SIZE } from '../world/plan/terrain.js';

const HOME_RANGE = 27; // метров: пока люди дома, он бродит вокруг участка
const LOST_PREY = 90; // дальше этого он переносится ближе к добыче
import { CIRCUIT, LAIR, MONSTER, WINDOWS } from './config.js';
import { shelterAt } from '../world/plan/sites.js';
import { createNav, inSafeZone } from './nav.js';
import { hears, lineOfSight, sense } from './senses.js';

export const MONSTER_SPAWN = LAIR;

export function createMonster(world, seed = 5) {
  const nav = createNav(world.boxes, world.groundAt, world.waterAt, world.trunks);
  const inWay = (a, b) => world.between?.(a, b) ?? world.boxes;
  const rnd = createRandom(seed);
  const m = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, state: 'patrol', time: 0, enraged: false };

  // Без часов и без условий (в тестах) монстр всегда активен.
  const isActive = () => {
    const hour = world.hour?.();
    return hour === undefined || hour >= MONSTER.activeFrom || hour < MONSTER.activeTo;
  };
  const shouldAppear = () => isActive() && !world.quietNight?.();
  const wards = () => world.wards?.() ?? [];
  const warded = (x, z) => wards().some((w) => Math.hypot(x - w.x, z - w.z) < w.radius);
  /** Шаг запрещён, только если ведёт вглубь зоны: выйти из неё всегда можно. */
  const intoWard = (x, z) => wards().some((w) => {
    const next = Math.hypot(x - w.x, z - w.z);
    return next < w.radius && next <= Math.hypot(m.pos.x - w.x, m.pos.z - w.z);
  });

  /** Сквозь машину не ходит: обходить не умеет, останавливается у борта. */
  const intoCar = (x, z) => (world.carBody?.() ?? []).some(({ pos }) => {
    const next = Math.hypot(x - pos.x, z - pos.z);
    return next < 1.1 && next < Math.hypot(m.pos.x - pos.x, m.pos.z - pos.z);
  });

  let path = [];
  let repath = 0;
  let notice = 0;
  let unseen = 0;
  let grace = 0;
  let lastKnown = null;
  let sound = null;       // громкий звук со стороны (дверь и т.п.)
  let watch = null;       // окно, у которого стоит
  let watched = 0;
  let idle = 0;
  let provoke = 0;
  let circuit = 0;
  let prey = null;       // где сейчас тот, на кого он охотится (для обхода на большой карте)
  let bored = 0;          // насмотрелся в окна
  let recover = 0;
  let landed = false;
  let struck = false;

  function setState(state) {
    m.state = state;
    m.time = 0;
    path = [];
    repath = 0;
  }

  function place(point) {
    const spot = nav.nearestFree(point.x, point.z);
    Object.assign(m.pos, { x: spot.x, z: spot.z, y: world.groundAt(spot.x, spot.z) });
  }

  m.reset = () => {
    place(LAIR);
    m.yaw = 0;
    m.speed = 0;
    m.enraged = false;
    notice = unseen = provoke = recover = watched = bored = 0;
    grace = MONSTER.spawnGrace;
    lastKnown = sound = watch = null;
    landed = struck = false;
    idle = MONSTER.spawnGrace + 1;
    setState(shouldAppear() ? 'patrol' : 'away');
  };

  /** Из сохранения: место то же, но погоню и слухи он не помнит. */
  m.restore = (saved) => {
    m.reset();
    if (saved.state === 'away') return setState('away');
    place(saved.pos);
    m.yaw = saved.yaw;
    setState(saved.state === 'return' || saved.enraged ? 'return' : 'patrol');
  };

  /** Звук в точке: дверь, шум вещей. Дойдёт ли — решают расстояние и стены. */
  m.hear = (point, radius = MONSTER.doorHear) => {
    if (m.state !== 'away' && hears(m.pos, point, radius, inWay(m.pos, point))) sound = { x: point.x, y: point.y, z: point.z };
  };

  function randomPoint(cx, cz, radius) {
    for (let i = 0; i < 40; i++) {
      const x = cx + rnd(-radius, radius);
      const z = cz + rnd(-radius, radius);
      if (nav.isFreeAt(x, z)) return { x, z };
    }
    return nav.nearestFree(cx, cz);
  }

  /** Место перед окном снаружи. */
  const windowSpot = (w) => nav.nearestFree(w.x + w.nx * 1.1, w.z + w.nz * 1.1);
  const nearestWindow = (p) => WINDOWS.reduce((a, b) =>
    (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a));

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
      if (!nav.isFreeAt(x, z) || intoWard(x, z) || intoCar(x, z)) {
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

  /** Путь считается от центра своей клетки: сначала шагаем в него, чтобы не цеплять углы. */
  const goTo = (point) => {
    const own = nav.nearestFree(m.pos.x, m.pos.z);
    path = nav.findPath(m.pos, point);
    if (own && path.length) path.unshift(own);
  };
  const distanceTo = (p) => Math.hypot(p.x - m.pos.x, p.z - m.pos.z);

  function canReach(target, range) {
    if (target.shielded || inSafeZone(target.pos.x, target.pos.z) || warded(target.pos.x, target.pos.z)) return false;
    if (distanceTo(target.pos) > range) return false;
    if (Math.abs(target.pos.y - m.pos.y) > 1.6) return false;
    const at = (p, h) => ({ x: p.x, y: p.y + h, z: p.z });
    return lineOfSight(at(m.pos, 1.2), at(target.pos, 0.8), inWay(m.pos, target.pos));
  }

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

  /** Уже стоит у самой границы огня — дальше не пройти. */
  const atWard = () => wards().some((w) => Math.hypot(m.pos.x - w.x, m.pos.z - w.z) < w.radius + 0.8);

  const remember = (p) => { lastKnown = { x: p.x, y: p.y ?? 0, z: p.z }; };

  function hunt() {
    setState('hunt');
    unseen = 0;
  }

  /** Встать у окна и смотреть внутрь. */
  function peek(point) {
    watch = nearestWindow(point);
    setState('observe');
    watched = 0;
    goTo(windowSpot(watch));
  }

  /** Пошёл на звук. Источник в доме — подходит к ближайшему окну. */
  function investigate(point) {
    remember(point);
    watch = inSafeZone(point.x, point.z) ? nearestWindow(point) : null;
    setState('investigate');
    goTo(watch ? windowSpot(watch) : lastKnown);
  }

  function choosePatrol() {
    const roll = rnd();
    watch = null;
    const windows = world.lamps?.() ? 0.45 : 0.25; // свет в окнах манит
    if (roll < windows) {
      watch = WINDOWS[Math.floor(rnd() * WINDOWS.length)];
      goTo(windowSpot(watch));
    } else if (roll < windows + 0.25) {
      // Обход дома: следующая точка по кругу.
      circuit = (circuit + 1) % CIRCUIT.length;
      goTo(CIRCUIT[circuit]);
    } else if (prey && Math.hypot(prey.x, prey.z) > 45) goTo(randomPoint(prey.x, prey.z, 25));
    else goTo(randomPoint(0, 0, HOME_RANGE));
  }

  const inWorld = (p) => Math.abs(p.x) < HALF_SIZE && Math.abs(p.z) < HALF_SIZE;

  /** Игроки ушли очень далеко — появляется поблизости, но вне видимости. */
  function followFar(target) {
    if (m.state !== 'patrol' || target.downed || !prey) return;
    if (distanceTo(target.pos) <= LOST_PREY || inSafeZone(target.pos.x, target.pos.z)) return;
    for (let i = 0; i < 20; i++) {
      const angle = rnd(0, Math.PI * 2);
      const range = rnd(38, 48);
      const x = target.pos.x + Math.sin(angle) * range;
      const z = target.pos.z + Math.cos(angle) * range;
      if (!nav.isFreeAt(x, z) || inSafeZone(x, z, 4) || shelterAt(x, z)) continue;
      place({ x, z });
      path = [];
      grace = MONSTER.spawnGrace;
      return;
    }
  }

  const NOBODY = {
    id: null, pos: { x: 999, y: 0, z: 999 }, vel: { x: 0, y: 0, z: 0 }, crouching: true, noise: 0, downed: true,
  };

  /**
   * Из нескольких игроков выбирает одного: видимый важнее слышимого, ближний — дальнего.
   * За текущей целью держится, пока другая не станет заметно выгоднее.
   */
  function choose(targets) {
    const current = targets.find((t) => t.id === m.focus);
    if (m.state === 'attack' && current) return current;
    const lamps = world.lamps?.() ?? false;
    let best = null;
    let bestScore = Infinity;
    for (const t of targets) {
      let score = Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z);
      if (t.downed) score += 1000;
      else if (m.state !== 'return' && m.state !== 'away') {
        const s = sense(m, t, inWay(m.pos, t.pos), lamps);
        if (s.seen && !s.indoors) score -= 200;
        else if (s.seen || s.heard) score -= 100;
      }
      if (t === current) score -= 3;
      if (score < bestScore) {
        best = t;
        bestScore = score;
      }
    }
    return best ?? NOBODY;
  }

  /** Один тик. Возвращает 'alert' | 'hit' | 'enraged' | 'appeared' | 'vanished' | null. */
  m.update = (input, dt) => {
    const target = Array.isArray(input) ? choose(input) : input;
    m.focus = target.id ?? null;
    prey = inWorld(target.pos) ? target.pos : null;
    let event = null;
    m.time += dt;
    m.speed = 0;

    if (m.state === 'away') {
      sound = null;
      if (!shouldAppear()) return null;
      place(LAIR);
      grace = MONSTER.spawnGrace;
      notice = 0;
      idle = MONSTER.spawnGrace + 1;
      setState('patrol');
      return 'appeared';
    }
    grace = Math.max(0, grace - dt);
    bored = Math.max(0, bored - dt);

    // Утро: уходит в лес (если его не разозлили).
    if (!isActive() && !m.enraged && m.state !== 'return' && m.state !== 'attack') {
      setState('return');
      provoke = notice = 0;
    }

    const s = grace > 0
      ? { seen: false, heard: false, indoors: false, distance: Infinity }
      : sense(m, target, inWay(m.pos, target.pos), world.lamps?.() ?? false);

    // Насмотрелся в окна: какое-то время происходящее в доме его не занимает.
    if (s.indoors && bored > 0 && m.state !== 'observe') s.seen = false;

    if (target.downed) {
      notice = 0;
      if (m.state === 'hunt') setState('patrol');
    }


    if (retreat(dt)) return event;
    followFar(target);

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
        hunt();
        if (landed) recover = MONSTER.recoverTime;
        landed = false;
      }
      return event;
    }

    if (m.state === 'return') {
      sound = null;
      // Игрок идёт за ним после рассвета — это смертельно опасно.
      const gap = distanceTo(target.pos);
      const closing = gap > 0.1 &&
        (target.vel.x * (m.pos.x - target.pos.x) + target.vel.z * (m.pos.z - target.pos.z)) / gap > 0.8;
      const near = !inSafeZone(target.pos.x, target.pos.z) && !target.downed &&
        (gap < MONSTER.provokeClose || (gap < MONSTER.provokeDistance && closing));
      provoke = near ? provoke + dt : Math.max(0, provoke - dt);
      if (provoke >= MONSTER.provokeTime) {
        m.enraged = true;
        remember(target.pos);
        hunt();
        return 'enraged';
      }
      // Далеко от всех дорогу в логово никто не увидит.
      if (distanceTo(LAIR) < 1.6 || (distanceTo(LAIR) > 60 && gap > 60)) {
        setState('away');
        return 'vanished';
      }
      if (!path.length) goTo(LAIR);
      follow(MONSTER.returnSpeed, dt);
      return event;
    }

    if (s.seen) notice += dt * Math.max(1, 8 / Math.max(s.distance, 1));
    else notice = Math.max(0, notice - dt);
    const spotted = s.seen && notice >= MONSTER.noticeTime;
    const noise = s.heard ? target.pos : sound;
    sound = null;

    if (m.state === 'hunt' || (m.state === 'search' && unseen > 0)) {
      const sensed = (s.seen && !s.indoors) || (s.heard && !s.indoors);
      unseen = sensed ? 0 : unseen + dt;
      if (sensed) remember(target.pos);
      if (s.seen && s.indoors) {
        remember(target.pos);
        unseen = 0;
        peek(target.pos);
      } else if (unseen >= MONSTER.loseTime) {
        setState('lost');
        unseen = 0;
      } else if (m.state === 'search') {
        if (sensed) hunt();
        else {
          if (!path.length && (repath -= dt) <= 0) {
            goTo(distanceTo(lastKnown) < 1.2 ? randomPoint(lastKnown.x, lastKnown.z, 4) : lastKnown);
            repath = 0.6;
          }
          follow(MONSTER.searchSpeed, dt);
        }
      } else if (canReach(target, MONSTER.attackRange)) {
        setState('attack');
        struck = false;
      } else if (unseen >= MONSTER.searchAfter) {
        setState('search');
      } else {
        if ((repath -= dt) <= 0) {
          goTo(lastKnown);
          repath = 0.35;
        }
        follow(MONSTER.chaseSpeed, dt);
        if (m.speed === 0) {
          turnTo(lastKnown.x, lastKnown.z, dt);
          // Упёрся в границу огня — стоит и наблюдает.
          if (s.seen && warded(target.pos.x, target.pos.z) && atWard()) {
            watch = null;
            setState('observe');
            watched = 0;
          }
        }
      }
      return event;
    }

    if (spotted) {
      remember(target.pos);
      if (s.indoors) {
        if (m.state !== 'observe') peek(target.pos);
      } else if (!warded(target.pos.x, target.pos.z) || !atWard()) {
        const calm = !warded(target.pos.x, target.pos.z);
        hunt();
        return calm ? 'alert' : null;
      } else if (m.state !== 'observe') {
        setState('observe');
        watch = null;
        watched = 0;
      }
    } else if (s.seen && notice > 0.15 && m.state !== 'observe') {
      // Что-то мелькнуло — остановился и всматривается.
      remember(target.pos);
      watch = null;
      setState('observe');
      watched = MONSTER.observeMax - 1.5;
    } else if (noise && m.state !== 'observe') {
      if (m.state === 'investigate') {
        if ((repath -= dt) <= 0) {
          investigate(noise);
          repath = 0.8;
        }
      } else investigate(noise);
    }

    if (m.state === 'observe') {
      watched += dt;
      if (path.length) follow(MONSTER.investigateSpeed, dt);
      else {
        const look = s.seen ? target.pos : watch ?? lastKnown;
        if (look) turnTo(look.x, look.z, dt);
        const limit = s.seen ? MONSTER.observeMax : MONSTER.observeTime;
        if (m.time >= MONSTER.observeTime && watched >= Math.min(limit, MONSTER.observeMax) || watched >= MONSTER.observeMax) {
          setState('patrol');
          notice = 0;
          idle = 0;
          bored = 8; // отошёл от окна и какое-то время в дом не заглядывает
        }
      }
    } else if (m.state === 'investigate') {
      follow(MONSTER.investigateSpeed, dt);
      if (!path.length) {
        if (watch) {
          setState('observe');
          watched = 0;
        } else setState('search');
      } else if (m.time > 25) setState('search');
    } else if (m.state === 'search') {
      if (m.time >= MONSTER.searchTime) setState('patrol');
      else {
        if (!path.length && (repath -= dt) <= 0) {
          goTo(randomPoint(lastKnown.x, lastKnown.z, 6));
          repath = 1.2;
        }
        if (follow(MONSTER.searchSpeed, dt)) m.yaw += Math.sin(m.time * 2.3) * 1.8 * dt; // оглядывается
      }
    } else if (m.state === 'lost') {
      m.yaw += Math.sin(m.time * 3) * 2.2 * dt;
      if (m.time >= MONSTER.lostTime) {
        notice = 0;
        idle = 0;
        m.enraged = false;
        setState('patrol');
      }
    } else if (m.state === 'patrol') {
      if (path.length) {
        if (follow(MONSTER.patrolSpeed, dt)) {
          idle = 2;
          if (watch) {
            setState('observe');
            watched = 0;
          }
        }
      } else if ((idle -= dt) <= 0) {
        idle = 2;
        choosePatrol();
      }
    }
    return event;
  };

  m.reset();
  return m;
}
