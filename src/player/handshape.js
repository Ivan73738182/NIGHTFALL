// Рука от первого лица: ладонь, пальцы на рукояти, большой палец, запястье и рукав.
// Тот же сборщик, что у предметов. Рука смотрит вперёд в −Z, хват в точке (0, 0, 0).
import { createShape } from '../items/shapebuilder.js';

const SKIN = 0xc99470;
const KNUCKLE = 0xbd8764;
const NAIL = 0xe3b9a0;
const SLEEVE = 0x34465c;
const FOLD = 0x2a3a4e;
const CUFF = 0x222e3f;

/** Палец или рука: цепочка звеньев с мягкими суставами. */
function chain(s, points, radii, colors) {
  for (let i = 0; i < points.length - 1; i++) {
    const color = Array.isArray(colors) ? colors[i] : colors;
    s.rod({
      from: points[i], to: points[i + 1], sides: 8,
      profile: [[0, radii[i] * 0.92, color], [0.18, radii[i], color], [0.85, radii[i + 1], color], [1, radii[i + 1] * 0.82, color]],
    });
  }
}

const tip = (s, [x, y, z], r) => s.rod({
  from: [x, y + r * 0.7, z + 0.004], to: [x, y + r * 0.55, z - 0.006], profile: [[0, r * 0.55, NAIL], [1, r * 0.4, NAIL]], sides: 6,
});

/** gun — указательный вытянут к спуску. */
function hand(gun) {
  const s = createShape();
  // Запястье и ладонь.
  s.rod({ from: [0.004, -0.006, 0.07], to: [0.008, -0.002, 0.02], profile: [[0, 0.0235, SKIN], [0.5, 0.0225, SKIN], [1, 0.029, SKIN]], sides: 10 });
  s.plate({
    outline: [[0.028, -0.026], [0.03, 0.014], [0.006, 0.028], [-0.026, 0.026], [-0.034, -0.006], [-0.022, -0.028]],
    half: 0.012, bevel: 0.007, color: SKIN, at: 0.02,
  });
  // Четыре пальца обхватывают рукоять: от костяшки вперёд, под низ и назад.
  const fingers = [[0.014, 0.0078], [-0.002, 0.008], [-0.018, 0.0076], [-0.033, 0.0066]];
  fingers.forEach(([y, r], i) => {
    const path = gun && i === 0
      ? [[0.022, y + 0.008, -0.022], [0.019, y + 0.012, -0.05], [0.012, y + 0.012, -0.072], [0.007, y + 0.01, -0.09]]
      : [[0.023, y, -0.022], [0.008, y - 0.002, -0.042 + i * 0.002], [-0.014, y - 0.003, -0.034 + i * 0.002], [-0.02, y - 0.002, -0.012]];
    chain(s, path, [r * 1.12, r, r * 0.9, r * 0.78], [KNUCKLE, SKIN, SKIN]);
  });
  // Большой палец сверху.
  const thumb = [[0.006, 0.022, 0.016], [-0.012, 0.031, -0.002], [-0.02, 0.029, -0.022], [-0.022, 0.024, -0.038]];
  chain(s, thumb, [0.0125, 0.0105, 0.0088, 0.0072], [SKIN, KNUCKLE, SKIN]);
  tip(s, thumb[3], 0.0075);
  // Манжета и рукав со складками.
  s.rod({ from: [0.004, -0.007, 0.062], to: [0.003, -0.009, 0.083], profile: [[0, 0.029, CUFF], [0.25, 0.0325, CUFF], [1, 0.0325, CUFF]], sides: 12 });
  s.rod({
    from: [0.003, -0.009, 0.082], to: [-0.004, -0.018, 0.29], sides: 12,
    profile: [[0, 0.031, SLEEVE], [0.14, 0.035, FOLD], [0.2, 0.032, SLEEVE], [0.34, 0.037, FOLD], [0.4, 0.0345, SLEEVE], [0.75, 0.041, SLEEVE], [1, 0.045, SLEEVE]],
  });
  return s.mesh();
}

export const handMesh = (gun = false) => hand(gun);
