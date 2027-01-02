// Все предметы: один меш на предмет (припасы — в supplyshapes.js, пистолет — в pistolshape.js). В руке, на земле и в рюкзаке —
// одна и та же модель. Предмет лежит на y = 0 и смотрит носом в −Z.
import { pistolMesh } from './pistolshape.js';
import { createShape } from './shapebuilder.js';
import { SUPPLIES } from './supplyshapes.js';

const C = {
  body: 0x2c313b, grip: 0x454d5b, dark: 0x16181d, steel: 0x9ca6b4, silver: 0xdfe4ea,
  red: 0xc9353b, redDark: 0x8c1f26, lens: 0xfff4cc, glare: 0xffffff,
  wood: 0xa8733f, woodDark: 0x80522b, woodLight: 0xc48f55,
  leather: 0x4a2b1c, leatherLight: 0x6d432a, iron: 0x6a7480, rust: 0x8a4a28, rustDark: 0x5e3320,
  brass: 0xc9a24a, tape: 0x22262e, tapeBlue: 0x2f6f96,
};

/** Точки профиля по координате z: [[z, радиус, цвет]] → стержень вдоль −Z на высоте y. */
function along(shape, y, points, options = {}) {
  const from = points[0][0];
  const to = points[points.length - 1][0];
  shape.rod({
    from: [0, y, from], to: [0, y, to], ...options,
    profile: points.map(([z, r, color]) => [(z - from) / (to - from), r, color]),
  });
}

/** Чередующиеся кольца: накатка на фонарике, обмотка на рукояти. */
function rings(from, to, count, wide, narrow, a, b) {
  const step = (to - from) / count;
  const points = [];
  for (let i = 0; i < count; i++) {
    const z = from + step * i;
    const [r, color] = i % 2 ? [narrow, b] : [wide, a];
    points.push([z, r, color], [z + step, r, color]);
  }
  return points;
}

function torch() {
  const s = createShape();
  const y = 0.05;
  along(s, y, [
    // Хвостовик с накаткой.
    [0.112, 0.02, C.steel], [0.104, 0.03, C.body], [0.08, 0.03, C.steel], [0.072, 0.026, C.body],
    ...rings(0.068, -0.022, 9, 0.029, 0.0255, C.grip, C.body),
    [-0.022, 0.027, C.body], [-0.05, 0.027, C.red], [-0.062, 0.027, C.body],
    // Расширение к голове и безель.
    [-0.078, 0.027, C.body], [-0.105, 0.047, C.grip], [-0.118, 0.047, C.dark], [-0.124, 0.047, C.grip],
    [-0.14, 0.049, C.silver], [-0.158, 0.05, C.silver], [-0.166, 0.046, C.steel],
  ], { sides: 16 });
  // Зубцы на кромке.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const x = Math.cos(a) * 0.043;
    const h = y + Math.sin(a) * 0.043;
    s.rod({ from: [x, h, -0.165], to: [x, h, -0.176], profile: [[0, 0.007, C.silver], [1, 0.003, C.silver]], sides: 4 });
  }
  // Отражатель и стекло.
  s.rod({ from: [0, y, -0.165], to: [0, y, -0.169], profile: [[0, 0.04, C.silver], [1, 0.037, C.silver]], sides: 16, glow: true });
  s.rod({ from: [0, y, -0.169], to: [0, y, -0.1715], profile: [[0, 0.029, C.lens], [1, 0.022, C.lens]], sides: 16, glow: true });
  s.rod({ from: [0, y, -0.1715], to: [0, y, -0.173], profile: [[0, 0.01, C.glare], [1, 0.007, C.glare]], sides: 10, glow: true });
  // Кнопка, клипса и петля ремешка.
  s.plate({ outline: [[-0.046, 0.074], [-0.02, 0.074], [-0.023, 0.086], [-0.043, 0.086]], half: 0.009, bevel: 0.003, color: C.red });
  s.plate({ outline: [[-0.012, 0.079], [0.076, 0.083], [0.076, 0.089], [-0.012, 0.085]], half: 0.006, bevel: 0.002, color: C.steel });
  s.plate({ outline: [[0.064, 0.076], [0.076, 0.076], [0.076, 0.085], [0.064, 0.085]], half: 0.006, bevel: 0.001, color: C.steel });
  for (const [x, z0, z1] of [[-0.012, 0.11, 0.135], [0.012, 0.11, 0.135]]) {
    s.rod({ from: [x, y, z0], to: [x, y, z1], profile: [[0, 0.004, C.redDark], [1, 0.004, C.redDark]], sides: 6 });
  }
  s.rod({ from: [-0.015, y, 0.135], to: [0.015, y, 0.135], profile: [[0, 0.0045, C.redDark], [1, 0.0045, C.redDark]], sides: 6 });
  return s.mesh();
}

/** Гвоздь: шляпка не нужна, торчит остриё. */
function nail(s, from, dir, length) {
  const to = from.map((v, i) => v + dir[i] * length);
  s.rod({ from, to, profile: [[0, 0.0075, C.iron], [0.6, 0.0055, C.silver], [1, 0, C.silver]], sides: 5 });
}

function club() {
  const s = createShape();
  const y = 0.056;
  const grain = [C.wood, C.wood, C.woodDark, C.wood, C.woodLight, C.wood, C.woodDark, C.wood, C.woodLight, C.wood];
  // Рукоять с кожаной обмоткой и навершием.
  along(s, y, [
    [0.2, 0.016, C.woodDark], [0.19, 0.031, C.woodDark], [0.172, 0.029, C.woodDark], [0.166, 0.022, C.leather],
    ...rings(0.162, 0.05, 9, 0.0265, 0.023, C.leather, C.leatherLight),
    [0.046, 0.022, C.wood],
  ], { sides: 10 });
  // Бита расширяется к концу; волокна — разным цветом граней.
  along(s, y, [
    [0.048, 0.022, C.wood], [-0.03, 0.028, C.wood], [-0.12, 0.044, C.wood], [-0.19, 0.054, C.wood],
    [-0.232, 0.052, C.wood], [-0.25, 0.036, C.woodLight],
  ], { sides: 10, paint: (i) => grain[i % grain.length] });
  // Железные обручи и гвозди.
  for (const [z, r] of [[-0.118, 0.0465], [-0.214, 0.056]]) {
    along(s, y, [[z + 0.008, r, C.iron], [z, r + 0.003, C.iron], [z - 0.008, r, C.iron]], { sides: 10 });
  }
  for (const [z, angle] of [[-0.15, 0.6], [-0.16, 2.6], [-0.17, 4.5], [-0.192, 1.6], [-0.196, 3.6], [-0.188, 5.6]]) {
    const dir = [Math.cos(angle), Math.sin(angle), 0];
    nail(s, [dir[0] * 0.044, y + dir[1] * 0.044, z], dir, 0.042);
  }
  return s.mesh();
}

function pipe() {
  const s = createShape();
  const y = 0.035;
  const worn = (i, r, color) => (color === C.steel && (i * 7 + r * 5) % 11 < 3 ? (r % 2 ? C.rustDark : C.rust) : color);
  // Обмотка на хвате.
  along(s, y, [
    [0.205, 0.028, C.iron], [0.185, 0.028, C.iron], [0.182, 0.021, C.tape],
    ...rings(0.178, 0.06, 11, 0.0262, 0.0232, C.tape, C.tapeBlue),
    [0.056, 0.021, C.steel],
  ], { sides: 12 });
  // Труба с потёками ржавчины.
  along(s, y, [
    [0.056, 0.022, C.steel], [0, 0.022, C.steel], [-0.06, 0.022, C.steel], [-0.12, 0.022, C.steel],
    [-0.17, 0.022, C.steel], [-0.22, 0.022, C.steel],
  ], { sides: 12, paint: worn });
  // Муфта, колено и отвод с гайкой — тяжёлый конец.
  along(s, y, [[-0.214, 0.034, C.iron], [-0.224, 0.037, C.silver], [-0.232, 0.032, C.iron], [-0.27, 0.032, C.iron], [-0.282, 0.022, C.rust]], { sides: 8 });
  s.rod({ from: [0, y, -0.251], to: [0, y + 0.075, -0.251], profile: [[0, 0.025, C.iron], [0.55, 0.022, C.steel], [1, 0.022, C.steel]], sides: 10, paint: worn });
  s.rod({ from: [0, y + 0.068, -0.251], to: [0, y + 0.092, -0.251], profile: [[0, 0.03, C.brass], [1, 0.03, C.brass]], sides: 6 });
  s.rod({ from: [0, y + 0.092, -0.251], to: [0, y + 0.108, -0.251], profile: [[0, 0.019, C.steel], [0.4, 0.017, C.rust], [1, 0.019, C.steel]], sides: 10 });
  s.rod({ from: [0, y, -0.251], to: [0.055, y, -0.251], profile: [[0, 0.014, C.iron], [1, 0.012, C.iron]], sides: 8 });
  s.rod({ from: [0.05, y, -0.251], to: [0.064, y, -0.251], profile: [[0, 0.024, C.red], [1, 0.024, C.red]], sides: 6 });
  return s.mesh();
}

/** Пожарный топор: лежит плашмя, лезвие в +x. */
function axe() {
  const s = createShape();
  const y = 0.028;
  const handle = (outline, color, half = 0.015) => s.plate({ outline, half, bevel: 0.007, color, flat: true, lift: y });
  // Изогнутое топорище с расширением на конце.
  handle([[-0.23, -0.018], [-0.08, -0.013], [0.04, -0.016], [0.12, -0.026], [0.185, -0.03], [0.186, 0.014], [0.13, 0.008], [0.04, 0.019], [-0.08, 0.019], [-0.23, 0.017]], C.wood);
  handle([[-0.16, -0.004], [0.04, -0.006], [0.04, 0.0], [-0.16, 0.002]], C.woodDark, 0.0162);
  handle([[0.07, -0.022], [0.176, -0.032], [0.18, 0.016], [0.07, 0.018]], C.tape, 0.0172);
  for (const z of [0.092, 0.118, 0.144]) handle([[z, -0.027], [z + 0.009, -0.028], [z + 0.009, 0.016], [z, 0.016]], C.red, 0.0182);
  handle([[0.18, -0.033], [0.197, -0.03], [0.198, 0.013], [0.184, 0.018]], C.iron, 0.019);
  // Красная головка, стальная кромка и клюв.
  const head = (outline, color, half, bevel) => s.plate({ outline, half, bevel, color, flat: true, lift: y });
  head([[-0.244, -0.026], [-0.18, -0.026], [-0.18, 0.026], [-0.166, 0.076], [-0.258, 0.076], [-0.244, 0.026]], C.red, 0.019, 0.006);
  head([[-0.166, 0.072], [-0.15, 0.108], [-0.185, 0.122], [-0.24, 0.122], [-0.274, 0.108], [-0.258, 0.072]], C.silver, 0.011, 0.009);
  head([[-0.162, 0.07], [-0.26, 0.07], [-0.258, 0.08], [-0.166, 0.08]], C.redDark, 0.0195, 0.002);
  head([[-0.236, -0.024], [-0.188, -0.024], [-0.208, -0.098]], C.redDark, 0.012, 0.005);
  // Клин и заклёпки.
  head([[-0.224, -0.012], [-0.198, -0.012], [-0.198, 0.012], [-0.224, 0.012]], C.iron, 0.021, 0.003);
  head([[-0.214, 0.04], [-0.204, 0.05], [-0.214, 0.06], [-0.224, 0.05]], C.silver, 0.021, 0.002);
  return s.mesh();
}

const BUILD = { torch, club, pipe, axe, pistol: pistolMesh, ...SUPPLIES };
const cache = new Map();

export const hasToolShape = (kind) => Object.hasOwn(BUILD, kind);

export function toolMesh(kind) {
  if (!cache.has(kind)) cache.set(kind, BUILD[kind]());
  return cache.get(kind);
}
