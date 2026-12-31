// Рисунок пламени и свечения для костра. Чистые числа.

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** RGBA-картинка языка пламени: широкий снизу, острый и чуть извитый сверху. */
export function flamePixels(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = y / (size - 1); // 0 — низ
      const bend = Math.sin(v * 7.3) * 0.09 * v;
      const u = x / (size - 1) - 0.5 - bend;
      const width = 0.42 * Math.sin(Math.PI * Math.min(1, v * 0.78 + 0.16)) * (1 - v * 0.55);
      const body = 1 - smooth(width * 0.35, width + 0.02, Math.abs(u));
      const alpha = body * smooth(0, 0.14, v) * (1 - smooth(0.7, 1, v));
      // К сердцевине светлее: аддитивное смешивание даёт жёлто-белое ядро.
      const heat = 1 - smooth(0, width + 0.02, Math.abs(u)) * 0.45 - v * 0.3;
      data.set([255, Math.round(255 * heat), Math.round(255 * heat * heat), Math.round(255 * alpha)], (y * size + x) * 4);
    }
  }
  return data;
}

/** Мягкое круглое пятно: отсвет огня на полу и искры. */
export function glowPixels(size = 32) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x / (size - 1) - 0.5, y / (size - 1) - 0.5) * 2;
      const a = Math.max(0, 1 - d) ** 2;
      data.set([255, 255, 255, Math.round(255 * a)], (y * size + x) * 4);
    }
  }
  return data;
}

/** Языки: смещение, ширина, высота, цвет и своя скорость колыхания. */
export const TONGUES = [
  { x: 0, z: 0, width: 0.5, height: 0.78, color: 0xff5a12, speed: 7.1 },
  { x: 0.02, z: -0.2, width: 0.34, height: 0.52, color: 0xff6c14, speed: 9.3 },
  { x: -0.02, z: 0.2, width: 0.34, height: 0.56, color: 0xff7616, speed: 8.2 },
  { x: 0.07, z: -0.07, width: 0.3, height: 0.5, color: 0xffa02a, speed: 11.4 },
  { x: -0.06, z: 0.08, width: 0.28, height: 0.46, color: 0xffa82e, speed: 10.2 },
  { x: 0, z: 0, width: 0.24, height: 0.36, color: 0xffd27a, speed: 13.5 },
];
export const SPARKS = 18;

/** Где искра в момент t: взлетает, покачивается, гаснет у вершины и рождается снова. */
export function sparkAt(i, t, out = [0, 0, 0]) {
  const life = (t * (0.45 + (i % 5) * 0.09) + i * 0.618) % 1;
  out[0] = Math.sin(i * 12.9) * 0.14 + Math.sin(t * 3 + i) * 0.07 * life;
  out[1] = 0.18 + life * (0.75 + (i % 3) * 0.2);
  out[2] = Math.cos(i * 7.7) * 0.22 + Math.cos(t * 2.3 + i * 2) * 0.07 * life;
  return out;
}
