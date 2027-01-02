// Что сейчас слышно вокруг: вода, листва, птицы, насекомые, скрипы. Только расчёт,
// без WebAudio: играет это всё ambience.js.
import { LAKES, RIVERS, zoneAt } from '../world/plan/geography.js';
import { trunksIn } from '../world/flora/plan.js';
import { createRandom } from '../world/plan/random.js';
import { SITES } from '../world/plan/sites.js';

const WATER_RANGE = 34;  // метров: дальше воду не слышно
const TREE_RANGE = 14;
const WIND = { clear: 0.35, cloudy: 0.55, rain: 0.7, storm: 1 };
/** Насколько дождь и гроза заглушают остальное. */
const MASK = { clear: 0, cloudy: 0, rain: 0.6, storm: 0.85 };

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));

/** Ближайшая вода: { level 0…1, x, z, flowing } — откуда слышно. */
export function waterNear(x, z) {
  let best = null;
  const take = (distance, px, pz, flowing) => {
    const gain = clamp(1 - Math.max(0, distance) / WATER_RANGE) ** 2 * (flowing ? 1 : 0.55);
    if (gain > 0 && (!best || gain > best.level)) best = { level: gain, x: px, z: pz, flowing };
  };
  for (const river of RIVERS) {
    for (let i = 1; i < river.points.length; i++) {
      const [ax, az] = river.points[i - 1];
      const [bx, bz] = river.points[i];
      const dx = bx - ax;
      const dz = bz - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      const px = ax + dx * t;
      const pz = az + dz * t;
      take(Math.hypot(x - px, z - pz) - river.half, px, pz, true);
    }
  }
  for (const lake of LAKES) {
    const gap = Math.hypot(x - lake.x, z - lake.z);
    const k = gap > 0 ? Math.min(1, lake.r / gap) : 0;
    take(gap - lake.r, lake.x + (x - lake.x) * k, lake.z + (z - lake.z) * k, false);
  }
  return best;
}

/** Расстояние до ближайшего здания (дом игроков — в центре). */
function buildingNear(x, z) {
  let best = { distance: Math.hypot(x, z + 14) - 9, x: 0, z: -14 };
  for (const s of SITES) {
    const distance = Math.hypot(x - s.x, z - s.z) - Math.max(s.hw, s.hd);
    if (distance < best.distance) best = { distance, x: s.x, z: s.z };
  }
  return best;
}

export function createSoundscape(seed = 7) {
  const rnd = createRandom(seed);
  let around = null; // деревья, вода и здание рядом; пересчитываем не каждый кадр
  let refresh = 0;
  let thunder = 0;
  const timers = { bird: 3, night: 9, insect: 2, creak: 8, house: 6, forest: 20 };

  function look(x, z) {
    const trees = trunksIn(x - TREE_RANGE, z - TREE_RANGE, x + TREE_RANGE, z + TREE_RANGE)
      .filter((b) => b.max.y - b.min.y > 2);
    return {
      trees,
      forest: clamp(trees.length / 22),
      water: waterNear(x, z),
      building: buildingNear(x, z),
      zone: zoneAt(x, z),
    };
  }

  /** Случайное дерево рядом: оттуда и подают голос птицы. */
  function treeSpot(pos) {
    if (around.trees.length) {
      const b = around.trees[Math.floor(rnd() * around.trees.length)];
      return { x: (b.min.x + b.max.x) / 2, y: pos.y + 4, z: (b.min.z + b.max.z) / 2 };
    }
    return ringSpot(pos, 12, 26, 3);
  }

  function ringSpot(pos, near, far, up = 0) {
    const angle = rnd(0, Math.PI * 2);
    const distance = rnd(near, far);
    return { x: pos.x + Math.sin(angle) * distance, y: pos.y + up, z: pos.z + Math.cos(angle) * distance };
  }

  return {
    /** Гром: несколько секунд остальное почти не слышно. */
    duck() {
      thunder = 3;
    },
    /**
     * ctx: { pos, isDay, hour, weather, indoors, underground, hushed, season }.
     * Возвращает громкости постоянных звуков и разовые события с местом в мире.
     */
    update(dt, ctx) {
      const { pos, weather } = ctx;
      if ((refresh -= dt) <= 0 || !around) {
        refresh = 0.6;
        around = look(pos.x, pos.z);
      }
      thunder = Math.max(0, thunder - dt);
      const mask = Math.max(MASK[weather] ?? 0, thunder > 0 ? 0.8 : 0);
      const walls = ctx.underground ? 0.06 : ctx.indoors ? 0.3 : 1;
      const quiet = ctx.hushed ? 0 : 1;
      const wind = WIND[weather] ?? 0.4;
      const open = ['field', 'tall', 'hills', 'waste'].includes(around.zone) ? 1 - around.forest * 0.7 : 0.15;
      const w = around.water;

      const beds = {
        water: {
          level: w ? w.level * walls * (1 - mask * 0.55) : 0,
          x: w?.x ?? pos.x, z: w?.z ?? pos.z, flowing: w?.flowing ?? false,
        },
        leaves: around.forest * wind * walls * quiet * (1 - mask * 0.35),
        whistle: open * wind * (around.zone === 'hills' ? 1 : 0.65) * walls * quiet,
        wind: (ctx.underground ? 0.08 : ctx.indoors ? 0.3 : 0.6 + wind * 0.6) * quiet,
      };

      const events = [];
      const voice = (1 - mask) * walls * quiet;
      /** Отсчёт идёт всегда, а звук появляется, только если ему сейчас место. */
      const due = (name, min, max, when) => {
        if ((timers[name] -= dt) > 0) return false;
        timers[name] = rnd(min, max);
        return when;
      };
      const audible = voice > 0.05;
      const dawn = ctx.isDay && ctx.hour < 9;

      // Зимой птиц почти не слышно, насекомые спят.
      const winter = ctx.season === 'winter';
      const quieter = winter ? 4 : ctx.season === 'autumn' ? 1.8 : 1;
      if (due('bird', (dawn ? 1.2 : 3) * quieter, (dawn ? 4 : 9) * quieter, ctx.isDay && audible && around.forest > 0.08)) {
        events.push({ kind: ['chirp', 'trill', 'whistle'][Math.floor(rnd() * 3)], ...treeSpot(pos), level: voice });
      }
      if (due('night', 14, 36, !ctx.isDay && audible)) {
        events.push({ kind: rnd() < 0.65 ? 'owl' : 'nightbird', ...treeSpot(pos), level: voice });
      }
      const meadow = around.zone === 'field' || around.zone === 'tall' || around.zone === 'home';
      if (due('insect', 1.2, 4, !winter && audible && (!ctx.isDay || meadow))) {
        events.push({ kind: ctx.isDay ? 'grasshopper' : 'cricket', ...ringSpot(pos, 3, 12), level: voice });
      }
      // Скрип деревьев — только когда ветер его раскачивает.
      if (due('creak', 6, 18, quiet > 0 && around.forest > 0.2 && rnd() < wind)) {
        events.push({ kind: 'treeCreak', ...treeSpot(pos), level: walls * (0.4 + wind * 0.6) });
      }
      const b = around.building;
      if (due('house', 5, 16, quiet > 0 && b.distance < 8 && rnd() < 0.4 + wind * 0.5 + (ctx.isDay ? 0 : 0.2))) {
        const spot = ctx.indoors ? ringSpot(pos, 2, 6, 2) : { x: b.x, y: pos.y + 2, z: b.z };
        events.push({ kind: rnd() < 0.65 ? 'houseCreak' : 'houseTick', ...spot, level: ctx.indoors ? 0.8 : 0.45 });
      }
      // Лес живёт своей жизнью: где-то треснула ветка, стучит дятел.
      if (due('forest', 18, 45, audible && around.forest > 0.3)) {
        const kind = ctx.isDay && rnd() < 0.5 ? 'woodpecker' : 'snap';
        events.push({ kind, ...ringSpot(pos, 14, 30, 2), level: voice });
      }
      return { beds, events };
    },
  };
}

/** Громкость и сторона для уха. right — направление «вправо» от камеры. */
export function place(listener, right, source) {
  const dx = source.x - listener.x;
  const dz = source.z - listener.z;
  const flat = Math.hypot(dx, dz);
  const distance = Math.hypot(flat, (source.y ?? listener.y) - listener.y);
  const pan = flat > 0.5 ? clamp((dx * right.x + dz * right.z) / flat, -1, 1) * 0.85 : 0;
  return { gain: clamp(7 / (distance + 4), 0, 1), pan, distance };
}
