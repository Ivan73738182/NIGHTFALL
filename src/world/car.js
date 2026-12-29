// Вид машины: кузов, салон, руль, приборы и фары. Оси модели: -z — вперёд, +x — вправо.
import * as THREE from 'three';
import { CAR, SEATS } from '../car/car.js';
import { surfaceHeight } from './plan/terrain.js';

export function createCarView(scene, lite = false) {
  const car = new THREE.Group();
  scene.add(car);
  const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  const mats = {
    paint: lambert(0x5a1f26), dark: lambert(0x15171b), trim: lambert(0x2a2d33),
    seat: lambert(0x4a382a), chrome: lambert(0x9aa0a8), tyre: lambert(0x101113),
    glass: lambert(0x9fc0d8, { transparent: true, opacity: 0.09, depthWrite: false }),
    head: new THREE.MeshBasicMaterial({ color: 0x55534a }),
    tail: new THREE.MeshBasicMaterial({ color: 0x5a1412 }),
  };
  const unit = new THREE.BoxGeometry(1, 1, 1);
  /** Брусок: центр x, низ y, центр z, размеры. */
  const box = (mat, x, y, z, w, h, d, parent = car) => {
    const mesh = new THREE.Mesh(unit, mat);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    parent.add(mesh);
    return mesh;
  };

  // Кузов: днище, борта, капот, багажник.
  box(mats.dark, 0, 0.34, 0, 1.68, 0.16, 3.6);
  for (const side of [-1, 1]) {
    box(mats.paint, side * 0.86, 0.46, 0.3, 0.1, 0.56, 2.2);   // двери
    box(mats.chrome, side * 0.915, 0.86, 0.15, 0.02, 0.04, 0.16); // ручки
    box(mats.chrome, side * 0.915, 0.86, 0.95, 0.02, 0.04, 0.16);
    box(mats.paint, side * 1.0, 1.05, -0.78, 0.18, 0.12, 0.08); // зеркала
  }
  box(mats.paint, 0, 0.46, -1.35, 1.82, 0.5, 1.1);
  box(mats.paint, 0, 0.46, 1.62, 1.82, 0.56, 0.56);
  box(mats.chrome, 0, 0.46, -1.93, 1.5, 0.14, 0.06);
  box(mats.chrome, 0, 0.46, 1.93, 1.5, 0.14, 0.06);
  [-0.6, 0.6].forEach((x) => box(mats.head, x, 0.68, -1.91, 0.34, 0.16, 0.03));
  [-0.66, 0.66].forEach((x) => box(mats.tail, x, 0.72, 1.91, 0.3, 0.14, 0.03));

  // Стойки, крыша и стёкла.
  for (const side of [-1, 1]) {
    for (const z of [-0.72, 0.42, 1.36]) box(mats.paint, side * 0.86, 1.0, z, 0.07, 0.72, 0.07);
    box(mats.glass, side * 0.87, 1.02, 0.32, 0.015, 0.66, 2.0);
  }
  box(mats.paint, 0, 1.72, 0.32, 1.82, 0.08, 2.2);
  box(mats.glass, 0, 1.02, -0.74, 1.66, 0.68, 0.015);
  box(mats.glass, 0, 1.02, 1.37, 1.66, 0.68, 0.015);

  // Салон: сиденья и панель.
  for (const seat of SEATS) {
    box(mats.seat, seat.x, 0.5, seat.z + 0.02, 0.56, 0.14, 0.5);
    box(mats.seat, seat.x, 0.6, seat.z + 0.33, 0.56, 0.56, 0.12);
    box(mats.seat, seat.x, 1.17, seat.z + 0.35, 0.24, 0.14, 0.09);
  }
  box(mats.dark, 0, 0.8, -0.68, 1.66, 0.22, 0.24);
  box(mats.trim, -0.42, 1.0, -0.66, 0.52, 0.14, 0.1); // козырёк приборов
  box(mats.trim, 0, 0.82, -0.555, 0.26, 0.16, 0.02);  // центральная консоль

  // Руль: наклонён к водителю, вращается вокруг своей оси.
  const column = new THREE.Group();
  column.position.set(-0.42, 0.97, -0.42);
  column.rotation.x = -0.42;
  const wheel = new THREE.Group();
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.022, 8, 28), mats.dark));
  box(mats.trim, 0, -0.018, 0, 0.3, 0.036, 0.02, wheel);
  box(mats.trim, 0, -0.16, 0, 0.036, 0.15, 0.02, wheel);
  box(mats.chrome, 0, -0.035, 0.012, 0.07, 0.07, 0.012, wheel);
  column.add(wheel);
  car.add(column);

  // Приборы рисуются на холсте и светятся сами.
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), new THREE.MeshBasicMaterial({ map: texture }));
  cluster.position.set(-0.42, 1.07, -0.604);
  car.add(cluster);
  let drawn = '';

  function dial(cx, value, color, label) {
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#26303f';
    ctx.beginPath();
    ctx.arc(cx, 46, 34, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    const angle = Math.PI * (1 + value);
    ctx.beginPath();
    ctx.moveTo(cx, 46);
    ctx.lineTo(cx + Math.cos(angle) * 34, 46 + Math.sin(angle) * 34);
    ctx.stroke();
    ctx.fillStyle = '#c8d3e6';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, 61);
  }

  function draw(speed, fuel) {
    const key = `${speed}:${fuel}`;
    if (key === drawn) return;
    drawn = key;
    ctx.fillStyle = '#080b11';
    ctx.fillRect(0, 0, 256, 64);
    dial(70, Math.min(1, speed / 40), '#8fc4ff', `${speed} км/ч`);
    dial(186, fuel / 100, fuel > 15 ? '#e8c84a' : '#ff5a4f', `БЕНЗИН ${fuel}%`);
    texture.needsUpdate = true;
  }
  draw(0, CAR.startFuel);

  // Колёса: передние поворачиваются, все крутятся.
  const tyre = new THREE.CylinderGeometry(0.36, 0.36, 0.22, 16);
  tyre.rotateZ(Math.PI / 2);
  const hub = new THREE.BoxGeometry(0.235, 0.34, 0.08);
  const wheels = [[-0.86, -1.3], [0.86, -1.3], [-0.86, 1.3], [0.86, 1.3]].map(([x, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.36, z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(tyre, mats.tyre), new THREE.Mesh(hub, mats.chrome));
    pivot.add(spin);
    car.add(pivot);
    return { pivot, spin, front: z < 0 };
  });

  // Фары: один прожектор всегда в сцене, чтобы не перекомпилировать шейдеры.
  const beam = new THREE.SpotLight(0xfff0cc, 0, 34, 0.55, 0.6, 1.2);
  beam.position.set(0, 0.8, -2.0);
  beam.target.position.set(0, 0.2, -9);
  car.add(beam, beam.target);

  return {
    update(pos, state) {
      car.position.set(pos.x, pos.y, pos.z);
      // Наклон по склону: высота земли у передней и задней оси, у левого и правого борта.
      const sin = Math.sin(pos.yaw);
      const cos = Math.cos(pos.yaw);
      const at = (x, z) => surfaceHeight(pos.x + cos * x + sin * z, pos.z - sin * x + cos * z);
      car.rotation.set(
        Math.atan2(at(0, -1.3) - at(0, 1.3), 2.6), pos.yaw, Math.atan2(at(0.86, 0) - at(-0.86, 0), 1.72), 'YXZ',
      );
      wheel.rotation.z = -state.steer * 2.2;
      for (const w of wheels) {
        w.spin.rotation.x = -state.roll;
        if (w.front) w.pivot.rotation.y = -state.steer * CAR.maxSteer;
      }
      beam.intensity = state.lights ? 60 : 0;
      beam.visible = !lite || state.lights;
      mats.head.color.setHex(state.lights ? 0xfff3d0 : 0x55534a);
      mats.tail.color.setHex(state.lights ? 0xff3028 : 0x5a1412);
      draw(Math.round(Math.abs(state.speed) * 3.6), Math.ceil(state.fuel));
    },
  };
}
