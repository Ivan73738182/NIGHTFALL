import * as THREE from 'three';
import './style.css';
import { TICK } from './config.js';
import { createTouchControls } from './input/touch.js';
import { createCameraRig } from './player/camera.js';
import { createPlayer, stepPlayer } from './player/physics.js';
import { createAmbience } from './audio/ambience.js';
import { createWorld } from './world/collision.js';
import { createScene } from './world/scene.js';

const renderer = new THREE.WebGLRenderer({
  canvas: document.querySelector('#game'),
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

const world = createWorld();
const { scene, update: updateScene } = createScene(world, renderer);
const ambience = createAmbience();
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 70);
const updateCamera = createCameraRig(camera, world.boxes);
const controls = createTouchControls(document.querySelector('#hud'));
const player = createPlayer(world.spawn);
const previous = { ...player.pos };
const smooth = { ...player.pos };

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

let last = performance.now();
let accumulator = 0;

// Физика идёт с фиксированным шагом, картинка интерполируется между тиками.
renderer.setAnimationLoop((now) => {
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  accumulator += dt;
  while (accumulator >= TICK) {
    Object.assign(previous, player.pos);
    stepPlayer(player, controls.readCommand(), TICK, world.boxes, world.groundAt);
    accumulator -= TICK;
  }
  const a = accumulator / TICK;
  for (const axis of ['x', 'y', 'z']) {
    smooth[axis] = previous[axis] + (player.pos[axis] - previous[axis]) * a;
  }
  updateCamera(player, smooth, controls.look, dt);
  updateScene(now / 1000, camera);
  ambience.update(dt, camera.position);
  renderer.render(scene, camera);
});
