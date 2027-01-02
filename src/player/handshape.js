// Рука от первого лица: такой же куб, как руки персонажей, — чёрная плитка, светлые рёбра
// и полоса цвета игрока. Смотрит вперёд в −Z, предмет держит в точке (0, 0, 0).
// Чистые числа, без Three.js.

const SIZE = 0.056; // толщина руки
const FROM = -0.034; // кулак
const TO = 0.29; // плечо, уходит за край экрана
const BAND = [0.05, 0.08]; // где полоса
const TILE = 0.0135;

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function mesh() {
  const positions = [];
  const colors = [];
  /** Четырёхугольник по кругу; rgb — три доли 0…1 в обычном (sRGB) виде. */
  const quad = (a, b, c, d, rgb) => {
    const shade = rgb.map(linear);
    for (const p of [a, b, c, a, c, d]) {
      positions.push(...p);
      colors.push(...shade);
    }
  };
  return { quad, done: () => ({ positions: new Float32Array(positions), colors: new Float32Array(colors) }) };
}

const hex = (c, k = 1) => [(c >> 16) & 255, (c >> 8) & 255, c & 255].map((v) => Math.min(1, (v / 255) * k));
const TILES = [0x17181d, 0x1d1f25, 0x14151a, 0x22242a];
const EDGE = 0x8b919c;

/** Боковые грани: нормаль, «вдоль ширины» и яркость, как будто свет сверху. */
const SIDES = [
  { n: [0, 1], u: [1, 0], light: 1.25 }, { n: [-1, 0], u: [0, 1], light: 1 },
  { n: [1, 0], u: [0, -1], light: 0.85 }, { n: [0, -1], u: [-1, 0], light: 0.6 },
];

/** Точка на боковой грани: side — грань, s — поперёк (−0.5…0.5), z — вдоль, out — над гранью. */
const on = (side, s, z, out = 0) => [
  side.n[0] * (SIZE / 2 + out) + side.u[0] * s * SIZE,
  side.n[1] * (SIZE / 2 + out) + side.u[1] * s * SIZE,
  z,
];

const patch = (m, side, s0, s1, z0, z1, rgb, out) => m.quad(on(side, s0, z0, out), on(side, s1, z0, out), on(side, s1, z1, out), on(side, s0, z1, out), rgb);

/** { body, band }: band — белый с тенями, цвет игрока задаёт материал. */
export function handMesh() {
  const body = mesh();
  const band = mesh();
  const across = Math.round(SIZE / TILE);
  const along = Math.round((TO - FROM) / TILE);
  SIDES.forEach((side, f) => {
    for (let i = 0; i < across; i++) {
      for (let j = 0; j < along; j++) {
        const tone = TILES[(i * 5 + j * 3 + f * 7 + ((i * j) % 3)) % TILES.length];
        patch(body, side, i / across - 0.5, (i + 1) / across - 0.5,
          FROM + ((TO - FROM) * j) / along, FROM + ((TO - FROM) * (j + 1)) / along, hex(tone, side.light));
      }
    }
    // Рёбра вдоль и ободок кулака.
    for (const s of [-0.5, 0.46]) patch(body, side, s, s + 0.04, FROM, TO, hex(EDGE, side.light * 0.8), 0.0004);
    patch(body, side, -0.5, 0.5, FROM, FROM + 0.0022, hex(EDGE, side.light * 0.8), 0.0005);
    // Полоса чуть выступает над плиткой.
    for (let i = 0; i < across; i++) {
      const tone = (i + f) % 2 ? 0.9 : 1;
      patch(band, side, i / across - 0.5, (i + 1) / across - 0.5, BAND[0], BAND[1], hex(0xffffff, tone * Math.min(1, side.light)), 0.0009);
    }
  });
  // Торец кулака и плеча.
  const h = SIZE / 2;
  for (const [z, light] of [[FROM, 0.9], [TO, 0.6]]) {
    for (let i = 0; i < across; i++) {
      for (let j = 0; j < across; j++) {
        const x = (k) => -h + (SIZE * k) / across;
        body.quad([x(i), x(j), z], [x(i + 1), x(j), z], [x(i + 1), x(j + 1), z], [x(i), x(j + 1), z], hex(TILES[(i * 3 + j * 5) % TILES.length], light));
      }
    }
  }
  return { body: body.done(), band: band.done() };
}
