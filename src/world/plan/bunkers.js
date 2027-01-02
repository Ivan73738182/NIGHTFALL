// Тайные бункеры и подвалы. Комнаты стоят далеко за краем карты (x > 700): в них попадают
// только через люк, монстр туда не доберётся. Без Three.js.
import { box } from '../../player/collision.js';
import { trunksIn } from '../flora/plan.js';
import { buildingBoxes } from './buildings.js';
import { decorBoxes } from './decor.js';
import { waterAt } from './geography.js';
import { roadAt } from './roads.js';
import { siteAt, SITES } from './sites.js';
import { groundHeight, PADS } from './terrain.js';

export const ROOM = { w: 9, d: 7, h: 2.7 };
const AWAY = 800; // комнаты по x
export const inBunker = (x) => x > 700;
export const HATCH_REACH = 1.3;

/** building — люк в полу этого здания; иначе прячется на местности около x, z. */
const LIST = [
  { id: 'forest', kind: 'bunker', name: 'Лесной бункер', x: -165, z: -45, bench: true },
  { id: 'hills', kind: 'bunker', name: 'Бункер в холмах', x: -188, z: -214 },
  { id: 'waste', kind: 'bunker', name: 'Армейский бункер', x: 205, z: -112 },
  { id: 'house2', kind: 'cellar', name: 'Подвал старого дома', building: 'house2' },
  { id: 'barn', kind: 'cellar', name: 'Погреб в амбаре', building: 'barn' },
  { id: 'cabin1', kind: 'cellar', name: 'Погреб в хижине', building: 'cabin1' },
];

const blocked = (x, y, z, r) => [
  ...buildingBoxes(x - r, z - r, x + r, z + r), ...decorBoxes(x - r, z - r, x + r, z + r), ...trunksIn(x - r, z - r, x + r, z + r),
].some((b) => b.min.x < x + r && b.max.x > x - r && b.min.z < z + r && b.max.z > z - r && b.min.y < y + 1.7 && b.max.y > y + 0.12);

/** Ближайшее к центру свободное место по расширяющимся кольцам. */
function search(cx, cz, reach, fits) {
  for (let r = 0; r <= reach; r += 0.35) {
    const n = Math.max(1, Math.round(r * 9));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const spot = fits(cx + Math.cos(a) * r, cz + Math.sin(a) * r);
      if (spot) return spot;
    }
  }
  return null;
}

function hatchFor(def) {
  if (def.building) {
    const site = SITES.find((s) => s.id === def.building);
    const y = PADS.get(site.id) + 0.05;
    return search(site.x, site.z, Math.min(site.hw, site.hd) - 0.9, (x, z) => (!blocked(x, y, z, 0.75) ? { x, y, z } : null));
  }
  return search(def.x, def.z, 14, (x, z) => {
    const y = groundHeight(x, z);
    const open = waterAt(x, z).distance > 3 && roadAt(x, z).edge > 3 && siteAt(x, z).distance > 3 && !blocked(x, y, z, 1.1);
    return open ? { x, y, z } : null;
  });
}

/** Обстановка комнаты: x, z — от середины, y — от пола. solid — упираемся. */
function furnish(def) {
  const { w, d, h } = ROOM;
  const parts = [];
  const solids = [];
  const containers = [];
  const put = (color, x, y, z, sx, sy, sz, solid = false) => {
    parts.push({ color, x, y, z, w: sx, h: sy, d: sz });
    if (solid) solids.push({ x, y, z, w: sx, h: sy, d: sz });
  };
  const bunker = def.kind === 'bunker';
  const wall = bunker ? 0x6d736c : 0x7a5f45;
  const floor = bunker ? 0x474b46 : 0x4d3a28;
  const trim = bunker ? 0x8a7b34 : 0x5a4330;

  put(floor, 0, -0.1, 0, w, 0.2, d);
  put(bunker ? 0x50554f : 0x4a382a, 0, h + 0.1, 0, w, 0.2, d, true);
  for (const s of [-1, 1]) {
    put(wall, s * (w / 2 + 0.1), h / 2, 0, 0.2, h, d, true);
    put(wall, 0, h / 2, s * (d / 2 + 0.1), w, h, 0.2, true);
    // Балки под потолком и кант внизу стен.
    put(trim, s * 1.7, h - 0.07, 0, 0.16, 0.14, d);
    put(trim, s * (w / 2 - 0.015), 0.09, 0, 0.03, 0.18, d);
    put(trim, 0, 0.09, s * (d / 2 - 0.015), w, 0.18, 0.03);
  }
  // Лестница к люку.
  for (const x of [-0.28, 0.28]) put(0x9aa0a8, x, h / 2, -d / 2 + 0.12, 0.06, h, 0.06);
  for (let i = 1; i < 8; i++) put(0x9aa0a8, 0, i * 0.33, -d / 2 + 0.12, 0.56, 0.045, 0.045);
  put(0x14161a, 0, h - 0.005, -d / 2 + 0.55, 0.9, 0.01, 0.9);

  const stash = (name, x, y, z, sx, sy, sz) => containers.push({ name, x, y, z, w: sx, h: sy, d: sz });
  // Стеллаж с припасами у дальней стены.
  for (const x of [-2.35, -0.75]) put(0x3c4046, x, 0.95, d / 2 - 0.32, 0.07, 1.9, 0.5);
  for (const y of [0.35, 0.95, 1.55]) {
    put(0x8b6a44, -1.55, y, d / 2 - 0.32, 1.66, 0.06, 0.52);
    [0xa33a34, 0x4e6b34, 0xc2a14a, 0x3f6f8c].forEach((color, i) => {
      put(color, -2.1 + i * 0.37, y + 0.16, d / 2 - 0.34, 0.24, 0.26 - (i % 2) * 0.07, 0.24);
    });
  }
  stash('стеллаж', -1.55, 0, d / 2 - 0.32, 1.66, 1.9, 0.52);
  // Шкаф и ящик.
  put(bunker ? 0x55604a : 0x6e4f33, w / 2 - 0.35, 0.95, 0.9, 0.62, 1.9, 1.05);
  put(0x22262c, w / 2 - 0.665, 0.95, 0.9, 0.02, 1.75, 0.03);
  for (const z of [0.78, 1.02]) put(0xc9ced6, w / 2 - 0.675, 1, z, 0.03, 0.16, 0.035);
  stash('шкаф', w / 2 - 0.35, 0, 0.9, 0.62, 1.9, 1.05);
  put(0x566b34, 1.7, 0.28, d / 2 - 0.45, 0.9, 0.56, 0.7);
  for (const y of [0.1, 0.46]) put(0x2f3b1e, 1.7, y, d / 2 - 0.45, 0.93, 0.05, 0.73);
  put(0xd8c27a, 1.7, 0.3, d / 2 - 0.808, 0.22, 0.14, 0.012);
  stash('ящик', 1.7, 0, d / 2 - 0.45, 0.9, 0.56, 0.7);
  // Койка.
  put(0x33373d, -w / 2 + 0.55, 0.22, -0.9, 0.95, 0.12, 2.1, true);
  put(0x7b3f45, -w / 2 + 0.55, 0.35, -0.75, 0.9, 0.14, 1.7);
  put(0xd9d2c0, -w / 2 + 0.55, 0.38, -1.75, 0.7, 0.14, 0.34);
  // Стол (в лесном бункере это верстак) и бочки.
  put(0x8b6a44, w / 2 - 0.55, 0.88, -1.7, 0.85, 0.09, 1.9);
  for (const dx of [-0.34, 0.34]) for (const dz of [-0.85, 0.85]) put(0x3c4046, w / 2 - 0.55 + dx, 0.42, -1.7 + dz, 0.07, 0.84, 0.07);
  solids.push({ x: w / 2 - 0.55, y: 0.47, z: -1.7, w: 0.85, h: 0.93, d: 1.9 });
  put(0xb8c1cc, w / 2 - 0.6, 0.96, -1.3, 0.3, 0.05, 0.08);
  put(0xc9353b, w / 2 - 0.45, 1.0, -2.1, 0.18, 0.16, 0.18);
  for (const z of [1.9, 2.65]) {
    put(bunker ? 0x8a4a28 : 0x6e4f33, -w / 2 + 0.45, 0.46, z, 0.6, 0.92, 0.6, true);
    for (const y of [0.2, 0.72]) put(0x33373d, -w / 2 + 0.45, y, z, 0.63, 0.06, 0.63);
  }
  // Труба по стене и лампы.
  put(0x8a4a28, 0, h - 0.35, d / 2 - 0.09, w - 0.4, 0.1, 0.1);
  const lamps = [[-2, h - 0.12, 0.2], [2.2, h - 0.12, -0.4]];
  for (const [x, y, z] of lamps) {
    put(0x2a2e36, x, y + 0.06, z, 0.56, 0.07, 0.3);
    parts.push({ color: bunker ? 0xfff1c4 : 0xffd394, x, y, z, w: 0.44, h: 0.06, d: 0.2, glow: true });
  }
  return { parts, solids, containers, lamps };
}

function place(def, i) {
  const origin = { x: AWAY, y: 0, z: -90 + i * 30 };
  const room = furnish(def);
  const collider = (s) => box(origin.x + s.x, s.y - s.h / 2, origin.z + s.z, s.w, s.h, s.d);
  return {
    ...def,
    origin,
    hatch: hatchFor(def),
    parts: room.parts,
    lamps: room.lamps,
    boxes: [...room.solids, ...room.containers].map(collider),
    containers: room.containers.map((c, n) => ({
      id: `bk:${def.id}:${n}`, name: c.name, table: def.kind,
      box: box(origin.x + c.x, 0, origin.z + c.z, c.w, c.h, c.d),
    })),
    bench: def.bench ? box(origin.x + ROOM.w / 2 - 0.55, 0, origin.z - 1.7, 0.85, 0.93, 1.9) : null,
    /** Где оказываешься внизу и где стоит лестница. */
    entry: { x: origin.x, y: 0.012, z: origin.z - ROOM.d / 2 + 1.1 },
    ladder: { x: origin.x, y: 0, z: origin.z - ROOM.d / 2 + 0.35 },
  };
}

export const BUNKERS = LIST.map(place);

const near = (a, b) => Math.abs(a.y - b.y) < 1.2 && Math.hypot(a.x - b.x, a.z - b.z) < HATCH_REACH;
export const hatchNear = (pos) => BUNKERS.find((b) => near(pos, b.hatch)) ?? null;
export const ladderNear = (pos) => BUNKERS.find((b) => near(pos, b.ladder)) ?? null;
export const roomAt = (pos) => (inBunker(pos.x) ? BUNKERS.find((b) => Math.abs(pos.z - b.origin.z) < ROOM.d) ?? null : null);
/** Где это на карте: сидящий под землёй отмечен у своего люка. */
export const mapPoint = (pos) => roomAt(pos)?.hatch ?? pos;
