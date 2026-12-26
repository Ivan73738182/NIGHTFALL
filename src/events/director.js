// Случайные страшные события. Без Three.js: решает, что и когда случится.
// Ни одно из них не атакует игрока. data — простой объект для будущей LAN-синхронизации.
import { createRandom } from '../world/plan/random.js';
import { LAIR, MONSTER, WINDOWS } from '../monster/config.js';

export const EVENTS = {
  gapMin: 50,        // секунд между событиями
  gapMax: 130,
  quietChance: 0.15, // ночь без монстра (не в первую ночь)
  printsChance: 0.5, // следы утром после обычной ночи
  silhouetteTime: 25,
};

const DOOR = { x: 0, y: 1.2, z: -8.1 };

/** Цепочка следов от a до b: шаги по очереди левой и правой. */
function trail(a, b) {
  const length = Math.hypot(b.x - a.x, b.z - a.z);
  const dx = (b.x - a.x) / length;
  const dz = (b.z - a.z) / length;
  const prints = [];
  for (let s = 0, i = 0; s <= length; s += 0.75, i++) {
    const side = i % 2 ? 0.17 : -0.17;
    prints.push({ x: a.x + dx * s - dz * side, z: a.z + dz * s + dx * side, yaw: Math.atan2(dx, dz) });
  }
  return prints;
}

export function createDirector(seed = 31) {
  const rnd = createRandom(seed);
  const fresh = () => ({
    nextIn: 70, last: null, quietNight: false, prints: [], silhouette: null, flicker: 0, hush: 0, hour: null,
  });
  const data = fresh();

  /** Точка между деревьями перед игроком, которую ему видно. */
  function silhouetteSpot(ctx) {
    for (let i = 0; i < 40; i++) {
      const angle = ctx.yaw + rnd(-0.45, 0.45);
      const distance = rnd(12, 24);
      const x = ctx.pos.x - Math.sin(angle) * distance;
      const z = ctx.pos.z - Math.cos(angle) * distance;
      if (ctx.isFreeAt(x, z) && ctx.canSee(x, z)) return { x, z, age: 0 };
    }
    return null;
  }

  // Каждое событие само проверяет, уместно ли оно сейчас; null — пропустить.
  const RANDOM = {
    knock(ctx) {
      const monsterThere = ctx.monster && Math.hypot(ctx.monster.x - DOOR.x, ctx.monster.z - DOOR.z) < 7;
      return ctx.indoors && !monsterThere ? { type: 'knock', at: DOOR } : null;
    },
    steps: (ctx) => (ctx.indoors && ctx.pos.y < 2
      ? { type: 'steps', at: { x: rnd(-5, 5), y: 3.3, z: rnd(-17, -11) } } : null),
    basement: (ctx) => (ctx.indoors && ctx.pos.y > -1
      ? { type: 'basement', at: { x: rnd(-4, 4), y: -2, z: rnd(-17, -11) } } : null),
    flicker(ctx) {
      if (!ctx.indoors || !ctx.powered) return null;
      data.flicker = rnd(0.8, 2);
      return { type: 'flicker' };
    },
    hush() {
      data.hush = rnd(4, 8);
      return { type: 'hush' };
    },
    silhouette(ctx) {
      if (data.silhouette) return null;
      data.silhouette = silhouetteSpot(ctx);
      return data.silhouette ? { type: 'silhouette' } : null;
    },
  };

  function updateSilhouette(dt, ctx, night) {
    const s = data.silhouette;
    if (!s) return;
    s.age += dt;
    const dx = s.x - ctx.pos.x;
    const dz = s.z - ctx.pos.z;
    const distance = Math.hypot(dx, dz);
    const facing = (-Math.sin(ctx.yaw) * dx - Math.cos(ctx.yaw) * dz) / (distance || 1);
    // Отвернулся или подошёл — силуэта больше нет.
    if (facing < 0.55 || distance < 8 || s.age > EVENTS.silhouetteTime || !night) data.silhouette = null;
  }

  /** Утренние следы: у двери после «тихой» ночи, иногда — под окном после обычной. */
  function morningPrints() {
    if (data.quietNight) return [...trail({ x: 0.3, z: 2 }, { x: 0.2, z: -5.6 }), ...trail({ x: -0.2, z: -5.6 }, { x: -0.2, z: -7.6 })];
    if (rnd() > EVENTS.printsChance) return [];
    const w = WINDOWS[Math.floor(rnd() * 4)]; // окна фасада
    const at = { x: w.x, z: -5 };
    return [...trail({ x: LAIR.x * 0.5, z: -2 }, at), ...trail(at, { x: w.x, z: w.z + 0.7 })];
  }

  /**
   * ctx: { hour, night (номер), pos, yaw, indoors, powered, monster, isFreeAt, canSee }.
   * Возвращает список событий этого тика.
   */
  function update(dt, ctx) {
    const out = [];
    const before = data.hour ?? ctx.hour;
    data.hour = ctx.hour;
    const night = ctx.hour >= MONSTER.activeFrom || ctx.hour < MONSTER.activeTo;

    if (before < MONSTER.activeFrom && ctx.hour >= MONSTER.activeFrom) {
      data.quietNight = ctx.night > 1 && rnd() < EVENTS.quietChance;
      data.nextIn = rnd(20, 60);
    }
    if (before < MONSTER.activeTo && ctx.hour >= MONSTER.activeTo) {
      data.prints = morningPrints();
      data.quietNight = false;
      if (data.prints.length) out.push({ type: 'prints' });
    }
    // К вечеру следы затаптывает.
    if (before < 20 && ctx.hour >= 20) data.prints = [];

    data.flicker = Math.max(0, data.flicker - dt);
    data.hush = Math.max(0, data.hush - dt);
    updateSilhouette(dt, ctx, night);

    if (night && (data.nextIn -= dt) <= 0) {
      const ready = Object.keys(RANDOM).filter((k) => k !== data.last);
      while (ready.length) {
        const [kind] = ready.splice(Math.floor(rnd() * ready.length), 1);
        const event = RANDOM[kind](ctx);
        if (!event) continue;
        data.last = kind;
        out.push(event);
        break;
      }
      data.nextIn = rnd(EVENTS.gapMin, EVENTS.gapMax);
    }
    return out;
  }

  return {
    data, update,
    reset() {
      Object.assign(data, fresh());
    },
  };
}
