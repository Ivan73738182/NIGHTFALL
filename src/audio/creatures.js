// Когда звучат шаги и голоса монстров и игроков. Только расчёт: играет ambience.js.
// Всё считается по тому, где существа на самом деле, поэтому одинаково у хоста и у гостя.

const STRIDE = { monster: 1.5, ram: 1.1, player: 1.5 };
const HEARD = { monster: 45, ram: 45, player: 26 }; // дальше не слышно
const ANGRY = ['chase', 'hunt', 'attack', 'search', 'raid'];
const RAM_ANGRY = ['alert', 'charge'];
const CALM_AFTER = 8; // секунд монстр ещё рычит, потеряв цель
const JUMP = 3;       // метров за кадр — это переход, а не шаг

export function createCreatures(random = Math.random) {
  const walkers = new Map(); // id → { x, z, walked, heat, wait }

  function walker(id, pos) {
    let w = walkers.get(id);
    if (!w) {
      w = { x: pos.x, z: pos.z, walked: 0, heat: 0, wait: 2 + random() * 4, speed: 0 };
      walkers.set(id, w);
    }
    return w;
  }

  /** Прошёл ли кто-то ещё один шаг. */
  function stepped(w, pos, dt, stride) {
    const moved = Math.hypot(pos.x - w.x, pos.z - w.z);
    w.x = pos.x;
    w.z = pos.z;
    if (moved > JUMP || dt <= 0) {
      w.walked = 0;
      return false;
    }
    w.speed += (moved / dt - w.speed) * Math.min(1, dt * 8);
    w.walked += moved;
    if (w.walked < stride) return false;
    w.walked %= stride;
    return true;
  }

  const away = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

  return {
    reset() {
      walkers.clear();
    },
    /**
     * world: { ear, monster: { pos, state }, ram: { pos, state }, players: [{ id, pos, crouching, self }] }.
     * Возвращает [{ kind, id, pos, level, self }].
     */
    update(dt, { ear, monster, ram, players = [] }) {
      const events = [];
      const push = (kind, id, pos, level, self = false) =>
        events.push({ kind, id, pos: { x: pos.x, y: pos.y, z: pos.z }, level, self });

      for (const [id, beast, angry] of [['monster', monster, ANGRY], ['ram', ram, RAM_ANGRY]]) {
        if (!beast || beast.state === 'away') {
          walkers.delete(id);
          continue;
        }
        const w = walker(id, beast.pos);
        // Злость нарастает сразу, а уходит постепенно.
        w.heat = angry.includes(beast.state) ? 1 : Math.max(0, w.heat - dt / CALM_AFTER);
        const near = away(ear, beast.pos) < HEARD[id];
        if (stepped(w, beast.pos, dt, STRIDE[id]) && near) {
          push(id === 'ram' ? 'hoof' : 'heavy', id, beast.pos, 0.55 + w.heat * 0.45);
        }
        if ((w.wait -= dt) <= 0) {
          w.wait = w.heat > 0.05 ? 2 + (1 - w.heat) * 4 + random() * 2 : 9 + random() * 9;
          const voice = id === 'ram' ? 'snort' : w.heat > 0.05 ? 'growl' : 'breath';
          if (near) push(voice, id, beast.pos, 0.4 + w.heat * 0.6);
        }
      }

      const seen = new Set();
      for (const p of players) {
        const id = `p:${p.id}`;
        seen.add(id);
        const w = walker(id, p.pos);
        const running = w.speed > 4;
        if (!stepped(w, p.pos, dt, running ? STRIDE.player * 1.15 : STRIDE.player)) continue;
        if (away(ear, p.pos) > HEARD.player) continue;
        push('foot', p.id, p.pos, p.crouching ? 0.25 : running ? 1 : 0.6, Boolean(p.self));
      }
      for (const id of walkers.keys()) if (id.startsWith('p:') && !seen.has(id)) walkers.delete(id);
      return events;
    },
  };
}
