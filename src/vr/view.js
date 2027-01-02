// Две камеры — две половины экрана. Сцена одна, второй мир не создаётся.
import * as THREE from 'three';
import { eyeLayout, eyePosition, VR_QUALITY } from './stereo.js';

export function createStereoView(renderer, scene, camera) {
  const eyes = [new THREE.PerspectiveCamera(), new THREE.PerspectiveCamera()];
  let frame = 0;
  let on = false;

  /** Часть картинки глаза, не выходящая за его половину экрана. */
  const inside = (v, h) => {
    const x = Math.max(v.x, h.x);
    const y = Math.max(v.y, h.y);
    return [x, y, Math.min(v.x + v.w, h.x + h.w) - x, Math.min(v.y + v.h, h.y + h.h) - y];
  };

  return {
    /** settings: { vrScale, vrSpread, vrLift, vrQuality, ipd }. width, height — в точках CSS. */
    layout(settings, width, height) {
      return eyeLayout(width, height, { scale: settings.vrScale, spread: settings.vrSpread, lift: settings.vrLift });
    },
    render(settings, width, height) {
      on = true;
      const layout = this.layout(settings, width, height);
      const every = VR_QUALITY[settings.vrQuality].shadowsEvery;
      camera.updateMatrixWorld(true);
      const m = camera.matrixWorld.elements;
      const head = { x: m[12], y: m[13], z: m[14] };
      const right = { x: m[0], y: m[1], z: m[2] };
      // Чёрные поля вокруг картинок.
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.clear();
      renderer.setScissorTest(true);
      // Тени общие для обоих глаз: считаются не больше раза за кадр.
      renderer.shadowMap.autoUpdate = false;
      if (frame++ % every === 0) renderer.shadowMap.needsUpdate = true;
      layout.forEach(({ side, view, half }, i) => {
        const eye = eyes[i];
        const spot = eyePosition(head, right, side, settings.ipd);
        eye.position.set(spot.x, spot.y, spot.z);
        camera.getWorldQuaternion(eye.quaternion);
        eye.fov = camera.fov;
        eye.aspect = view.w / view.h;
        eye.near = camera.near;
        eye.far = camera.far;
        eye.updateProjectionMatrix();
        renderer.setViewport(view.x, view.y, view.w, view.h);
        renderer.setScissor(...inside(view, half));
        renderer.render(scene, eye);
      });
    },
    /** Вернуть обычный полный экран. */
    stop(width, height) {
      if (!on) return;
      on = false;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, width, height);
      renderer.shadowMap.autoUpdate = true;
      renderer.shadowMap.needsUpdate = true;
    },
  };
}
