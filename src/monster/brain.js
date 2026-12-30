// Поведение монстра. Неуязвим: у него просто нет здоровья.
// patrol → investigate → observe → search → hunt → lost → patrol; attack — удар;
// return — утром уходит в лес, away — днём его нет.
// raid — в доме погас свет: заходит внутрь; leave — уходит из дома.
// Монстр знает о игроке только то, что увидел или услышал (lastKnown).
import { createRandom } from '../world/plan/random.js';
import { HALF_SIZE } from '../world/plan/terrain.js';

const HOME_RANGE = 27; // метров: пока люди дома, он бродит вокруг участка
const LOST_PREY = 90; // дальше этого он переносится ближе к добыче
import { CIRCUIT, LAIR, MONSTER, WINDOWS } from './config.js';
import { shelterAt } from '../world/plan/sites.js';
import { createNav, inSafeZone } from './nav.js';
import { createIndoor, ENTRIES, inArea, LEVELS, levelOf, ROOMS, stairY } from './indoor.js';
import { hears, lineOfSight, sense } from './senses.js';

export const MONSTER_SPAWN = LAIR;

export function createMonster(world, seed = 5) {
  const nav = createNav(world.boxes, world.groundAt, world.waterAt, world.trunks);
  const inWay = (a, b) => world.between?.(a, b) ?? world.boxes;
  const indoor = createIndoor();
  const rnd = createRandom(seed);
  const m = { pos: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 0, state: 'patrol', time: 0, enraged: false, stagger: 0 };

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
  // Вылазка в тёмный дом.
  let level = 1;
  let phase = 'approach';
  let route = [];
  let silent = 0;     // сколько никого не слышно и не видно
  let sniff = 0;
  let lure = 0;       // сколько люди сидят в темноте
  let rest = 0;       // передышка между вылазками
  let banging = 0;
  let outside = 0;
  let braceLeft = 0;  // пока не прошло, новый удар не сбивает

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
    m.stagger = braceLeft = 0;
    notice = unseen = provoke = recover = watched = bored = 0;
    lure = rest = banging = outside = silent = sniff = 0;
    level = 1;
    route = [];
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

  /**
   * Его ударили из точки from. Здоровья у него нет: он может только замереть на миг,
   * зато теперь знает, где обидчик. Возвращает 'stagger' | 'shrug' | null.
   */
  m.strike = (from) => {
    if (m.state === 'away') return null;
    const point = { x: from.x, y: from.y ?? 0, z: from.z };
    if (m.state === 'raid') {
      lastKnown = point;
      silent = 0;
    } else if (m.state === 'return') {
      // Утром уходящего лучше не трогать.
      m.enraged = true;
      remember(point);
      hunt();
    } else if (m.state !== 'attack' && m.state !== 'leave') {
      remember(point);
      if (!inSafeZone(point.x, point.z)) hunt();
      else sound = point;
    }
    if (braceLeft > 0) return 'shrug';
    braceLeft = MONSTER.staggerPause;
    m.stagger = MONSTER.staggerTime;
    return 'stagger';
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

  /** В доме нет света и на дворе его часы: дом больше не убежище. */
  const darkHouse = () => isActive() && Boolean(world.dark?.());

  function canReach(target, range) {
    if (target.shielded || warded(target.pos.x, target.pos.z)) return false;
    if (inSafeZone(target.pos.x, target.pos.z) && !darkHouse()) return false;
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
    if (darkHouse() && rest === 0 && grace === 0 && rnd() < 0.2) return startRaid(null);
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

  // ——— Дом без света ———

  const nearestEntry = (p) => ENTRIES.reduce((a, b) =>
    (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a));

  function startRaid(point) {
    setState('raid');
    route = [];
    silent = sniff = banging = outside = lure = 0;
    level = 1;
    lastKnown = point ? { x: point.x, y: point.y ?? 0, z: point.z } : null;
    watch = null;
    phase = inArea(m.pos) ? 'inside' : 'approach';
    if (phase === 'approach') goTo(nearestEntry(m.pos));
  }

  /** Бросить путь. Начатую лестницу всё равно проходим до конца. */
  const dropRoute = () => { route = route[0]?.stair ? [route[0]] : []; };

  function leave() {
    setState('leave');
    dropRoute();
    banging = 0;
    if (!inArea(m.pos)) finishRaid();
  }

  /** Вышел туда, где снова работают уличные пути (вплотную к стенам они закрыты). */
  const clear = () => level === 1 && !inSafeZone(m.pos.x, m.pos.z) && nav.isFreeAt(m.pos.x, m.pos.z);

  function finishRaid() {
    rest = MONSTER.raidPause;
    lure = 0;
    level = 1;
    bored = 8;
    setState('patrol');
    m.pos.y = world.groundAt(m.pos.x, m.pos.z);
  }

  /** Закрытая дверь дома прямо перед ним (заброшенные дома — отдельная история). */
  const doorAhead = (x, z) => world.doors?.list.find((door) => {
    const d = door.def;
    if (door.open || d.outer || levelOf(d.y) !== level) return false;
    const along = d.axis === 'x' ? x : z;
    const across = d.axis === 'x' ? z : x;
    return Math.abs(across - d.fixed) < 0.5 && Math.abs(along - d.at) < d.w / 2;
  });

  /** Идёт по комнатам и лестницам. Возвращает 'bang', если только начал ломиться. */
  function walk(speed, dt) {
    let left = speed * dt;
    let moved = 0;
    while (left > 1e-6 && route.length) {
      const next = route[0];
      const dx = next.x - m.pos.x;
      const dz = next.z - m.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) {
        if (next.stair) level = next.level;
        route.shift();
        continue;
      }
      const step = Math.min(d, left);
      const x = m.pos.x + (dx / d) * step;
      const z = m.pos.z + (dz / d) * step;
      const door = doorAhead(x + (dx / d) * 0.35, z + (dz / d) * 0.35);
      if (door) {
        turnTo(next.x, next.z, dt);
        // Стучит при каждом новом заходе, в укреплённую дверь — долго.
        const first = Math.floor(banging / MONSTER.doorBreak) !== Math.floor((banging - dt) / MONSTER.doorBreak);
        banging += dt;
        if (banging >= MONSTER.doorBreak * (world.braced?.(door.def.id) ? MONSTER.bracedFactor : 1)) {
          world.openDoor?.(door.def.id);
          banging = 0;
        }
        m.speed = 0;
        return first ? { type: 'bang', def: door.def } : null;
      }
      if (intoCar(x, z) || (level === 1 && intoWard(x, z))) {
        route = [];
        break;
      }
      turnTo(next.x, next.z, dt);
      m.pos.x = x;
      m.pos.z = z;
      moved += step;
      left -= step;
      // На лестнице высоту берём по пройденному.
      m.pos.y = next.stair ? stairY(x, level === 1 ? next.level : level) : LEVELS[level];
    }
    if (!route.length || !route[0].stair) m.pos.y = LEVELS[level];
    m.speed = moved / dt;
    return null;
  }

  function routeTo(point) {
    // Посреди лестницы не разворачиваемся: сначала доходим до площадки.
    if (route[0]?.stair) return;
    const goal = { x: point.x, z: point.z, level: point.level ?? levelOf(point.y ?? 0) };
    route = indoor.findPath({ x: m.pos.x, z: m.pos.z, level }, goal, wards());
  }

  function raidStep(target, s, dt) {
    const inside = inSafeZone(target.pos.x, target.pos.z);
    if (phase === 'approach') {
      if (!path.length || follow(MONSTER.raidSpeed, dt)) {
        phase = 'inside';
        level = 1;
        path = [];
      }
      return null;
    }
    const sensed = !target.downed && (s.seen || s.heard);
    silent = sensed ? 0 : silent + dt;
    outside = inside || target.downed ? 0 : outside + dt;
    if (sensed) {
      remember(target.pos);
      // Добыча выскочила на улицу и он сам уже не в доме — обычная погоня.
      if (!inside && clear()) {
        hunt();
        return 'alert';
      }
    }
    if (sensed && s.seen && canReach(target, MONSTER.attackRange)) {
      setState('attack');
      struck = false;
      dropRoute();
      return null;
    }
    if (silent > MONSTER.raidGiveUp || (outside > 6 && silent > 6)) {
      leave();
      return null;
    }
    // Сидят тихо — он всё равно принюхивается и подбирается ближе.
    if (!sensed && inside && !target.downed && (sniff -= dt) <= 0) {
      sniff = MONSTER.raidSniff;
      lastKnown = { x: target.pos.x + rnd(-2.5, 2.5), y: target.pos.y, z: target.pos.z + rnd(-2.5, 2.5) };
      dropRoute();
    }
    if ((repath -= dt) <= 0 && (sensed || !route.length)) {
      repath = sensed ? 0.4 : 0.8;
      const arrived = lastKnown && Math.hypot(lastKnown.x - m.pos.x, lastKnown.z - m.pos.z) < 0.9 && levelOf(lastKnown.y) === level;
      if (arrived && !sensed) lastKnown = null;
      routeTo(lastKnown ?? ROOMS[Math.floor(rnd() * ROOMS.length)]);
      if (!route.length) lastKnown = null;
    }
    const event = walk(sensed ? MONSTER.raidChase : MONSTER.raidSpeed, dt);
    if (event) return event;
    if (m.speed === 0 && !banging && sensed) turnTo(target.pos.x, target.pos.z, dt);
    return null;
  }

  function leaveStep(dt) {
    if (clear()) {
      finishRaid();
      return null;
    }
    if (!route.length && (repath -= dt) <= 0) {
      repath = 0.5;
      const exit = nearestEntry(m.pos);
      routeTo({ x: exit.x, z: exit.z, level: 1 });
      // Огонь перекрыл дорогу — выходит как есть.
      if (!route.length) route = indoor.findPath({ x: m.pos.x, z: m.pos.z, level }, { ...exit, level: 1 });
    }
    return walk(MONSTER.raidSpeed, dt);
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
    const dark = darkHouse();
    const lamps = world.lamps?.() ?? false;
    let best = null;
    let bestScore = Infinity;
    for (const t of targets) {
      let score = Math.hypot(t.pos.x - m.pos.x, t.pos.z - m.pos.z);
      if (t.downed) score += 1000;
      else if (m.state !== 'return' && m.state !== 'away') {
        const s = sense(m, t, inWay(m.pos, t.pos), lamps, m.state === 'raid');
        // В темноте те, кто дома, для него как на ладони.
        if (dark && inSafeZone(t.pos.x, t.pos.z)) score -= 40;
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

  /** Один тик. Возвращает 'alert' | 'hit' | 'enraged' | 'appeared' | 'vanished' | { type: 'bang' } | null. */
  m.update = (input, dt) => {
    const target = Array.isArray(input) ? choose(input) : input;
    m.focus = target.id ?? null;
    prey = inWorld(target.pos) ? target.pos : null;
    let event = null;
    m.speed = 0;
    braceLeft = Math.max(0, braceLeft - dt);
    if (m.stagger > 0) {
      m.stagger = Math.max(0, m.stagger - dt);
      return null;
    }
    m.time += dt;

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
    rest = Math.max(0, rest - dt);

    // Утро: уходит в лес (если его не разозлили).
    if (!isActive() && m.state === 'raid') leave();
    if (!isActive() && !m.enraged && !['return', 'attack', 'leave'].includes(m.state)) {
      setState('return');
      provoke = notice = 0;
    }

    const s = grace > 0
      ? { seen: false, heard: false, indoors: false, distance: Infinity }
      : sense(m, target, inWay(m.pos, target.pos), world.lamps?.() ?? false, m.state === 'raid' || (m.state === 'attack' && darkHouse()));

    // Насмотрелся в окна: какое-то время происходящее в доме его не занимает.
    if (s.indoors && bored > 0 && m.state !== 'observe') s.seen = false;

    if (target.downed) {
      notice = 0;
      if (m.state === 'hunt') setState('patrol');
    }


    const dark = darkHouse();
    const busy = ['raid', 'leave', 'attack', 'return'].includes(m.state);
    if (dark && !busy && !m.enraged && grace === 0 && !target.downed && inSafeZone(target.pos.x, target.pos.z)
      && !warded(target.pos.x, target.pos.z)) {
      lure += dt;
      // Гнался или заметил — заходит сразу, иначе выжидает.
      const sharp = s.seen || s.heard || m.state === 'hunt';
      if (sharp || (rest === 0 && lure >= MONSTER.lureTime)) startRaid(target.pos);
    } else lure = Math.max(0, lure - dt);

    // Свет вернулся — уходит.
    if (m.state === 'raid' && !dark) leave();

    if (m.state !== 'raid' && m.state !== 'leave' && !(m.state === 'attack' && inSafeZone(m.pos.x, m.pos.z))) {
      if (retreat(dt)) return event;
      followFar(target);
    }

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
        // Бил внутри участка тёмного дома — продолжает вылазку оттуда же.
        if (inArea(m.pos) && !clear()) {
          setState('raid');
          phase = 'inside';
          silent = 0;
        } else hunt();
        if (landed) recover = MONSTER.recoverTime;
        landed = false;
      }
      return event;
    }

    if (m.state === 'raid') {
      if (sound) {
        silent = 0;
        lastKnown = sound;
        sound = null;
      }
      return raidStep(target, s, dt) ?? event;
    }
    if (m.state === 'leave') {
      sound = null;
      return leaveStep(dt) ?? event;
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
