import { PLAYER } from '../config.js';
import { isFree, moveAxis } from './collision.js';

export function createPlayer(spawn = { x: 0, y: 0, z: 0 }) {
  return {
    pos: { ...spawn },
    vel: { x: 0, y: 0, z: 0 },
    onGround: true,
    crouching: false,
  };
}

export const playerHeight = (p) => (p.crouching ? PLAYER.crouchHeight : PLAYER.standHeight);

function approach(value, target, step) {
  return value < target ? Math.min(value + step, target) : Math.max(value - step, target);
}

/**
 * Один тик симуляции. cmd — простой объект, его позже можно слать по сети:
 * { moveX: -1..1, moveY: -1..1 (вперёд +), yaw, run, crouch, jump }
 */
export function stepPlayer(p, cmd, dt, boxes) {
  const half = PLAYER.halfWidth;

  if (cmd.crouch) p.crouching = true;
  else if (p.crouching && isFree(p.pos, half, PLAYER.standHeight, boxes)) p.crouching = false;

  let { moveX, moveY } = cmd;
  const len = Math.hypot(moveX, moveY);
  if (len > 1) {
    moveX /= len;
    moveY /= len;
  }

  const speed = p.crouching ? PLAYER.crouchSpeed : cmd.run ? PLAYER.runSpeed : PLAYER.walkSpeed;
  const sin = Math.sin(cmd.yaw);
  const cos = Math.cos(cmd.yaw);
  const tx = (moveX * cos - moveY * sin) * speed;
  const tz = (-moveX * sin - moveY * cos) * speed;

  const moving = len > 0;
  // В воздухе без ввода сохраняем инерцию прыжка.
  const rate = p.onGround ? (moving ? PLAYER.accel : PLAYER.decel) : moving ? PLAYER.airAccel : 0;
  p.vel.x = approach(p.vel.x, tx, rate * dt);
  p.vel.z = approach(p.vel.z, tz, rate * dt);

  if (cmd.jump && p.onGround && !p.crouching) {
    p.vel.y = PLAYER.jumpSpeed;
    p.onGround = false;
  }
  p.vel.y = Math.max(p.vel.y - PLAYER.gravity * dt, -PLAYER.maxFallSpeed);

  const height = playerHeight(p);
  if (moveAxis(p.pos, 'x', p.vel.x * dt, half, height, boxes)) p.vel.x = 0;
  if (moveAxis(p.pos, 'z', p.vel.z * dt, half, height, boxes)) p.vel.z = 0;

  const falling = p.vel.y <= 0;
  const hitY = moveAxis(p.pos, 'y', p.vel.y * dt, half, height, boxes);
  p.onGround = hitY && falling;
  if (hitY) p.vel.y = 0;
  return p;
}
