// Рисунок карты мира: цвет каждой клетки, дороги и дома. Только числа.
import { mapTint, season } from '../season.js';
import { waterAt, zoneAt, ZONES } from './geography.js';
import { ROAD_PATHS } from './roads.js';
import { SITES } from './sites.js';
import { groundHeight, HALF_SIZE } from './terrain.js';

export const MAP_CELL = 2; // метров в одной клетке
export const MAP_SIZE = (HALF_SIZE * 2) / MAP_CELL;
const WATER = [58, 106, 140];

/** RGBA, MAP_SIZE × MAP_SIZE: север (−z) сверху. */
export function mapPixels() {
  const out = new Uint8ClampedArray(MAP_SIZE * MAP_SIZE * 4);
  const ice = season().water?.color;
  const water = ice === undefined ? WATER : [(ice >> 16) & 255, (ice >> 8) & 255, ice & 255];
  for (let j = 0; j < MAP_SIZE; j++) {
    for (let i = 0; i < MAP_SIZE; i++) {
      const x = -HALF_SIZE + (i + 0.5) * MAP_CELL;
      const z = -HALF_SIZE + (j + 0.5) * MAP_CELL;
      let rgb = water;
      // У дома воды нет.
      if (Math.max(Math.abs(x), Math.abs(z)) < 34 || waterAt(x, z).distance >= 0) {
        const color = ZONES[zoneAt(x, z)].color;
        // Склоны: с северо-запада светлее, с другой стороны темнее.
        const yard = Math.max(Math.abs(x), Math.abs(z)) < 36; // у дома ровно
        const slope = yard ? 0 : Math.max(-1.2, Math.min(1.2, groundHeight(x + 2, z + 2) - groundHeight(x - 2, z - 2)));
        const light = 1.22 + slope * 0.28;
        rgb = mapTint([(color >> 16) & 255, (color >> 8) & 255, color & 255]).map((c) => c * light);
      }
      const at = (j * MAP_SIZE + i) * 4;
      out[at] = rgb[0];
      out[at + 1] = rgb[1];
      out[at + 2] = rgb[2];
      out[at + 3] = 255;
    }
  }
  return out;
}

export const MAP_ROADS = ROAD_PATHS.map((r) => ({ type: r.type, points: r.samples.map((s) => [s.x, s.z]) }));
export const MAP_HOUSES = [
  { x: 0, z: -12.8, hw: 8.5, hd: 7.3, home: true },
  ...SITES.map(({ x, z, hw, hd }) => ({ x, z, hw, hd })),
];
