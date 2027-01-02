// Кубическая рука от первого лица. Пустые руки не показываются.
// Всё держится в пределах 30 см от камеры, поэтому не уходит в стены.
import * as THREE from 'three';
import { createItemModel } from '../items/models.js';
import { weaponOf } from '../items/weapons.js';

export function createHands(camera) {
  const tinted = [];
  // Свой «нарисованный» свет: прожектор фонарика не должен засвечивать руку.
  const material = (color, shade = 1) => {
    const mat = new THREE.MeshBasicMaterial();
    tinted.push({ mat, base: new THREE.Color(color).multiplyScalar(shade) });
    return mat;
  };
  // Грани разной яркости: +x, -x, +y, -y, +z, -z.
  const cube = (color) => [0.72, 0.62, 1, 0.45, 0.82, 0.7].map((s) => material(color, s));
  const box = (color, w, h, d, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), cube(color));
    mesh.position.z = z;
    return mesh;
  };

  const root = new THREE.Group();
  const arm = new THREE.Group();
  arm.add(
    box(0xc99470, 0.052, 0.052, 0.07, 0), // кисть
    box(0xc99470, 0.048, 0.048, 0.05, 0.055),
    box(0x34465c, 0.062, 0.062, 0.2, 0.17), // рукав
  );
  arm.rotation.set(0.32, 0.3, 0);
  // Пальцы на рукояти пистолета и указательный у спуска.
  const fingers = new THREE.Group();
  for (const [x, y, z, w, h, d] of [
    [-0.017, 0.004, -0.028, 0.02, 0.011, 0.03], [-0.017, -0.008, -0.025, 0.02, 0.011, 0.03],
    [-0.016, -0.02, -0.022, 0.018, 0.01, 0.028], [0.016, 0.022, -0.042, 0.008, 0.011, 0.038],
    [-0.022, 0.028, -0.012, 0.012, 0.012, 0.036],
  ]) {
    const finger = box(0xc99470, w, h, d, z);
    finger.position.set(x, y, z);
    fingers.add(finger);
  }
  fingers.visible = false;
  const holder = new THREE.Group();
  holder.position.set(-0.004, 0.012, -0.028);
  root.add(holder, arm, fingers);
  camera.add(root);

  const models = {};
  const scales = {
    torch: 0.56, medkit: 0.34, wood: 0.34, fuel: 0.3,
    branch: 0.3, planks: 0.3, metal: 0.38, plastic: 0.42, cloth: 0.36, parts: 0.4, battery: 0.6,
    club: 0.6, pipe: 0.56, axe: 0.58, pistol: 0.74, ammo: 0.45,
  };
  // Поворот в руке [x, y]: показываем предмет лицом, а не торцом.
  const poses = {
    torch: [0.12, 0.42], medkit: [0.5, -0.35], wood: [0.25, 0.75], fuel: [0.1, -0.5], branch: [0.4, 0.8],
    planks: [0.35, 0.8], metal: [0.6, -0.4], plastic: [0.15, 0], cloth: [0.55, -0.4], parts: [0.75, -0.3],
    battery: [0.25, -0.25], ammo: [0.4, -0.35],
  };
  const SWING = 0.38; // секунд на взмах
  let swinging = 0;
  let kicking = 0; // отдача
  let loading = 0; // осталось перезаряжать
  let loadTime = 1;
  // Вспышка у ствола: без света сцены, чтобы не пересобирать шейдеры.
  const flash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.035),
    new THREE.MeshBasicMaterial({ color: 0xffd27a }),
  );
  flash.position.set(0, 0.094, -0.19);
  flash.scale.set(0.8, 0.8, 1.6);
  flash.visible = false;
  let shown = null;
  let raise = 0;
  let time = 0;

  function update(item, dt, player, brightness) {
    const kind = item?.kind ?? null;
    if (kind !== shown) {
      shown = kind;
      raise = 0;
      swinging = kicking = loading = 0;
      holder.clear();
      if (kind) {
        if (!models[kind]) {
          models[kind] = createItemModel(kind, (color, painted) => {
            const mat = material(color);
            mat.vertexColors = Boolean(painted);
            return mat;
          });
          models[kind].scale.setScalar(scales[kind]);
          if (poses[kind]) models[kind].rotation.set(...poses[kind], 0);
          if (kind === 'pistol') {
            models[kind].position.set(-0.012, -0.012, -0.03);
            models[kind].rotation.y = 0.14; // чуть боком, чтобы было видно затвор
            models[kind].add(flash);
          }
          // Оружие держим за рукоять, концом вверх.
          if (weaponOf(item)) {
            models[kind].rotation.x = 0.95;
            models[kind].position.set(0, 0.045, -0.035);
          }
        }
        holder.add(models[kind]);
      }
    }
    fingers.visible = kind === 'pistol';
    root.visible = kind !== null;
    if (!kind) return;
    raise += (1 - raise) * (1 - Math.exp(-12 * dt));
    const speed = player.onGround ? Math.hypot(player.vel.x, player.vel.z) : 0;
    time += dt * (1.5 + speed * 2.2);
    const sway = 0.0015 + Math.min(speed, 5) * 0.0011;
    root.position.set(0.135 + Math.cos(time) * sway, -0.105 - (1 - raise) * 0.1 + Math.sin(time * 2) * sway, -0.235);
    // Взмах двигает только руку: камера и ходьба не меняются.
    swinging = Math.max(0, swinging - dt);
    const k = swinging ? 1 - swinging / SWING : 0;
    const wind = k && k < 0.25 ? Math.sin((k / 0.25) * Math.PI) : 0;
    const chop = k > 0.15 ? Math.sin(((k - 0.15) / 0.85) * Math.PI) : 0;
    root.rotation.set(wind * 0.35 - chop * 1.05, chop * 0.45, chop * 0.35);
    root.position.x -= chop * 0.085;
    root.position.y += wind * 0.02 - chop * 0.015;
    root.position.z -= chop * 0.035;
    kicking = Math.max(0, kicking - dt);
    flash.visible = kicking > 0.13;
    const kick = (kicking / 0.2) ** 2;
    root.rotation.x += kick * 0.3;
    root.position.z += kick * 0.03;
    // Перезарядка: опустить, повернуть боком, вернуть.
    loading = Math.max(0, loading - dt);
    const low = loading ? Math.min(1, Math.sin((loading / loadTime) * Math.PI) * 1.8) : 0;
    root.position.y -= low * 0.045;
    root.rotation.x -= low * 0.35;
    root.rotation.z += low * 0.7;
    for (const { mat, base } of tinted) mat.color.copy(base).multiplyScalar(brightness);
  }
  update.swing = () => { swinging = SWING; };
  update.shoot = () => { kicking = 0.2; };
  update.reload = (seconds) => { loading = loadTime = seconds; };
  return update;
}
