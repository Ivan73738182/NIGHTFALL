// Куда пришёлся удар. Без Three.js.
import { MONSTER } from '../monster/config.js';
import { lineOfSight } from '../monster/senses.js';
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
