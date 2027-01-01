// Рация: короткий сигнал друзьям и метка там, куда смотрит игрок. Без Three.js.
export const RADIO = {
  here: { text: 'Ко мне', toast: 'зовёт к себе' },
  help: { text: 'Помоги', toast: 'просит помощи' },
  run: { text: 'Бежим', toast: 'кричит: бежим!' },
};
export const RADIO_PAUSE = 2;  // секунд между сигналами
export const MARK_TIME = 9;    // сколько метка висит на экране
export const MARK_RANGE = 45;  // дальше метка не ставится

/** Входит ли луч из o по направлению d в коробку; расстояние или Infinity. */
function enter(o, d, box) {
  let near = 0;
  let far = Infinity;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] <= box.min[k] || o[k] >= box.max[k]) return Infinity;
      continue;
    }
    const a = (box.min[k] - o[k]) / d[k];
    const b = (box.max[k] - o[k]) / d[k];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near >= far) return Infinity;
  }
  return near;
}

/** Точка, на которую смотрит игрок: первое препятствие или земля, но не дальше MARK_RANGE. */
export function lookPoint(eye, yaw, pitch, between, groundAt) {
  const d = { x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) };
  const at = (t) => ({ x: eye.x + d.x * t, y: eye.y + d.y * t, z: eye.z + d.z * t });
  let reach = MARK_RANGE;
  for (const box of between(eye, at(MARK_RANGE))) reach = Math.min(reach, enter(eye, d, box));
  for (let t = 0.5; t < reach; t += 0.5) {
    const p = at(t);
    if (p.y < groundAt(p.x, p.z)) {
      reach = t;
      break;
    }
  }
  return at(reach);
}

// За краем метка встаёт так, чтобы не накрывать шкалы и кнопки.
const EDGE_X = 0.62;
const EDGE_Y = 0.45;
const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v));

/**
 * Где на экране нарисовать метку. view: { x, y, z, yaw, pitch, fov (градусы, по вертикали), aspect }.
 * Возвращает x, y в долях экрана (0…1); метка за краем или за спиной прижата к краю.
 */
export function onScreen(point, view) {
  const dx = point.x - view.x;
  const dy = point.y - view.y;
  const dz = point.z - view.z;
  const side = dx * Math.cos(view.yaw) - dz * Math.sin(view.yaw);
  const ahead = -dx * Math.sin(view.yaw) - dz * Math.cos(view.yaw);
  const depth = ahead * Math.cos(view.pitch) + dy * Math.sin(view.pitch);
  const up = dy * Math.cos(view.pitch) - ahead * Math.sin(view.pitch);
  const tan = Math.tan((view.fov * Math.PI) / 360);
  let nx;
  let ny;
  if (depth > 0.1) {
    nx = side / (depth * tan * view.aspect);
    ny = up / (depth * tan);
  } else {
    nx = side < 0 ? -EDGE_X : EDGE_X;
    ny = 0;
  }
  const off = depth <= 0.1 || Math.abs(nx) > EDGE_X || Math.abs(ny) > EDGE_Y;
  return { x: (clamp(nx, EDGE_X) + 1) / 2, y: (1 - clamp(ny, EDGE_Y)) / 2, off };
}
