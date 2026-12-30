// Куда пришёлся удар. Без Three.js.
import { MONSTER } from '../monster/config.js';
import { lineOfSight } from '../monster/senses.js';
import { inSafeZone } from '../monster/nav.js';
import { PLAYER } from '../config.js';

/**
 * 'monster' | 'wall' | null — что достаёт удар из положения body по взгляду yaw.
 * monster — { pos, state }, boxes(a, b) — преграды между точками.
 */
export function strikeHit(body, yaw, reach, monster, boxes) {
  const eye = { x: body.pos.x, y: body.pos.y + (body.crouching ? PLAYER.crouchEye : PLAYER.standEye) - 0.3, z: body.pos.z };
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  if (monster.state !== 'away' && Math.abs(monster.pos.y - body.pos.y) < 1.4) {
    const dx = monster.pos.x - body.pos.x;
    const dz = monster.pos.z - body.pos.z;
    const d = Math.hypot(dx, dz);
    const facing = d > 0.01 ? (dx * fx + dz * fz) / d : 1;
    const chest = { x: monster.pos.x, y: monster.pos.y + 1.2, z: monster.pos.z };
    if (d <= reach + MONSTER.radius && facing > 0.6 && lineOfSight(eye, chest, boxes(eye, chest))) return 'monster';
  }
  const tip = { x: eye.x + fx * reach * 0.8, y: eye.y, z: eye.z + fz * reach * 0.8 };
  return lineOfSight(eye, tip, boxes(eye, tip)) ? null : 'wall';
}

/**
 * Выстрел по взгляду: 'monster' или null. Палец на экране не мышь, поэтому мишень чуть шире тела.
 * boxes(a, b) — преграды, groundAt — высота земли (холм тоже закрывает).
 */
export function shotHit(body, yaw, pitch, range, monster, boxes, groundAt) {
  if (monster.state === 'away') return null;
  const eye = { x: body.pos.x, y: body.pos.y + (body.crouching ? PLAYER.crouchEye : PLAYER.standEye), z: body.pos.z };
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const dx = monster.pos.x - eye.x;
  const dz = monster.pos.z - eye.z;
  const along = dx * fx + dz * fz;
  if (along <= 0 || along > range || Math.abs(dx * fz - dz * fx) > MONSTER.radius + 0.2) return null;
  const height = eye.y + Math.tan(pitch) * along - monster.pos.y;
  if (height < -0.1 || height > MONSTER.height + 0.3) return null;
  const spot = { x: monster.pos.x, y: monster.pos.y + Math.max(0.3, Math.min(height, MONSTER.eye)), z: monster.pos.z };
  if (!lineOfSight(eye, spot, boxes(eye, spot))) return null;
  for (let d = 2; d < along; d += 2) {
    const k = d / along;
    const x = eye.x + (spot.x - eye.x) * k;
    const z = eye.z + (spot.z - eye.z) * k;
    if (!inSafeZone(x, z) && eye.y + (spot.y - eye.y) * k < groundAt(x, z)) return null;
  }
  return 'monster';
}
