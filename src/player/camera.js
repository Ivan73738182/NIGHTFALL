import { LOOK, PLAYER } from '../config.js';
import { ceilingAbove } from './collision.js';

/** Камера от первого лица: плавный поворот и высота глаз. */
export function createCameraRig(camera, boxes) {
  camera.rotation.order = 'YXZ';
  let yaw = 0;
  let pitch = 0;
  let eye = PLAYER.standEye;
  let feet = null;
  let phase = 0;
  let bob = 0;

  /** После выхода из машины: не доворачивать плавно с прежнего угла. */
  function snap(look) {
    yaw = look.yaw;
    pitch = look.pitch;
    feet = null;
  }

  function update(player, pos, look, dt, down = false) {
    const k = 1 - Math.exp(-LOOK.smoothing * dt);
    yaw += (look.yaw - yaw) * k;
    pitch += (look.pitch - pitch) * k;

    const target = down ? 0.35 : player.crouching ? PLAYER.crouchEye : PLAYER.standEye;
    eye += (target - eye) * (1 - Math.exp(-(down ? 5 : 9) * dt));
    // Ступеньки сглаживаем; в прыжке камера следует за игроком точно.
    feet = feet === null || !player.onGround ? pos.y : feet + (pos.y - feet) * (1 - Math.exp(-18 * dt));

    // Глаза не должны оказаться внутри низкого потолка.
    const limit = ceilingAbove(pos, PLAYER.halfWidth, boxes) - pos.y - 0.12;

    // Лёгкое покачивание: чем быстрее шаг, тем заметнее; стоя — неподвижно.
    const speed = player.onGround && !down ? Math.hypot(player.vel.x, player.vel.z) : 0;
    const amplitude = speed < 0.3 ? 0 : speed > PLAYER.walkSpeed + 0.5 ? 0.04 : 0.016;
    bob += (amplitude - bob) * (1 - Math.exp(-8 * dt));
    phase += speed * dt * 3.6;
    const side = Math.sin(phase / 2) * bob * 0.5;

    camera.position.set(
      pos.x + Math.cos(yaw) * side,
      Math.min(feet + eye + Math.sin(phase) * bob, pos.y + limit),
      pos.z - Math.sin(yaw) * side,
    );
    camera.rotation.set(pitch, yaw, down ? 0.35 : 0);
  }

  update.snap = snap;
  return update;
}
