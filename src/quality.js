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
    pixelRatio: 1.1, antialias: true, shadows: 1024, grass: 0.55, bushes: 1, treeDetail: 18, plantRange: 24, lamps: 3, streetLights: 1,
    friendLights: 2, far: 52, fogMin: 0.032, mist: 13, clouds: 9, rain: 300, liteModels: false, adaptive: true,
    litter: true,
  },
  high: {
    name: 'Высокое', hint: 'Всё включено: чёткие тени, густая трава, все лампы, дальний лес',
    pixelRatio: 1.5, antialias: true, shadows: 2048, grass: 1, bushes: 1, treeDetail: 26, plantRange: 34, lamps: 5, streetLights: 2,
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

const MIN_SCALE = 0.6;
const BAD_IN_A_ROW = 4;
const GOOD_IN_A_ROW = 30; // 15 секунд ровной игры

/**
 * Если кадры долго не успевают, картинка рисуется чуть менее чётко; когда снова
 * ровно — чёткость возвращается. sample(fps, target) вызывается дважды в секунду.
 */
export function createAutoScale() {
  let scale = 1;
  let bad = 0;
  let good = 0;
  let need = GOOD_IN_A_ROW;
  let raised = false;
  const step = (d) => Math.max(MIN_SCALE, Math.min(1, Math.round((scale + d) * 10) / 10));
  return {
    reset() {
      scale = 1;
      bad = 0;
      good = 0;
      need = GOOD_IN_A_ROW;
      raised = false;
      return scale;
    },
    sample(fps, target) {
      bad = fps < target * 0.9 ? bad + 1 : 0;
      good = fps >= target * 0.96 ? good + 1 : 0;
      if (bad >= BAD_IN_A_ROW) {
        bad = 0;
        // Подняли чёткость и снова тормозим — в следующий раз ждём вдвое дольше.
        if (raised) need *= 2;
        raised = false;
        scale = step(-0.1);
      } else if (good >= need && scale < 1) {
        good = 0;
        raised = true;
        scale = step(0.1);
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
