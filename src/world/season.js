// Времена года: какой сезон сейчас и как он красит мир. Без Three.js.
// Лето — прежний вид игры. Сезон выбирается при запуске и у каждого телефона свой:
// это только картинка и звуки, на правила игры и LAN он не влияет.

export const SEASONS = {
  winter: {
    name: 'Зима',
    ground: { color: 0xc6d1e0, amount: 0.9 },
    path: { color: 0xb2bccb, amount: 0.45 },
    water: { color: 0xa9c6da, emissive: 0x0c1620, opacity: 0.96 },
    sky: 0xb2c0ce,
    roof: 0xd3dde9,
    weather: { rain: 'Снегопад', storm: 'Метель' },
  },
  spring: {
    name: 'Весна',
    ground: { color: 0x5f8c3a, amount: 0.35 },
    water: { color: 0x3f7488, emissive: 0x0a1c28, opacity: 0.8 },
    sky: 0x8fb2cc,
  },
  summer: { name: 'Лето' },
  autumn: {
    name: 'Осень',
    ground: { color: 0x8e6a2c, amount: 0.48 },
    water: { color: 0x42606a, emissive: 0x0a161c, opacity: 0.84 },
    sky: 0x9ea2a2,
  },
};

export const SEASON_IDS = Object.keys(SEASONS);

/** Сезон по настоящему календарю телефона: декабрь–февраль — зима и так далее. */
export function calendarSeason(date = new Date()) {
  return ['winter', 'spring', 'summer', 'autumn'][Math.floor(((date.getMonth() + 1) % 12) / 3)];
}

/** settings: { seasonMode: 'calendar' | 'custom', season }. */
export function resolveSeason({ seasonMode, season }, date = new Date()) {
  return seasonMode === 'custom' && SEASONS[season] ? season : calendarSeason(date);
}

let current = 'summer';
/** Вызывается один раз при запуске, до постройки мира. */
export function setSeason(id) {
  current = SEASONS[id] ? id : 'summer';
}
export const seasonId = () => current;
export const season = () => SEASONS[current];
export const snowy = () => current === 'winter';

const TREES = new Set(['oak', 'oldOak', 'birch', 'crooked', 'bush', 'thicket']); // сбрасывают листву
const EVERGREEN = new Set(['spruceTall', 'spruceSmall', 'pine']);
const GRASS = new Set(['grass', 'tallGrass', 'dryGrass', 'fern', 'flowers']);

const SNOW = [0.87, 0.91, 0.97];
const FROST_GRASS = [0.74, 0.73, 0.66];
const AUTUMN = {
  oak: [0.76, 0.47, 0.16], oldOak: [0.63, 0.32, 0.14], birch: [0.88, 0.70, 0.18], crooked: [0.66, 0.54, 0.16],
  bush: [0.68, 0.33, 0.15], thicket: [0.55, 0.36, 0.18],
  grass: [0.70, 0.60, 0.30], tallGrass: [0.73, 0.60, 0.28], dryGrass: [0.76, 0.62, 0.32], fern: [0.68, 0.43, 0.16],
  flowers: [0.62, 0.55, 0.30],
};
const BLOSSOM = [0.95, 0.76, 0.83];
const FRESH = [0.55, 0.76, 0.30];

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const light = (c) => c[0] * 0.3 + c[1] * 0.55 + c[2] * 0.15;

/** Чего в этот сезон нет вовсе: листьев на голых деревьях, грибов и цветов под снегом. */
export function plantHidden(id, kind, layer) {
  if (id !== 'winter') return false;
  if (kind === 'mushroom' || kind === 'litter') return true;
  if (kind === 'flowers') return layer === 'solid';
  return layer === 'leaves' && TREES.has(kind);
}

/** Цвет вершины растения (доли 0…1, как на экране). up — насколько грань смотрит вверх (ny). */
export function plantColor(id, kind, layer, color, up = 0) {
  if (id === 'summer' || !SEASONS[id]) return color;
  const foliage = layer === 'leaves' || layer === 'crown';
  if (id === 'winter') {
    if (GRASS.has(kind)) return mix(color, FROST_GRASS, 0.72);
    const lying = Math.max(0, Math.min(1, (up + 0.1) / 0.8)); // сверху снег лежит, снизу нет
    if (foliage) return mix(color, SNOW, TREES.has(kind) ? 0.84 : 0.1 + lying * 0.78);
    return mix(color, SNOW, lying * (layer === 'wood' ? 0.6 : 0.88));
  }
  if (id === 'autumn') {
    if (AUTUMN[kind] && (foliage || GRASS.has(kind))) {
      // Рисунок света и тени модели сохраняется, меняется только краска.
      const shade = Math.max(0.5, Math.min(1.35, light(color) / 0.45));
      return AUTUMN[kind].map((v) => Math.min(1, v * shade));
    }
    return foliage && EVERGREEN.has(kind) ? [color[0] * 0.97, color[1] * 0.9, color[2] * 0.84] : color;
  }
  // Весна.
  const shade = Math.max(0.7, Math.min(1.15, light(color) / 0.45));
  if (foliage && kind === 'crooked') return mix(color, BLOSSOM.map((v) => Math.min(1, v * shade)), 0.85);
  if (foliage && TREES.has(kind)) return mix(color, FRESH.map((v) => v * shade), 0.45);
  if (GRASS.has(kind) && layer === 'leaves') return mix(color, FRESH.map((v) => v * shade), 0.45);
  return color;
}

/** Цвет клетки карты мира [r, g, b] 0…255 с поправкой на сезон. */
export function mapTint(rgb, id = current) {
  const g = SEASONS[id]?.ground;
  if (!g) return rgb;
  const target = [(g.color >> 16) & 255, (g.color >> 8) & 255, g.color & 255];
  return mix(rgb, target, g.amount * 0.85);
}
