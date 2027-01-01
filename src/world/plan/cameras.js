// Камеры наблюдения и компьютер. Чистые числа.
// yaw — куда смотрит камера (как у камеры игрока: 0 — в −Z), pitch < 0 — вниз.

const cam = (id, name, x, y, z, yaw, pitch, sweep, outside = false) =>
  ({ id, name, x, y, z, yaw, pitch, sweep, outside });

export const CAMERAS = [
  cam('porch', 'Крыльцо', -3.4, 2.45, -7.65, -2.55, -0.38, 0.7, true),
  cam('yard', 'Двор и костёр', -8.3, 2.7, -7.7, -2.46, -0.46, 0.6, true),
  cam('garage', 'Гараж и машина', 9.05, 2.6, -9.55, -0.68, -0.4, 0.4),
  cam('left', 'Левая стена', -8.35, 2.7, -14, Math.PI / 2, -0.38, 0.9, true),
  cam('back', 'Задний двор', 0, 2.7, -20.35, 0, -0.34, 1, true),
  cam('living', 'Гостиная', -2.05, 2.55, -8.65, 0.74, -0.38, 0.4),
  cam('kitchen', 'Кухня', 2.05, 2.55, -8.65, -0.72, -0.38, 0.4),
  cam('upstairs', 'Второй этаж', 0, 5.55, -8.65, 0, -0.32, 0.25),
  cam('cellar', 'Подвал', -7.3, -0.65, -8.7, -0.7, -0.4, 0.35),
];

/** Куда повёрнута камера в момент t, если её не крутят руками. */
export const autoPan = (camera, index, t) => Math.sin(t * 0.33 + index * 1.7) * camera.sweep;
export const clampPan = (camera, pan) => Math.max(-camera.sweep, Math.min(camera.sweep, pan));

/** Точка перед объективом: оттуда и идёт картинка, корпус камеры в кадр не попадает. */
export function viewPoint(camera, yaw, out = {}) {
  const ahead = 0.2 * Math.cos(camera.pitch);
  out.x = camera.x - Math.sin(yaw) * ahead;
  out.y = camera.y + 0.2 * Math.sin(camera.pitch);
  out.z = camera.z - Math.cos(yaw) * ahead;
  return out;
}

/**
 * Насколько включено ночное видение: 0 — цветная картинка, 1 — ночная.
 * Вечером нарастает за час (20–21), на рассвете так же плавно уходит (5:30–6:30).
 */
export function nightVision(time) {
  const ramp = (v) => Math.max(0, Math.min(1, v));
  if (time >= 12) return ramp(time - 20);
  return ramp(6.5 - time);
}

/** Фильтр картинки: зелёный, но без засветки и сплошной заливки. */
export function nightFilter(level) {
  if (level <= 0) return '';
  const v = (from, to) => (from + (to - from) * level).toFixed(2);
  return `grayscale(${v(0, 1)}) sepia(${v(0, 0.75)}) hue-rotate(${Math.round(65 * level)}deg)`
    + ` saturate(${v(1, 1.35)}) brightness(${v(1, 1.08)}) contrast(${v(1, 1.08)})`;
}

/** Аккумулятор компьютера: где стоит и сколько полос. */
export const PC_BATTERY = { x: 5.7, y: 3.2, z: -8.55, bars: 5 };
export const pcBars = (charge) => Math.ceil(charge / (100 / PC_BATTERY.bars));

/** Компьютер на столе в кабинете: где сидеть, где встать, где монитор. */
export const DESK = {
  seat: { x: 6.8, y: 3.212, z: -9.78 },
  stand: { x: 6.0, y: 3.212, z: -10.1 },
  yaw: Math.PI, // лицом к монитору, в +Z
  screen: { x: 6.8, y: 4.0, z: -8.82 },
  reach: 1.4,
};

/** Можно ли сесть: рядом со стулом и на том же этаже. */
export const nearDesk = (pos) => Math.abs(pos.y - DESK.seat.y) < 1 &&
  Math.hypot(pos.x - DESK.seat.x, pos.z - DESK.seat.z) < DESK.reach;
