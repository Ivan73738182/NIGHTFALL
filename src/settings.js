// Настройки игры: хранятся отдельно от сохранений.
import { isColor } from './player/colors.js';
import { QUALITY, recommended } from './quality.js';

export const DEFAULTS = {
  sensitivity: 1, sfx: 0.8, music: 0.7, quality: 'high', fps: 60, showFps: false, color: 0, controls: 'touch',
};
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
    controls: raw.controls === 'desktop' ? 'desktop' : DEFAULTS.controls,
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
