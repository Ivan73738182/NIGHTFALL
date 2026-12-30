// Зрение и слух монстра.
import { PLAYER } from '../config.js';
import { MONSTER } from './config.js';
import { inSafeZone } from './nav.js';

function crosses(a, b, box) {
  let t0 = 0;
  let t1 = 1;
  for (const k of ['x', 'y', 'z']) {
    const d = b[k] - a[k];
    if (Math.abs(d) < 1e-9) {
      if (a[k] <= box.min[k] || a[k] >= box.max[k]) return false;
      continue;
    }
    const u = (box.min[k] - a[k]) / d;
    const v = (box.max[k] - a[k]) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}

/** Не перекрыт ли отрезок a–b чем-то непрозрачным (стекло прозрачно). */
export function lineOfSight(a, b, boxes) {
  return !boxes.some((box) => box.material !== 'glass' && crosses(a, b, box));
}

/** Стена или закрытая дверь: высокая и широкая преграда. */
const isBarrier = (b) => b.max.y - b.min.y >= 1.5 &&
  Math.max(b.max.x - b.min.x, b.max.z - b.min.z) >= 0.9;

/** Во сколько раз тише звук доходит из from в to (1 — без преград). */
export function muffle(from, to, boxes) {
  const a = { x: from.x, y: from.y + 1.1, z: from.z };
  const b = { x: to.x, y: to.y + 1.6, z: to.z };
  let factor = from.y < -1 ? MONSTER.floorMuffle : 1;
  for (const box of boxes) if (isBarrier(box) && crosses(a, b, box)) factor *= MONSTER.wallMuffle;
  return Math.max(0.12, factor);
}

/** Слышен ли звук с радиусом radius из точки source. */
export const hears = (listener, source, radius, boxes) => {
  const d = Math.hypot(source.x - listener.x, source.z - listener.z);
  return d < radius && d < radius * muffle(source, listener, boxes);
};

/**
 * target: { pos, vel, crouching, noise?, light?, downed? }, lamps — горит ли свет в доме.
 * indoors: игрок в доме — увидеть можно только через окно или открытую дверь.
 * inside: монстр сам в тёмном доме, окна ему не нужны.
 */
export function sense(monster, target, boxes, lamps = false, inside = false) {
  const result = { seen: false, heard: false, indoors: false, distance: Infinity };
  if (target.downed) return result; // лежачего монстр оставляет
  result.indoors = !inside && inSafeZone(target.pos.x, target.pos.z);
  const dx = target.pos.x - monster.pos.x;
  const dz = target.pos.z - monster.pos.z;
  const distance = Math.hypot(dx, dz);
  result.distance = distance;

  const speed = Math.hypot(target.vel.x, target.vel.z);
  let noise = target.noise;
  if (noise === undefined) {
    noise = target.crouching || speed <= 1 ? 0 : speed > PLAYER.walkSpeed + 0.5 ? MONSTER.hearRun : MONSTER.hearWalk;
  }
  result.heard = noise > 0 && hears(monster.pos, target.pos, noise, boxes);

  let range = target.crouching ? MONSTER.crouchViewDistance : MONSTER.viewDistance;
  if (result.indoors) {
    const lit = lamps || target.light;
    range = Math.min(lit ? MONSTER.litWindowDistance : MONSTER.windowViewDistance, lit ? Infinity : range);
  } else if (target.light) range = MONSTER.lightViewDistance;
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
