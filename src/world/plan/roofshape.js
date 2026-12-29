// Двускатная крыша с фронтонами: треугольники в мировых координатах. Без Three.js.
import { turn } from './sites.js';

/** roof: { w, d, y, rise, missing } — missing: у какого ската выломана середина (±1). */
export function roofShape(building, roof) {
  const { w, d, y, rise, missing = 0 } = roof;
  const position = [];
  const uv = [];
  const hx = w / 2 + 0.35;
  const hz = d / 2 + 0.45;
  const point = ([x, h, z]) => {
    const [dx, dz] = turn(building.rot, x, z);
    return [building.x + dx, building.y + h, building.z + dz];
  };
  const tri = (a, b, c) => {
    for (const p of [a, b, c]) {
      position.push(...point(p));
      uv.push((p[0] + p[2]) / 2, p[1] / 2 + p[2] / 2);
    }
  };
  const quad = (a, b, c, e) => {
    tri(a, b, c);
    tri(a, c, e);
  };
  const eave = y - (rise * 0.45) / (d / 2);
  for (const side of [1, -1]) {
    // Скат из полос: в выломанной не хватает нижней половины.
    const strips = 6;
    for (let i = 0; i < strips; i++) {
      const a = -hx + (2 * hx * i) / strips;
      const b = -hx + (2 * hx * (i + 1)) / strips;
      const torn = missing === side && (i === 2 || i === 3);
      const low = torn ? [(y + rise + eave) / 2, (side * hz) / 2] : [eave, side * hz];
      quad([a, low[0], low[1]], [b, low[0], low[1]], [b, y + rise, 0], [a, y + rise, 0]);
    }
  }
  for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) tri([x, y, d / 2], [x, y + rise, 0], [x, y, -d / 2]);
  return { position, uv };
}
