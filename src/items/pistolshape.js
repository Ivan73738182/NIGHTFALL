// Пистолет: объёмные детали с фасками и «нарисованным» светом в цветах вершин.
// Один меш на весь пистолет. Чистые числа, без Three.js.
// Система сборки — shapebuilder.js.
// Система координат предмета: ствол смотрит в −Z, рукоять внизу у +Z.

import { createShape } from './shapebuilder.js';

const STEEL = 0x9aa3b0;
const DARK = 0x363b44;
const BLACK = 0x16181c;
const WOOD = 0x8a5430;
const LIGHT = 0xd9dde3;
const DOT = 0xff5a3c;

const rect = (z0, z1, y0, y1) => [[z0, y0], [z1, y0], [z1, y1], [z0, y1]];

/** outline — контур сбоку [z, y]; half — полуширина; bevel — фаска; x — смещение вбок. */
const PIECES = [
  // Затвор и рамка.
  { color: STEEL, half: 0.022, bevel: 0.006, outline: [[-0.146, 0.074], [0.053, 0.074], [0.056, 0.106], [0.045, 0.119], [-0.136, 0.119], [-0.146, 0.108]] },
  { color: DARK, half: 0.019, bevel: 0.004, outline: [[-0.138, 0.056], [-0.06, 0.049], [0.022, 0.047], [0.064, 0.062], [0.056, 0.074], [-0.138, 0.074]] },
  // Рукоять и деревянные накладки.
  { color: DARK, half: 0.018, bevel: 0.005, outline: [[0.004, 0.06], [0.022, 0.004], [0.031, -0.024], [0.074, -0.021], [0.071, -0.002], [0.052, 0.062]] },
  { color: WOOD, half: 0.0205, bevel: 0.003, outline: [[0.014, 0.05], [0.032, -0.006], [0.037, -0.015], [0.063, -0.013], [0.062, -0.001], [0.044, 0.052]] },
  { color: STEEL, half: 0.02, bevel: 0.002, outline: [[0.029, -0.032], [0.076, -0.029], [0.075, -0.021], [0.03, -0.024]] },
  // Скоба, спуск, курок.
  { color: DARK, half: 0.006, bevel: 0.0015, outline: rect(-0.048, 0.02, 0.014, 0.021) },
  { color: DARK, half: 0.006, bevel: 0.0015, outline: rect(-0.052, -0.044, 0.014, 0.052) },
  { color: LIGHT, half: 0.0035, bevel: 0.001, outline: [[-0.022, 0.028], [-0.015, 0.027], [-0.008, 0.05], [-0.018, 0.05]] },
  { color: LIGHT, half: 0.006, bevel: 0.0015, outline: [[0.052, 0.094], [0.064, 0.102], [0.072, 0.116], [0.062, 0.117]] },
  // Мушка и целик с точками.
  { color: BLACK, half: 0.0035, bevel: 0.001, outline: [[-0.137, 0.119], [-0.124, 0.119], [-0.128, 0.13], [-0.134, 0.13]] },
  { color: DOT, half: 0.0018, bevel: 0, outline: rect(-0.1242, -0.1228, 0.124, 0.128) },
  ...[-0.009, 0.009].map((x) => ({ color: BLACK, half: 0.0035, bevel: 0.001, x, outline: rect(0.036, 0.048, 0.119, 0.13) })),
  ...[-0.009, 0.009].map((x) => ({ color: LIGHT, half: 0.0015, bevel: 0, x, outline: rect(0.048, 0.0494, 0.123, 0.127) })),
  // Насечки на затворе.
  ...[0.014, 0.022, 0.03, 0.038].map((z) => ({ color: DARK, half: 0.0228, bevel: 0.0008, outline: [[z, 0.082], [z + 0.0038, 0.082], [z + 0.0068, 0.11], [z + 0.003, 0.11]] })),
  // Окно выброса гильзы, дуло, винты накладок.
  { color: BLACK, half: 0.001, bevel: 0, x: 0.022, outline: rect(-0.07, -0.028, 0.09, 0.112) },
  { color: LIGHT, half: 0.01, bevel: 0.004, outline: rect(-0.152, -0.145, 0.084, 0.104) },
  { color: BLACK, half: 0.0055, bevel: 0.0025, outline: rect(-0.1532, -0.152, 0.088, 0.1) },
  ...[[0.03, 0.036], [0.048, 0.002]].map(([z, y]) => ({ color: LIGHT, half: 0.0215, bevel: 0.001, outline: rect(z, z + 0.006, y, y + 0.006) })),
];

/** → { positions, colors }: по три вершины на треугольник, цвет уже с тенью. */
export function pistolMesh() {
  const shape = createShape();
  for (const { x = 0, ...piece } of PIECES) shape.plate({ ...piece, at: x });
  return shape.mesh();
}
