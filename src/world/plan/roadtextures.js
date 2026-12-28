// Рисунок дорог пикселями: трещины, ямы, колеи, грязь и рваные обочины с травой.
// Ширина картинки — поперёк дороги, высота — вдоль, повторяется.
import { createRandom } from './random.js';

export const WIDTH = 128;
export const HEIGHT = 256;

const STYLES = {
  asphalt: { base: [74, 76, 80], grain: 12, edge: 8, line: true, cracks: 14, holes: 2, mud: 5 },
  asphaltBroken: { base: [72, 72, 74], grain: 16, edge: 14, line: true, cracks: 48, holes: 11, mud: 14 },
  country: { base: [103, 98, 90], grain: 22, edge: 14, line: false, cracks: 18, holes: 6, mud: 14 },
  dirt: { base: [116, 92, 66], grain: 24, edge: 16, line: false, cracks: 4, holes: 5, mud: 22, ruts: true },
  trail: { base: [128, 106, 76], grain: 26, edge: 34, line: false, cracks: 0, holes: 0, mud: 8 },
};
export const ROAD_STYLES = Object.keys(STYLES);

export function roadTexture(name) {
  const style = STYLES[name];
  const rnd = createRandom(ROAD_STYLES.indexOf(name) * 31 + 7);
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  const set = (x, y, rgb, a = 255) => {
    if (x < 0 || x >= WIDTH) return;
    const i = ((((y | 0) % HEIGHT) + HEIGHT) % HEIGHT * WIDTH + (x | 0)) * 4;
    data.set([rgb[0], rgb[1], rgb[2], a], i);
  };
  const shade = (rgb, k) => rgb.map((c) => Math.max(0, Math.min(255, c * k)));
  const get = (x, y) => {
    const i = ((((y | 0) % HEIGHT) + HEIGHT) % HEIGHT * WIDTH + (x | 0)) * 4;
    return [data[i], data[i + 1], data[i + 2]];
  };
  /** Пятно с рваным краем. */
  const blot = (cx, cy, rx, ry, paint) => {
    for (let x = -rx - 2; x <= rx + 2; x++) {
      for (let y = -ry - 2; y <= ry + 2; y++) {
        if ((x / rx) ** 2 + (y / ry) ** 2 < 1 + rnd(-0.35, 0.35)) {
          const px = Math.round(cx + x);
          if (px >= 0 && px < WIDTH) set(px, Math.round(cy + y), paint(get(px, Math.round(cy + y))));
        }
      }
    }
  };

  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const n = rnd(-style.grain, style.grain);
      set(x, y, style.base.map((c) => c + n));
    }
  }
  if (style.ruts) {
    for (let y = 0; y < HEIGHT; y++) {
      for (const centre of [0.3, 0.7]) {
        const at = centre * WIDTH + Math.sin((y / HEIGHT) * Math.PI * 4 + centre * 9) * 3;
        for (let x = -9; x <= 9; x++) {
          const px = Math.round(at + x);
          // Следы протектора: косые полоски в колее.
          const tread = (y + Math.abs(x)) % 9 < 3 ? 0.86 : 1;
          set(px, y, shade(get(px, y), (0.74 + Math.abs(x) * 0.02) * tread));
        }
      }
      // Трава между колеями.
      if (rnd() < 0.5) set(Math.round(WIDTH / 2 + rnd(-9, 9)), y, [88, 102, 52]);
    }
  }
  for (let n = 0; n < style.mud; n++) {
    blot(rnd(10, WIDTH - 10), rnd(0, HEIGHT), rnd(3, 11) | 0, rnd(5, 18) | 0, (c) => shade(c, 0.82).map((v, i) => v + [9, 3, -3][i]));
  }
  if (style.line) {
    for (let y = 0; y < HEIGHT; y++) {
      if (y % 96 > 52) continue;
      for (let x = WIDTH / 2 - 2; x < WIDTH / 2 + 2; x++) if (rnd() < 0.82) set(x, y, [178, 170, 132]);
    }
  }
  for (let n = 0; n < style.cracks; n++) {
    let x = rnd(8, WIDTH - 8);
    let y = rnd(0, HEIGHT);
    let turn = rnd(0, Math.PI * 2);
    const length = rnd(10, 44);
    for (let s = 0; s < length; s++) {
      turn += rnd(-0.5, 0.5);
      x = Math.max(1, Math.min(WIDTH - 2, x + Math.cos(turn)));
      y += Math.sin(turn);
      set(Math.round(x), Math.round(y), shade(style.base, 0.45));
    }
  }
  for (let n = 0; n < style.holes; n++) {
    const x = rnd(16, WIDTH - 16);
    const y = rnd(0, HEIGHT);
    const rx = rnd(4, 10) | 0;
    const ry = rnd(4, 12) | 0;
    blot(x, y, rx + 2, ry + 2, (c) => shade(c, 1.18));
    blot(x, y, rx, ry, () => shade([98, 80, 60], rnd(0.55, 0.75)));
  }
  // Обочины: грунт, пучки травы и прозрачный рваный край.
  let ragged = [style.edge, style.edge];
  for (let y = 0; y < HEIGHT; y++) {
    ragged = ragged.map((r) => Math.max(style.edge * 0.4, Math.min(style.edge * 1.6, r + rnd(-1.6, 1.6))));
    for (const side of [0, 1]) {
      const width = Math.round(ragged[side]);
      for (let k = 0; k < width + 9; k++) {
        const x = side ? WIDTH - 1 - k : k;
        if (k < width * 0.6) set(x, y, [0, 0, 0], 0);
        else if (k < width) set(x, y, shade([104, 88, 62], rnd(0.8, 1.1)), rnd() < 0.75 ? 255 : 0);
        else if (rnd() < 0.3 - (k - width) * 0.03) set(x, y, shade([86, 104, 50], rnd(0.8, 1.25)));
      }
    }
  }
  return { data, width: WIDTH, height: HEIGHT };
}
