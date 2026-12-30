// Три уровня графики. Чистые данные и расчёты, без Three.js.

export const QUALITY = {
  low: {
    name: 'Низкое', hint: 'Для слабых телефонов (2 ГБ): без теней и сглаживания, простой свет, мало травы, ближе горизонт',
    pixelRatio: 0.7, antialias: false, shadows: 0, grass: 0.14, bushes: 0.3, treeDetail: 8, plantRange: 13, lamps: 2, streetLights: 0,
    friendLights: 1, far: 32, fogMin: 0.064, mist: 0, clouds: 0, rain: 120, liteModels: true, adaptive: true,
    litter: false,
  },
  medium: {
    name: 'Среднее', hint: 'Баланс: мягкие тени поменьше, половина травы, обычный свет',
    pixelRatio: 1.1, antialias: true, shadows: 1024, grass: 0.55, bushes: 1, treeDetail: 22, plantRange: 24, lamps: 3, streetLights: 1,
    friendLights: 2, far: 52, fogMin: 0.032, mist: 13, clouds: 9, rain: 300, liteModels: false, adaptive: true,
    litter: true,
  },
  high: {
    name: 'Высокое', hint: 'Всё включено: чёткие тени, густая трава, все лампы, дальний лес',
    pixelRatio: 1.5, antialias: true, shadows: 2048, grass: 1, bushes: 1, treeDetail: 30, plantRange: 34, lamps: 5, streetLights: 2,
    friendLights: 3, far: 70, fogMin: 0, mist: 26, clouds: 18, rain: 500, liteModels: false, adaptive: false,
    litter: true,
  },
};

/** Что выбрать при первом запуске. memory — гигабайты из navigator.deviceMemory. */
export function recommended(memory) {
  if (!Number.isFinite(memory)) return 'medium';
  if (memory <= 2) return 'low';
  return memory <= 4 ? 'medium' : 'high';
}

/** Изменения, которые видны только после перезапуска игры. */
export const needsRestart = (booted, chosen) =>
  QUALITY[booted].antialias !== QUALITY[chosen].antialias || QUALITY[booted].liteModels !== QUALITY[chosen].liteModels;

const MIN_SCALE = 0.7;
const BAD_IN_A_ROW = 4;

/**
 * Если кадры долго не успевают, картинка рисуется чуть менее чётко.
 * sample(fps, target) вызывается дважды в секунду и возвращает множитель разрешения.
 */
export function createAutoScale() {
  let scale = 1;
  let bad = 0;
  return {
    reset() {
      scale = 1;
      bad = 0;
      return scale;
    },
    sample(fps, target) {
      bad = fps < target * 0.8 ? bad + 1 : 0;
      if (bad >= BAD_IN_A_ROW) {
        bad = 0;
        scale = Math.max(MIN_SCALE, Math.round((scale - 0.1) * 10) / 10);
      }
      return scale;
    },
  };
}

/** count ближайших к камере ламп: свет есть там, где игрок, а шейдер остаётся дешёвым. */
export function nearestLamps(lamps, pos, count) {
  // Этажи разделяют перекрытия, поэтому разница по высоте «дороже».
  const far = (l) => Math.hypot(l.x - pos.x, (l.y - pos.y) * 3, l.z - pos.z);
  return count >= lamps.length ? lamps : [...lamps].sort((a, b) => far(a) - far(b)).slice(0, count);
}
