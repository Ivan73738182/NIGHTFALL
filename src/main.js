import * as THREE from 'three';
import './style.css';
import { TICK } from './config.js';
import { createTouchControls } from './input/touch.js';
import { createCameraRig } from './player/camera.js';
import { createPlayer, stepPlayer } from './player/physics.js';
import { LEVEL, SPAWN } from './world/level.js';
import { createScene } from './world/scene.js';

const renderer = new THREE.WebGLRenderer({
  canvas: document.querySelector('#game'),
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

const scene = createScene();
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 60);
const updateCamera = createCameraRig(camera, LEVEL);
const controls = createTouchControls(document.querySelector('#hud'));
const player = createPlayer(SPAWN);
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
    stepPlayer(player, controls.readCommand(), TICK, LEVEL);
    accumulator -= TICK;
  }
  const a = accumulator / TICK;
  for (const axis of ['x', 'y', 'z']) {
    smooth[axis] = previous[axis] + (player.pos[axis] - previous[axis]) * a;
  }
  updateCamera(player, smooth, controls.look, dt);
  renderer.render(scene, camera);
});
