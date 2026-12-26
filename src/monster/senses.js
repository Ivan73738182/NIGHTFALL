// Зрение и слух монстра.
import { PLAYER } from '../config.js';
import { MONSTER } from './config.js';
import { inSafeZone } from './nav.js';

/** Не перекрыт ли отрезок a–b какой-нибудь коробкой. */
export function lineOfSight(a, b, boxes) {
  for (const box of boxes) {
    let t0 = 0;
    let t1 = 1;
    let hit = true;
    for (const k of ['x', 'y', 'z']) {
      const d = b[k] - a[k];
      if (Math.abs(d) < 1e-9) {
        if (a[k] <= box.min[k] || a[k] >= box.max[k]) { hit = false; break; }
        continue;
      }
      const u = (box.min[k] - a[k]) / d;
      const v = (box.max[k] - a[k]) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
      if (t0 >= t1) { hit = false; break; }
    }
    if (hit) return false;
  }
  return true;
}

export function sense(monster, target, boxes) {
  const result = { seen: false, heard: false, distance: Infinity };
  // Дом — укрытие; лежачего монстр оставляет.
  if (target.downed || inSafeZone(target.pos.x, target.pos.z)) return result;
  const dx = target.pos.x - monster.pos.x;
  const dz = target.pos.z - monster.pos.z;
  const distance = Math.hypot(dx, dz);
  result.distance = distance;

  const speed = Math.hypot(target.vel.x, target.vel.z);
  if (target.noise !== undefined) {
    result.heard = distance < target.noise;
  } else if (!target.crouching) {
    result.heard = (speed > PLAYER.walkSpeed + 0.5 && distance < MONSTER.hearRun) ||
      (speed > 1 && distance < MONSTER.hearWalk);
  }

  const range = target.crouching ? MONSTER.crouchViewDistance : MONSTER.viewDistance;
  const close = target.crouching ? MONSTER.crouchSenseDistance : MONSTER.senseDistance;
  if (distance > range) return result;
  let angle = Math.atan2(dx, dz) - monster.yaw;
  angle = Math.atan2(Math.sin(angle), Math.cos(angle));
  if (distance > close && Math.abs(angle) > MONSTER.viewAngle / 2) return result;

  const eyes = { x: monster.pos.x, y: monster.pos.y + MONSTER.eye, z: monster.pos.z };
  const head = {
    x: target.pos.x,
    y: target.pos.y + (target.crouching ? PLAYER.crouchEye : PLAYER.standEye),
    z: target.pos.z,
  };
  result.seen = lineOfSight(eyes, head, boxes);
  return result;
}
