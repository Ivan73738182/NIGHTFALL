// Вид машины: собирает грани из car/shape.js, крутит колёса и руль, качает кузов на подвеске.
// Оси модели: -z — вперёд, +x — вправо.
import * as THREE from 'three';
import { CAR } from '../car/car.js';
import { bodyShape, COLORS, GLOWING, STEERING, steeringShape, wheelShape, WHEEL_RADIUS, WHEELS, wiperShape } from '../car/shape.js';
import { surfaceHeight } from './plan/terrain.js';

export function createCarView(scene, lite = false) {
  const car = new THREE.Group(); // стоит на земле вместе с колёсами
  const body = new THREE.Group(); // всё, что на рессорах
  car.add(body);
  scene.add(car);

  const side = THREE.DoubleSide;
  const materials = {};
  const material = (name) => (materials[name] ??= name === 'glass'
    ? new THREE.MeshLambertMaterial({ color: COLORS.glass, transparent: true, opacity: 0.1, depthWrite: false, side })
    : GLOWING.includes(name)
      ? new THREE.MeshBasicMaterial({ color: COLORS[name], side })
      : new THREE.MeshLambertMaterial({ color: COLORS[name], side }));
  const vertex = new THREE.MeshLambertMaterial({ vertexColors: true, side });

  function mesh(positions, mat, colors) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
    if (colors) geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, mat);
  }

  /** По мешу на материал; на слабом телефоне всё непрозрачное — одним мешем. */
  function add(parent, parts) {
    const all = [];
    const tint = [];
    for (const [name, positions] of Object.entries(parts)) {
      if (!lite || name === 'glass' || GLOWING.includes(name)) {
        parent.add(mesh(positions, material(name)));
        continue;
      }
      const color = new THREE.Color(COLORS[name]);
      for (let i = 0; i < positions.length; i += 3) {
        all.push(positions[i], positions[i + 1], positions[i + 2]);
        tint.push(color.r, color.g, color.b);
      }
    }
    if (all.length) parent.add(mesh(all, vertex, tint));
  }

  add(body, bodyShape(lite));

  // Руль наклонён к водителю; руки на нём видны только тому, кто ведёт.
  const column = new THREE.Group();
  column.position.set(STEERING.x, STEERING.y, STEERING.z);
  column.rotation.x = STEERING.tilt;
  const wheel = new THREE.Group();
  const hands = new THREE.Group();
  const steering = steeringShape(lite);
  add(wheel, steering.wheel);
  add(hands, steering.hands);
  wheel.add(hands);
  column.add(wheel);
  body.add(column);

  // Дворники лежат внизу стекла и машут в дождь.
  const wipers = [-0.45, 0.25].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 1.07, -0.775);
    pivot.rotation.x = 0.4; // по наклону стекла
    const arm = new THREE.Group();
    add(arm, wiperShape());
    pivot.add(arm);
    body.add(pivot);
    return arm;
  });
  let wipe = 0;

  // Приборы рисуются на холсте и светятся сами.
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const cluster = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), new THREE.MeshBasicMaterial({ map: texture }));
  cluster.position.set(-0.42, 1.07, -0.57);
  body.add(cluster);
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
    dial(70, Math.min(1, speed / 50), '#8fc4ff', `${speed} км/ч`);
    dial(186, fuel / 100, fuel > 15 ? '#e8c84a' : '#ff5a4f', `БЕНЗИН ${fuel}%`);
    texture.needsUpdate = true;
  }
  draw(0, CAR.startFuel);

  // Колёса: передние поворачиваются, все крутятся. Геометрия одна на каждую сторону.
  const wheels = WHEELS.map(([x, z]) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_RADIUS, z);
    const spin = new THREE.Group();
    add(spin, wheelShape(Math.sign(x), lite));
    pivot.add(spin);
    car.add(pivot);
    return { pivot, spin, front: z < 0 };
  });

  // Фары: один прожектор всегда в сцене, чтобы не перекомпилировать шейдеры.
  const beam = new THREE.SpotLight(0xfff0cc, 0, 38, 0.55, 0.6, 1.2);
  beam.position.set(0, 0.8, -2.0);
  beam.target.position.set(0, 0.2, -9);
  car.add(beam, beam.target);

  // Подвеска: кузов клюёт при торможении, кренится в повороте и дрожит на ухабах.
  let speedBefore = 0;
  let pitch = 0;
  let lean = 0;
  let travelled = 0;

  return {
    /** extra: { dt, wet, drives } — время кадра, идёт ли дождь, за рулём ли этот игрок. */
    update(pos, state, { dt = 0, wet = false, drives = false } = {}) {
      car.position.set(pos.x, pos.y, pos.z);
      // Наклон по склону: высота земли у передней и задней оси, у левого и правого борта.
      const sin = Math.sin(pos.yaw);
      const cos = Math.cos(pos.yaw);
      const at = (x, z) => surfaceHeight(pos.x + cos * x + sin * z, pos.z - sin * x + cos * z);
      car.rotation.set(
        Math.atan2(at(0, -1.3) - at(0, 1.3), 2.6), pos.yaw, Math.atan2(at(0.83, 0) - at(-0.83, 0), 1.66), 'YXZ',
      );
      if (dt > 0) {
        const clamp = (v, m) => Math.max(-m, Math.min(m, v));
        const push = clamp((state.speed - speedBefore) / dt, 10);
        speedBefore = state.speed;
        const k = 1 - Math.exp(-6 * dt);
        pitch += (clamp(push * 0.004, 0.035) - pitch) * k;
        lean += (clamp(-state.steer * state.speed * 0.0042 - state.slip * 0.008, 0.045) - lean) * k;
        travelled += Math.abs(state.speed) * dt;
        body.rotation.set(pitch, 0, lean);
        body.position.y = Math.abs(state.speed) > 0.5
          ? Math.sin(travelled * 5.3) * Math.sin(travelled * 2.1) * 0.012 : 0;
      }
      wheel.rotation.z = -state.steer * 2.2;
      hands.visible = drives;
      for (const w of wheels) {
        w.spin.rotation.x = -state.roll;
        if (w.front) w.pivot.rotation.y = -state.steer * CAR.maxSteer;
      }
      const working = wet && state.seats[0] !== null;
      wipe = working ? wipe + dt * 3.4 : 0;
      for (const arm of wipers) arm.rotation.z = -1.35 + (working ? (1 - Math.cos(wipe)) * 0.95 : 0);
      beam.intensity = state.lights ? 75 : 0;
      beam.visible = !lite || state.lights;
      material('head').color.setHex(state.lights ? 0xfff3d0 : COLORS.head);
      material('tail').color.setHex(state.lights ? 0xff3028 : COLORS.tail);
      draw(Math.round(Math.abs(state.speed) * 3.6), Math.ceil(state.fuel));
    },
  };
}
