// Сборка предмета из объёмных деталей с «нарисованным» светом в цветах вершин.
// Чистые числа, без Three.js. Предмет смотрит носом в −Z, y — вверх.

const linear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const LIGHT_DIR = [0.45, 0.82, 0.36];

/** Сдвигает контур внутрь на d: там начинается плоская боковая грань. */
export function inset(outline, d) {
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

export function createShape() {
  const positions = [];
  const colors = [];

  /** Треугольник наружу от centre. glow — светится сам, без тени. */
  function triangle(a, b, c, color, centre, glow = false) {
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
    const shade = glow ? 1 : 0.52 + 0.55 * lit;
    const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255].map((k) => linear(Math.min(1, (k / 255) * shade)));
    for (const point of [a, b, c]) {
      positions.push(...point);
      colors.push(...rgb);
    }
  }

  return {
    /**
     * Плоская деталь с фасками. outline — контур [z, поперёк]; half — полутолщина.
     * flat = false: контур стоит вертикально (z, y), true: лежит (z, x),
     * upright = true: стоит лицом к камере (x, y), толщина по z.
     * at — смещение по толщине, lift — высота лежащей детали.
     */
    plate({ outline, half, bevel = 0, color, at = 0, flat = false, upright = false, lift = 0, glow }) {
      const n = outline.length;
      const inner = inset(outline, bevel);
      const point = upright ? ([x, y], t) => [x, y, t] : ([z, w], t) => (flat ? [w, lift + t, z] : [t, w, z]);
      const centre = point([outline.reduce((s, p) => s + p[0], 0) / n, outline.reduce((s, p) => s + p[1], 0) / n], at);
      const ring = (points, t) => points.map((p) => point(p, at + t));
      const rings = [ring(inner, -half), ring(outline, -half + bevel), ring(outline, half - bevel), ring(inner, half)];
      for (let r = 0; r < 3; r++) {
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          triangle(rings[r][i], rings[r][j], rings[r + 1][j], color, centre, glow);
          triangle(rings[r][i], rings[r + 1][j], rings[r + 1][i], color, centre, glow);
        }
      }
      for (const cap of [rings[0], rings[3]]) {
        for (let i = 1; i < n - 1; i++) triangle(cap[0], cap[i], cap[i + 1], color, centre, glow);
      }
    },
    /**
     * Тело вращения вдоль отрезка from → to. profile: [[доля пути 0…1, радиус, цвет], …] —
     * цвет пояса берётся у его начала. paint(грань, пояс, цвет) может его поменять.
     */
    rod({ from, to, profile, sides = 12, paint, glow }) {
      const axis = to.map((v, i) => v - from[i]);
      const length = Math.hypot(...axis);
      const d = axis.map((v) => v / length);
      const help = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      let u = cross(d, help);
      u = u.map((v) => v / Math.hypot(...u));
      const v = cross(d, u);
      const centreAt = (t) => from.map((c, i) => c + axis[i] * t);
      const ring = ([t, r]) => {
        const c = centreAt(t);
        return Array.from({ length: sides }, (_, i) => {
          const a = ((i + 0.5) / sides) * Math.PI * 2;
          return c.map((value, k) => value + (u[k] * Math.cos(a) + v[k] * Math.sin(a)) * r);
        });
      };
      const rings = profile.map(ring);
      for (let r = 0; r < rings.length - 1; r++) {
        const [t0, r0, color] = profile[r];
        const [t1, r1] = profile[r + 1];
        const flat = Math.abs(t1 - t0) < 1e-6; // уступ: наружу смотрит торец
        // Точка «внутри», от которой грань должна быть отвёрнута.
        const inside = flat ? centreAt(r1 < r0 ? t0 - 0.05 : t0 + 0.05) : centreAt((t0 + t1) / 2);
        for (let i = 0; i < sides; i++) {
          const j = (i + 1) % sides;
          const c = paint ? paint(i, r, color) : color;
          triangle(rings[r][i], rings[r][j], rings[r + 1][j], c, inside, glow);
          triangle(rings[r][i], rings[r + 1][j], rings[r + 1][i], c, inside, glow);
        }
      }
      for (const [end, inward] of [[0, 0.05], [profile.length - 1, -0.05]]) {
        const [t, r, color] = profile[end];
        if (r < 1e-5) continue;
        const middle = centreAt(t);
        for (let i = 0; i < sides; i++) {
          triangle(middle, rings[end][i], rings[end][(i + 1) % sides], color, centreAt(t + inward), glow);
        }
      }
    },
    mesh: () => ({ positions: new Float32Array(positions), colors: new Float32Array(colors) }),
  };
}
