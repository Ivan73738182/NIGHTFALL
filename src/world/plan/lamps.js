// Уличные фонари: где стоят, какие сломаны и когда горят. Без Three.js.
import { DECOR, toWorld } from './decor.js';

const HEAD = { z: 0.72, y: 3.52 }; // плафон относительно столба

export const STREET_LAMPS = DECOR.filter((o) => o.kind === 'lamp').map((o, i) => {
  const [x, z] = toWorld(o, 0, HEAD.z);
  const home = Boolean(o.home);
  return {
    id: i, x, z, y: o.y + HEAD.y, ground: o.y, home, postX: o.x, postZ: o.z,
    // Каждый шестой давно разбит, ещё несколько барахлят. У дома — исправные.
    broken: !home && i % 6 === 2,
    flicker: !home && i % 6 === 4,
  };
});

/**
 * Горит ли фонарь сейчас (t — секунды). Домашние живут от аккумулятора,
 * остальные — от сети, которую выбивает авария.
 */
export function lampLit(lamp, home, t = 0) {
  const broken = lamp.broken && !home.data.fixedLamps?.[lamp.id];
  if (broken || home.isDay()) return false;
  if (lamp.home ? !home.powered() : home.data.outage > 0) return false;
  return !(lamp.flicker && Math.sin(t * 23 + lamp.x) + Math.sin(t * 7.3 + lamp.z) < -0.75);
}
