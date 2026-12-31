// Текстуры растительности рисуются пикселями: ни одного файла в APK. Без Three.js.
import { createRandom } from '../plan/random.js';

export const ATLAS = 256;
/** Четыре четверти общего листа: [u0, v0, u1, v1]. */
export const UV = {
  needles: [0, 0, 0.5, 0.5], leaves: [0.5, 0, 1, 0.5], fern: [0, 0.5, 0.5, 1], grass: [0.5, 0.5, 1, 1],
};

/** Холст из пикселей с мазками. */
function canvas(width, height) {
  const data = new Uint8Array(width * height * 4);
  const dot = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = ((y | 0) * width + (x | 0)) * 4;
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  };
  /** Линия от a к b, толщина сходит на нет. */
  const stroke = (ax, ay, bx, by, w, shade, clip) => {
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay)) * 2 + 1;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const half = Math.max(0.5, (w * (1 - t * 0.7)) / 2);
      for (let dx = -half; dx <= half; dx += 0.7) {
        for (let dy = -half; dy <= half; dy += 0.7) {
          const x = ax + (bx - ax) * t + dx;
          const y = ay + (by - ay) * t + dy;
          if (x >= clip[0] && y >= clip[1] && x < clip[2] && y < clip[3]) dot(x, y, shade, shade, shade);
        }
      }
    }
  };
  return { data, width, height, dot, stroke };
}

/**
 * Лист растительности. Яркость серая: цвет задают вершины, поэтому одна картинка
 * служит хвое, листьям, папоротнику и траве. Прозрачное отсекается по альфе.
 * v растёт вниз по массиву: «низ» картинки растения — большие v.
 */
export function foliageAtlas() {
  const c = canvas(ATLAS, ATLAS);
  const q = ATLAS / 2;
  const rnd = createRandom(52);
  // Прозрачные пиксели тоже светлые, чтобы на краях не было тёмной каймы.
  for (let i = 0; i < c.data.length; i += 4) c.data.set([190, 190, 190, 0], i);

  // Хвойная лапа: ветка вдоль, иглы в стороны.
  let clip = [0, 0, q, q];
  c.stroke(q / 2, q - 2, q / 2, 6, 5, 120, clip);
  for (let y = q - 6; y > 8; y -= 4) {
    const reach = (q * 0.46) * Math.sin(Math.PI * (0.12 + 0.82 * (y / q)));
    for (const side of [-1, 1]) {
      const shade = rnd(160, 245) | 0;
      c.stroke(q / 2, y, q / 2 + side * reach * rnd(0.75, 1.05), y - rnd(6, 16), 4, shade, clip);
      c.stroke(q / 2 + side * reach * 0.45, y - 5, q / 2 + side * reach * 0.8, y + rnd(0, 7), 3, shade - 20, clip);
    }
  }

  // Гроздь листьев: много овалов разной яркости внутри круга.
  clip = [q, 0, ATLAS, q];
  for (let n = 0; n < 190; n++) {
    const a = rnd(0, Math.PI * 2);
    const r = Math.sqrt(rnd()) * q * 0.42;
    const cx = q * 1.5 + Math.cos(a) * r;
    const cy = q / 2 + Math.sin(a) * r;
    const turn = rnd(0, Math.PI);
    const long = rnd(4, 7.5);
    const shade = rnd(150, 250) | 0;
    for (let x = -8; x <= 8; x++) {
      for (let y = -8; y <= 8; y++) {
        const u = x * Math.cos(turn) + y * Math.sin(turn);
        const v = -x * Math.sin(turn) + y * Math.cos(turn);
        if ((u / long) ** 2 + (v / (long * 0.55)) ** 2 > 1) continue;
        const px = cx + x;
        const py = cy + y;
        if (px >= clip[0] && px < clip[2] && py >= 0 && py < q) c.dot(px, py, shade - (Math.abs(v) < 0.8 ? 45 : 0), shade, shade - 10);
      }
    }
  }

  // Перо папоротника.
  clip = [0, q, q, ATLAS];
  c.stroke(q / 2, ATLAS - 2, q / 2, q + 6, 4, 150, clip);
  for (let y = ATLAS - 12; y > q + 8; y -= 8) {
    const reach = q * 0.44 * ((y - q) / q) ** 0.6;
    const shade = rnd(175, 240) | 0;
    for (const side of [-1, 1]) {
      c.stroke(q / 2, y, q / 2 + side * reach, y - reach * 0.35, 7, shade, clip);
    }
  }

  // Пучок травы: травинки из одной точки снизу.
  clip = [q, q, ATLAS, ATLAS];
  for (let n = 0; n < 26; n++) {
    const base = q * 1.5 + rnd(-q * 0.22, q * 0.22);
    const lean = rnd(-q * 0.26, q * 0.26);
    const tall = rnd(q * 0.45, q * 0.96);
    const shade = rnd(160, 250) | 0;
    const mid = base + lean * 0.35;
    c.stroke(base, ATLAS - 1, mid, ATLAS - tall * 0.6, 5, shade, clip);
    c.stroke(mid, ATLAS - tall * 0.6, base + lean, ATLAS - tall, 3, shade, clip);
  }
  return { data: c.data, width: ATLAS, height: ATLAS };
}

/** Плотная хвоя и листва для объёмных крон: без прозрачности, повторяется без швов. */
export function crownTexture(size = 128) {
  const c = canvas(size, size);
  const rnd = createRandom(31);
  for (let i = 0; i < c.data.length; i += 4) c.data.set([150, 150, 150, 255], i);
  for (let n = 0; n < 900; n++) {
    let x = rnd(0, size);
    let y = rnd(0, size);
    const a = rnd(0, Math.PI * 2);
    const shade = rnd(95, 255) | 0;
    const long = rnd(4, 10);
    for (let s = 0; s < long; s++) {
      x += Math.cos(a);
      y += Math.sin(a);
      const px = ((x % size) + size) % size;
      const py = ((y % size) + size) % size;
      c.dot(px, py, shade, shade, shade);
      c.dot((px + 1) % size, py, shade, shade, shade);
    }
  }
  return { data: c.data, width: size, height: size };
}

/** Кора: вертикальные борозды и пятна. Повторяется по кругу ствола. */
export function barkTexture(width = 64, height = 128) {
  const c = canvas(width, height);
  const rnd = createRandom(8);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const v = 200 + rnd(-28, 28) | 0;
      c.dot(x, y, v, v, v);
    }
  }
  for (let n = 0; n < 85; n++) {
    let x = rnd(0, width);
    const y = rnd(0, height);
    const length = rnd(8, 36);
    const dark = rnd(70, 135) | 0;
    for (let s = 0; s < length; s++) {
      x += rnd(-0.6, 0.6);
      const px = ((x % width) + width) % width;
      const py = (y + s) % height;
      c.dot(px, py, dark, dark, dark);
      c.dot((px + 1) % width, py, dark + 35, dark + 35, dark + 35);
      c.dot((px + 2) % width, py, 235, 235, 235);
    }
  }
  return { data: c.data, width, height };
}
