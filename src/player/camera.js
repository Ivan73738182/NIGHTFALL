import { LOOK, PLAYER } from '../config.js';
import { ceilingAbove } from './collision.js';

/** Камера от первого лица: плавный поворот и высота глаз. */
export function createCameraRig(camera, boxes) {
  camera.rotation.order = 'YXZ';
  let yaw = 0;
  let pitch = 0;
  let eye = PLAYER.standEye;

  return function update(player, pos, look, dt) {
    const k = 1 - Math.exp(-LOOK.smoothing * dt);
    yaw += (look.yaw - yaw) * k;
    pitch += (look.pitch - pitch) * k;

    const target = player.crouching ? PLAYER.crouchEye : PLAYER.standEye;
    eye += (target - eye) * (1 - Math.exp(-12 * dt));
    // Глаза не должны оказаться внутри низкого потолка.
    const limit = ceilingAbove(pos, PLAYER.halfWidth, boxes) - pos.y - 0.12;

    camera.position.set(pos.x, pos.y + Math.min(eye, limit), pos.z);
    camera.rotation.set(pitch, yaw, 0);
  };
}
