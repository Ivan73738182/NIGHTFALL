// Настройки игры: хранятся отдельно от сохранений.
import { DEFAULT_MAP, normalizeMap } from './input/gamepad.js';
import { isColor } from './player/colors.js';
import { QUALITY, recommended } from './quality.js';
import { VR_QUALITY } from './vr/stereo.js';
import { SEASON_IDS } from './world/season.js';

export const DEFAULTS = {
  sensitivity: 1, sfx: 0.8, music: 0.7, quality: 'high', fps: 60, showFps: false, color: 0, controls: 'touch',
  // Сезон: по настоящему календарю или выбранный игроком.
  seasonMode: 'calendar', season: 'summer',
  // Звук: общая громкость, окружение, монстры (sfx — эффекты, music — музыка).
  master: 0.8, ambient: 0.7, monsters: 0.9, spatial: true,
  // Очки и геймпад.
  ipd: 63, vrScale: 1, vrSpread: 0, vrLift: 0, vrQuality: 'medium', vrSense: 1, deadZone: 0.18, padMap: DEFAULT_MAP,
};
const CONTROLS = ['touch', 'desktop', 'vr'];
export { QUALITY };
const KEY = 'nightfall.settings';
const clamp = (v, a, b, fallback) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : fallback);

/** Приводит что угодно к допустимым значениям. */
export function normalize(raw = {}) {
  return {
    sensitivity: clamp(raw.sensitivity, 0.4, 2, DEFAULTS.sensitivity),
    sfx: clamp(raw.sfx, 0, 1, DEFAULTS.sfx),
    music: clamp(raw.music, 0, 1, DEFAULTS.music),
    quality: QUALITY[raw.quality] ? raw.quality : DEFAULTS.quality,
    fps: raw.fps === 30 ? 30 : 60,
    showFps: raw.showFps === true,
    color: isColor(raw.color) ? raw.color : DEFAULTS.color,
    controls: CONTROLS.includes(raw.controls) ? raw.controls : DEFAULTS.controls,
    master: clamp(raw.master, 0, 1, DEFAULTS.master),
    // Раньше музыка и окружение были одним ползунком: переносим его значение.
    ambient: clamp(raw.ambient, 0, 1, clamp(raw.music, 0, 1, DEFAULTS.ambient)),
    monsters: clamp(raw.monsters, 0, 1, DEFAULTS.monsters),
    spatial: raw.spatial !== false,
    ipd: clamp(raw.ipd, 50, 75, DEFAULTS.ipd),
    vrScale: clamp(raw.vrScale, 0.6, 1.2, DEFAULTS.vrScale),
    vrSpread: clamp(raw.vrSpread, -0.08, 0.08, DEFAULTS.vrSpread),
    vrLift: clamp(raw.vrLift, -0.2, 0.2, DEFAULTS.vrLift),
    vrQuality: Object.hasOwn(VR_QUALITY, raw.vrQuality) ? raw.vrQuality : DEFAULTS.vrQuality,
    vrSense: clamp(raw.vrSense, 0.4, 2, DEFAULTS.vrSense),
    deadZone: clamp(raw.deadZone, 0.05, 0.4, DEFAULTS.deadZone),
    padMap: normalizeMap(raw.padMap),
    seasonMode: raw.seasonMode === 'custom' ? 'custom' : 'calendar',
    season: SEASON_IDS.includes(raw.season) ? raw.season : DEFAULTS.season,
  };
}

/** memory — память телефона в ГБ: при первом запуске по ней выбирается качество. */
export function loadSettings(storage, memory) {
  const first = memory === undefined ? {} : { quality: recommended(memory) };
  try {
    return normalize(JSON.parse(storage.getItem(KEY)) ?? first);
  } catch {
    return normalize(first);
  }
}

export function saveSettings(storage, settings) {
  try {
    storage.setItem(KEY, JSON.stringify(settings));
  } catch { /* настройки останутся до выхода */ }
}
