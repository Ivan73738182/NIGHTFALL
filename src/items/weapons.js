// Оружие ближнего боя. Без Three.js. Цифры игровые.
// Монстра убить нельзя ничем: удар может только ненадолго сбить его с шага.
export const WEAPONS = {
  club: { dur: 12, reach: 1.5, cooldown: 0.8, stamina: 8 },
  pipe: { dur: 24, reach: 1.7, cooldown: 0.9, stamina: 10 },
  axe: { dur: 40, reach: 1.7, cooldown: 1.1, stamina: 13 },
};

/** Пистолет: mag — патронов в магазине, pack — сколько в найденной пачке. */
export const GUN = { mag: 6, pack: 4, cooldown: 0.6, reload: 1.6, range: 24, stamina: 0 };

export const gunOf = (item) => (item?.kind === 'pistol' ? GUN : null);
/** Чем можно ударить или выстрелить. */
export const armedWith = (item) => weaponOf(item) ?? gunOf(item);

export const weaponOf = (item) => (item && Object.hasOwn(WEAPONS, item.kind) ? WEAPONS[item.kind] : null);

/** Доля оставшейся прочности, 0…1. */
export const wear = (item) => (item.dur ?? WEAPONS[item.kind].dur) / WEAPONS[item.kind].dur;
