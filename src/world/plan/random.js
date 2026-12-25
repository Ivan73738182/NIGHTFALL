/** Генератор с зерном: лес одинаков при каждом запуске (важно и для LAN). */
export function createRandom(seed) {
  let a = seed >>> 0;
  return (min = 0, max = 1) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return min + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (max - min);
  };
}
