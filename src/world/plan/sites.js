// Где стоят здания большого мира. Только числа: земля под ними выравнивается в terrain.js.
import { ROAD_PATHS } from './roads.js';

/** w × d — размеры здания: w вдоль фасада, d вглубь. Фасад сам поворачивается к дороге. */
const LIST = [
  // Придорожный посёлок к востоку от дома.
  { id: 'shop', type: 'shop', x: 74, z: 16, w: 11, d: 8 },
  { id: 'house1', type: 'residential', x: 92, z: 42, w: 11, d: 9 },
  { id: 'garage1', type: 'oldGarage', x: 96, z: 55, w: 7, d: 8 },
  { id: 'cabin1', type: 'cabin', x: 92, z: 8, w: 7, d: 6 },
  // Заправка на шоссе западнее дома.
  { id: 'gas', type: 'gasStation', x: -24, z: 71, w: 14, d: 12 },
  // Заброшенная ферма.
  { id: 'barn', type: 'barn', x: 134, z: 158, w: 11, d: 14 },
  { id: 'bighouse', type: 'bigHouse', x: 176, z: 154, w: 14, d: 11 },
  { id: 'shed1', type: 'shed', x: 147, z: 194, w: 5, d: 4 },
  // Промзона на пустоши.
  { id: 'warehouse', type: 'warehouse', x: 212, z: -150, w: 14, d: 18 },
  { id: 'factory', type: 'industrial', x: 168, z: -198, w: 16, d: 13 },
  { id: 'admin', type: 'admin', x: 170, z: -160, w: 16, d: 10 },
  { id: 'pump', type: 'utility', x: 212, z: -184, w: 6, d: 5 },
  // Лес.
  { id: 'ranger', type: 'ranger', x: -140, z: -132, w: 9, d: 8 },
  { id: 'cabin2', type: 'cabin', x: -172, z: -182, w: 7, d: 6 },
  { id: 'workshop', type: 'workshop', x: -43, z: -38, w: 11, d: 9 },
  { id: 'house2', type: 'residential', x: 21, z: 181, w: 11, d: 9 },
  { id: 'shed2', type: 'shed', x: 74, z: -96, w: 5, d: 4 },
];

/** Площадки точек интереса: тоже выравниваются и расчищаются. grass — трава на них растёт. */
const PLACES = [
  { id: 'glade', type: 'glade', x: -126, z: 54, w: 14, d: 14, grass: true },
  { id: 'camp', type: 'camp', x: -98, z: -142, w: 11, d: 10, grass: true },
  { id: 'tower', type: 'tower', x: -72, z: -140, w: 8, d: 9, grass: true },
  { id: 'cemetery', type: 'cemetery', x: -38, z: 132, w: 13, d: 11, grass: true },
  { id: 'parking', type: 'parking', x: 27, z: 68, w: 16, d: 12 },
  { id: 'ruin', type: 'ruin', x: -29, z: -65, w: 9, d: 8, grass: true },
  { id: 'stop1', type: 'busStop', x: -46, z: 56, w: 5, d: 3 },
  { id: 'stop2', type: 'busStop', x: 112, z: 34.5, w: 5, d: 3 },
];

/** Направление фасада в мире для каждого из четырёх поворотов. */
const FRONTS = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** Поворот на четверти: местные (x, z) → мировые смещения. */
export const turn = (rot, x, z) => [[x, z], [z, -x], [-x, -z], [-z, x]][rot];

function facing(site) {
  let near = null;
  let best = Infinity;
  for (const road of ROAD_PATHS) {
    if (road.type === 'trail') continue;
    for (const s of road.samples) {
      const d = Math.hypot(s.x - site.x, s.z - site.z);
      if (d < best) {
        best = d;
        near = s;
      }
    }
  }
  const dx = near.x - site.x;
  const dz = near.z - site.z;
  let rot = 0;
  FRONTS.forEach(([fx, fz], i) => {
    if (fx * dx + fz * dz > FRONTS[rot][0] * dx + FRONTS[rot][1] * dz) rot = i;
  });
  return { rot, road: near };
}

const settle = (site) => {
  const { rot, road } = facing(site);
  const hw = (rot % 2 ? site.d : site.w) / 2;
  const hd = (rot % 2 ? site.w : site.d) / 2;
  return { ...site, rot, road, hw, hd };
};

/** Здания. */
export const SITES = LIST.map(settle);
/** Открытые точки интереса. */
export const SPOTS = PLACES.map(settle);
/** Все ровные участки мира. */
export const PLOTS = [...SITES, ...SPOTS];

/** Расстояние от точки до ближайшего участка (0 — внутри) и сам участок. */
export function siteAt(x, z) {
  let distance = Infinity;
  let site = null;
  for (const s of PLOTS) {
    const dx = Math.max(Math.abs(x - s.x) - s.hw, 0);
    const dz = Math.max(Math.abs(z - s.z) - s.hd, 0);
    if (dx > distance || dz > distance) continue;
    const d = Math.hypot(dx, dz);
    if (d < distance) {
      distance = d;
      site = s;
    }
  }
  return { distance, site };
}

/** Внутри ли здания: там не идёт дождь и темнее. */
export const shelterAt = (x, z) => SITES.some((s) => Math.abs(x - s.x) < s.hw - 0.1 && Math.abs(z - s.z) < s.hd - 0.1);
