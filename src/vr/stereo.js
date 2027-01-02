// Расчёт стереокартинки для очков со смартфоном. Без Three.js.
// Две параллельные камеры разнесены на межзрачковое расстояние; картинки каждого глаза
// ставятся напротив линз. Гироскоп и датчики не используются нигде.

export const VR_FOV = 84; // по вертикали: близко к тому, что видно через линзы
export const AIM_FOV = 66;

/** pixels — доля разрешения, shadowsEvery — раз в сколько кадров пересчитывать тени. */
export const VR_QUALITY = {
  low: { name: 'Низкое', pixels: 0.65, shadowsEvery: 4 },
  medium: { name: 'Среднее', pixels: 0.85, shadowsEvery: 2 },
  high: { name: 'Высокое', pixels: 1, shadowsEvery: 1 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * width, height — экран в точках CSS. options: { scale, spread, lift }:
 * scale — размер картинки (0.6…1.2), spread — раздвинуть картинки от середины (доля ширины),
 * lift — поднять (доля высоты). Возвращает по глазу: half — половина экрана (за неё не
 * выходим), view — куда рисуется картинка. Начало координат — левый нижний угол.
 */
export function eyeLayout(width, height, { scale = 1, spread = 0, lift = 0 } = {}) {
  const half = Math.floor(width / 2);
  const w = Math.round(half * clamp(scale, 0.6, 1.2));
  const h = Math.round(height * clamp(scale, 0.6, 1.2));
  return [-1, 1].map((side) => {
    const left = side < 0 ? 0 : half;
    const centre = left + half / 2 + side * clamp(spread, -0.08, 0.08) * width;
    return {
      side,
      half: { x: left, y: 0, w: half, h: height },
      view: { x: Math.round(centre - w / 2), y: Math.round(height / 2 - h / 2 + clamp(lift, -0.2, 0.2) * height), w, h },
    };
  });
}

/** Положение глаза: середина головы, сдвинутая по её «вправо». ipd — в миллиметрах. */
export function eyePosition(head, right, side, ipd) {
  const d = (side * clamp(ipd, 50, 75)) / 2000;
  return { x: head.x + right.x * d, y: head.y + right.y * d, z: head.z + right.z * d };
}

/**
 * Где на плоскости интерфейса нарисовать метку, видимую на экране в долях (x, y) при угле
 * обзора fov. Плоскость size { w, h } стоит в distance метрах перед глазами. Ответ — в долях
 * плоскости, прижатый к её краям.
 */
export function planePoint(x, y, fov, aspect, size, distance) {
  const tan = Math.tan((fov * Math.PI) / 360);
  const u = 0.5 + ((x - 0.5) * 2 * tan * aspect * distance) / size.w;
  const v = 0.5 + ((y - 0.5) * 2 * tan * distance) / size.h;
  return { x: clamp(u, 0.05, 0.95), y: clamp(v, 0.06, 0.94) };
}
