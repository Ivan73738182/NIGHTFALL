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
  silhouetteStare: 3,  // смотришь в упор столько секунд — он уходит за дерево
  silhouetteNear: 9,   // ближе не подпускает
  memory: 2,           // столько последних событий не повторяются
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
    nextIn: 70, recent: [], quietNight: false, prints: [], silhouette: null, flicker: 0, hush: 0, hour: null,
  });
  const data = fresh();

  /** Все живые игроки: в LAN силуэт видят все, а не только тот, ради кого он появился. */
  const viewersOf = (ctx) => ctx.viewers ?? [{ pos: ctx.pos, yaw: ctx.yaw, torch: ctx.torch }];

  const facing = (v, p) => {
    const dx = p.x - v.pos.x;
    const dz = p.z - v.pos.z;
    return (-Math.sin(v.yaw) * dx - Math.cos(v.yaw) * dz) / (Math.hypot(dx, dz) || 1);
  };

  /** Точка между деревьями сбоку поля зрения: его замечают краем глаза. */
  function silhouetteSpot(ctx) {
    for (let i = 0; i < 60; i++) {
      const angle = ctx.yaw + (rnd() < 0.5 ? -1 : 1) * rnd(0.3, 0.65);
      const distance = rnd(13, 24);
      const x = ctx.pos.x - Math.sin(angle) * distance;
      const z = ctx.pos.z - Math.cos(angle) * distance;
      if (!ctx.isFreeAt(x, z) || ctx.inHome?.(x, z)) continue;
      // Сначала ищем место у дерева; в чистом поле сойдёт и любое.
      if (i < 45 && ctx.nearTree && !ctx.nearTree(x, z)) continue;
      if (ctx.canSee(x, z)) return { x, z, age: 0, stare: 0, seen: false, leaving: 0 };
    }
    return null;
  }

  // Каждое событие само проверяет, уместно ли оно сейчас; null — пропустить.
  const RANDOM = {
    knock(ctx) {
      const monsterThere = ctx.monster && Math.hypot(ctx.monster.x - DOOR.x, ctx.monster.z - DOOR.z) < 7;
      return ctx.indoors && !monsterThere ? { type: 'knock', at: DOOR } : null;
    },
    // Шаги и стук из подвала — только там, где никого из своих нет.
    steps: (ctx) => (ctx.indoors && viewersOf(ctx).every((v) => v.pos.y < 2)
      ? { type: 'steps', at: { x: rnd(-5, 5), y: 3.3, z: rnd(-17, -11) } } : null),
    basement: (ctx) => (ctx.indoors && viewersOf(ctx).every((v) => v.pos.y > -1)
      ? { type: 'basement', at: { x: rnd(-4, 4), y: -2, z: rnd(-17, -11) } } : null),
    flicker(ctx) {
      // В доме мигает свет, на улице — фонарик.
      if (ctx.indoors ? !ctx.powered : !ctx.torch) return null;
      data.flicker = rnd(0.8, 2);
      return { type: 'flicker' };
    },
    hush() {
      data.hush = rnd(4, 8);
      return { type: 'hush' };
    },
    silhouette(ctx) {
      if (data.silhouette) return null;
      // Настоящий монстр рядом — двойник только испортит.
      if (ctx.monster && Math.hypot(ctx.monster.x - ctx.pos.x, ctx.monster.z - ctx.pos.z) < 26) return null;
      data.silhouette = silhouetteSpot(ctx);
      return data.silhouette ? { type: 'silhouette' } : null;
    },
  };

  function updateSilhouette(dt, ctx, night) {
    const s = data.silhouette;
    if (!s) return;
    const viewers = viewersOf(ctx);
    s.age += dt;
    if (s.leaving > 0) {
      // Шаг вбок — и его нет.
      s.x += s.dx * dt;
      s.z += s.dz * dt;
      if ((s.leaving -= dt) <= 0) data.silhouette = null;
      return;
    }
    const near = viewers.some((v) => Math.hypot(s.x - v.pos.x, s.z - v.pos.z) < EVENTS.silhouetteNear);
    const watcher = viewers.find((v) => facing(v, s) > 0.8);
    if (watcher) {
      s.stare = (s.stare ?? 0) + dt;
      if (s.stare > 0.35) s.seen = true;
    }
    // Заметил и отвернулся — пропал. Пока не заметил, ждёт.
    const lookedAway = s.seen && viewers.every((v) => facing(v, s) < 0.45);
    if (near || lookedAway || s.age > EVENTS.silhouetteTime || !night) data.silhouette = null;
    else if (watcher && s.stare > EVENTS.silhouetteStare) {
      const length = Math.hypot(s.x - watcher.pos.x, s.z - watcher.pos.z) || 1;
      s.leaving = 0.4;
      s.dx = (-(s.z - watcher.pos.z) / length) * 4;
      s.dz = ((s.x - watcher.pos.x) / length) * 4;
    }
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
   * ctx: { hour, dark, night (номер), pos, yaw, indoors, powered, monster, isFreeAt, canSee }.
   * Возвращает список событий этого тика.
   */
  function update(dt, ctx) {
    const out = [];
    const before = data.hour ?? ctx.hour;
    data.hour = ctx.hour;
    const night = ctx.hour >= MONSTER.activeFrom || ctx.hour < MONSTER.activeTo;

    if (before < MONSTER.activeFrom && ctx.hour >= MONSTER.activeFrom) {
      data.quietNight = !ctx.dark && ctx.night > 1 && rnd() < EVENTS.quietChance; // вечная ночь тихой не бывает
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
      const ready = Object.keys(RANDOM).filter((k) => !data.recent.includes(k));
      while (ready.length) {
        const [kind] = ready.splice(Math.floor(rnd() * ready.length), 1);
        const event = RANDOM[kind](ctx);
        if (!event) continue;
        data.recent = [kind, ...data.recent].slice(0, EVENTS.memory);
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
