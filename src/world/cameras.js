// Камеры на стенах и компьютер в кабинете.
import * as THREE from 'three';
import { autoPan, CAMERAS, DESK } from './plan/cameras.js';

export function createCameraProps(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const lambert = (color, emissive = 0) => new THREE.MeshLambertMaterial({ color, emissive });
  const white = lambert(0xd4d8dc, 0x14161a);
  const dark = lambert(0x1a1d22);
  const glass = lambert(0x0a1420, 0x081830);
  const led = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const screen = new THREE.MeshBasicMaterial({ color: 0x1b3d5c });
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const geometry = {
    body: box(0.13, 0.11, 0.22),
    hood: box(0.15, 0.015, 0.25),
    lens: new THREE.CylinderGeometry(0.036, 0.042, 0.05, 12).rotateX(Math.PI / 2),
    eye: new THREE.CircleGeometry(0.024, 12).rotateY(Math.PI),
    led: box(0.014, 0.014, 0.008),
    arm: new THREE.CylinderGeometry(0.018, 0.018, 0.2, 8).rotateX(Math.PI / 2),
  };
  const mesh = (parent, shape, material, x = 0, y = 0, z = 0) => {
    const part = new THREE.Mesh(shape, material);
    part.position.set(x, y, z);
    parent.add(part);
    return part;
  };

  const heads = CAMERAS.map((c) => {
    const holder = new THREE.Group();
    holder.position.set(c.x, c.y, c.z);
    holder.rotation.y = c.yaw;
    mesh(holder, geometry.arm, dark, 0, 0.02, 0.17); // кронштейн к стене
    const head = new THREE.Group();
    head.rotation.order = 'YXZ';
    head.rotation.x = c.pitch;
    mesh(head, geometry.body, white);
    mesh(head, geometry.hood, dark, 0, 0.063, -0.012);
    mesh(head, geometry.lens, dark, 0, 0, -0.13);
    mesh(head, geometry.eye, glass, 0, 0, -0.156);
    const lamp = mesh(head, geometry.led, led, 0.042, -0.03, -0.113);
    holder.add(head);
    group.add(holder);
    return { holder, head, lamp };
  });

  // Монитор, клавиатура, мышь и системный блок.
  const desk = new THREE.Group();
  const { x, y, z } = DESK.screen;
  desk.position.set(x, y, z);
  mesh(desk, box(0.2, 0.015, 0.14), dark, 0, 0.008, 0.02);
  mesh(desk, box(0.04, 0.12, 0.03), dark, 0, 0.07, 0.04);
  mesh(desk, box(0.66, 0.4, 0.035), dark, 0, 0.32, 0.03);
  mesh(desk, box(0.61, 0.35, 0.004), screen, 0, 0.32, 0.01);
  mesh(desk, box(0.4, 0.022, 0.14), dark, 0, 0.011, -0.24);
  mesh(desk, box(0.36, 0.006, 0.11), white, 0, 0.024, -0.24);
  mesh(desk, box(0.06, 0.03, 0.09), white, -0.29, 0.015, -0.24);
  mesh(desk, box(0.2, 0.44, 0.42), dark, 0.43, -0.57, 0);
  mesh(desk, box(0.012, 0.012, 0.006), led, 0.38, -0.42, -0.213);
  group.add(desk);

  return {
    /** powered — есть ли ток. watched: { index, pan } — камера, за которой сейчас смотрят. */
    update(t, eye, powered, watched) {
      group.visible = Math.hypot(eye.x, eye.z + 14) < 45;
      if (!group.visible) return;
      screen.color.setHex(powered ? 0x2f74a8 : 0x05070a);
      heads.forEach(({ head, lamp }, i) => {
        if (powered) head.rotation.y = watched?.index === i ? watched.pan : autoPan(CAMERAS[i], i, t);
        lamp.visible = powered && (watched?.index === i || Math.sin(t * 3 + i) > -0.2);
      });
    },
  };
}
