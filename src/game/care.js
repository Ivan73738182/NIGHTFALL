// Аптечка действует не мгновенно: перевязка и подъём занимают время и прерываются.
export const CARE = {
  revive: 6, // секунд поднимать друга
  heal: 3,   // секунд перевязывать себя
  slack: 0.6, // на сколько метров можно переступить
};

/** Начать: kind — 'revive' | 'heal', helper — кто перевязывает. */
export const startCare = (kind, helper, targetId) => ({
  kind, target: targetId, left: CARE[kind], total: CARE[kind],
  x: helper.body.pos.x, z: helper.body.pos.z, health: helper.vitals.health,
});

/** Почему пора прекратить (или null). ok — цель всё ещё подходит. */
export function interrupted(helper, ok) {
  const { care, vitals, body } = helper;
  if (vitals.state !== 'alive') return 'fell';
  if (vitals.health < care.health) return 'hit';
  if (Math.hypot(body.pos.x - care.x, body.pos.z - care.z) > CARE.slack) return 'moved';
  return ok ? null : 'gone';
}

export const progress = (care) => 1 - Math.max(0, care.left) / care.total;
