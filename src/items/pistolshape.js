// Пистолет: объёмные детали с фасками и «нарисованным» светом в цветах вершин.
// Один меш на весь пистолет. Чистые числа, без Three.js.
// Система координат предмета: ствол смотрит в −Z, рукоять внизу у +Z.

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

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const LIGHT_DIR = [0.45, 0.82, 0.36];

/** Сдвигает контур внутрь на d: там начинается плоская боковая грань. */
function inset(outline, d) {
  if (!d) return outline;
  const n = outline.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += outline[i][0] * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * outline[i][1];
  const side = Math.sign(area);
  const normal = (a, b) => {
    const dz = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dz, dy) || 1;
    return [(-dy / l) * side, (dz / l) * side];
  };
  return outline.map((p, i) => {
    const a = normal(outline[(i + n - 1) % n], p);
    const b = normal(p, outline[(i + 1) % n]);
    const k = d / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

/** → { positions, colors }: по три вершины на треугольник, цвет уже с тенью. */
export function pistolMesh() {
  const positions = [];
  const colors = [];
  for (const { outline, half, bevel, color, x = 0 } of PIECES) {
    const n = outline.length;
    const inner = inset(outline, bevel);
    const centre = [x, outline.reduce((s, p) => s + p[1], 0) / n, outline.reduce((s, p) => s + p[0], 0) / n];
    const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255].map((c) => c / 255);
    const triangle = (a, b, c) => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      let nx = u[1] * v[2] - u[2] * v[1];
      let ny = u[2] * v[0] - u[0] * v[2];
      let nz = u[0] * v[1] - u[1] * v[0];
      const l = Math.hypot(nx, ny, nz);
      if (l < 1e-12) return;
      const out = nx * ((a[0] + b[0] + c[0]) / 3 - centre[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - centre[1]) +
        nz * ((a[2] + b[2] + c[2]) / 3 - centre[2]);
      if (out < 0) {
        [b, c] = [c, b];
        nx = -nx; ny = -ny; nz = -nz;
      }
      const lit = Math.max(0, (nx * LIGHT_DIR[0] + ny * LIGHT_DIR[1] + nz * LIGHT_DIR[2]) / l);
      const shade = 0.52 + 0.55 * lit;
      for (const point of [a, b, c]) {
        positions.push(...point);
        colors.push(...rgb.map((value) => linear(Math.min(1, value * shade))));
      }
    };
    const ring = (points, at) => points.map(([z, y]) => [x + at, y, z]);
    const rings = [ring(inner, -half), ring(outline, -half + bevel), ring(outline, half - bevel), ring(inner, half)];
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        triangle(rings[r][i], rings[r][j], rings[r + 1][j]);
        triangle(rings[r][i], rings[r + 1][j], rings[r + 1][i]);
      }
    }
    for (const cap of [rings[0], rings[3]]) {
      for (let i = 1; i < n - 1; i++) triangle(cap[0], cap[i], cap[i + 1]);
    }
  }
  return { positions: new Float32Array(positions), colors: new Float32Array(colors) };
}
