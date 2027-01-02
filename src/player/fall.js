// Куда ложится упавший: тело не должно оказаться в стене или мебели.
// yaw — куда смотрел; голова ложится назад, в сторону (sin yaw, cos yaw).
const TURNS = [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.1, -2.1, 2.6, -2.6, Math.PI];
const LENGTH = 1.8;
const SIDE = 0.22;

const inside = (x, y, z, b) => x > b.min.x && x < b.max.x && y > b.min.y && y < b.max.y && z > b.min.z && z < b.max.z;

/** Сколько метров тела помещается в эту сторону. */
function room(pos, yaw, boxes) {
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  for (let d = 0.1; d <= LENGTH + 1e-6; d += 0.08) {
    for (const side of [-SIDE, 0, SIDE]) {
      const x = pos.x + dx * d + dz * side;
      const z = pos.z + dz * d - dx * side;
      if (boxes.some((b) => inside(x, pos.y + 0.3, z, b))) return d - 0.08;
    }
  }
  return LENGTH;
}

/** between(a, b) — преграды между точками. Возвращает угол, под которым лечь. */
export function fallYaw(pos, yaw, between) {
  let best = yaw;
  let most = -1;
  for (const turn of TURNS) {
    const end = { x: pos.x + Math.sin(yaw + turn) * LENGTH, y: pos.y, z: pos.z + Math.cos(yaw + turn) * LENGTH };
    const free = room(pos, yaw + turn, between(pos, end));
    if (free >= LENGTH) return yaw + turn;
    if (free > most) {
      most = free;
      best = yaw + turn;
    }
  }
  return best;
}
