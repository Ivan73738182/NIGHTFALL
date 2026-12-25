import * as THREE from 'three';
import './style.css';
import { TICK } from './config.js';
import { createTouchControls } from './input/touch.js';
import { createCameraRig } from './player/camera.js';
import { createPlayer, stepPlayer } from './player/physics.js';
import { createAmbience } from './audio/ambience.js';
import { createMonster } from './monster/brain.js';
import { createMonsterModel } from './monster/model.js';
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
controls.look.yaw = Math.PI / 2; // в начале смотрим на камин
const previous = { ...player.pos };
const smooth = { ...player.pos };

const monster = createMonster(world);
const monsterModel = createMonsterModel(scene);
const monsterPrevious = { ...monster.pos };
const monsterSmooth = { ...monster.pos };
const caughtScreen = document.querySelector('#caught');
let caughtTime = 0;

function restart() {
  for (const door of world.doors.list) world.doors.set(door.def.id, false);
  Object.assign(player, createPlayer(world.spawn));
  Object.assign(previous, player.pos);
  controls.look.yaw = Math.PI / 2;
  controls.look.pitch = 0;
  monster.reset();
  Object.assign(monsterPrevious, monster.pos);
  caughtScreen.classList.remove('show');
}

// Взаимодействие: кнопка появляется рядом с дверью.
const useButton = document.querySelector('#btn-use');
let focused = null;
controls.onUse(() => {
  if (!focused || caughtTime > 0) return;
  const { id } = focused.def;
  if (world.doors.toggle(id, [player])) ambience.door(world.doors.state()[id]);
});

function updatePrompt() {
  focused = caughtTime > 0 ? null : world.doors.target(player.pos, controls.look.yaw);
  useButton.hidden = !focused;
  if (!focused) return;
  const name = focused.def.kind === 'slide' ? 'ворота' : 'дверь';
  const label = `${focused.open ? 'Закрыть' : 'Открыть'} ${name}`;
  if (useButton.textContent !== label) useButton.textContent = label;
}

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
    Object.assign(monsterPrevious, monster.pos);
    const command = controls.readCommand();
    if (caughtTime > 0) {
      // Пойман: управление замирает, затем всё начинается заново.
      caughtTime -= TICK;
      if (caughtTime <= 0) restart();
    } else {
      world.doors.update(TICK, [player]);
      stepPlayer(player, command, TICK, world.boxes, world.groundAt);
      if (monster.update(player, TICK) === 'hit') {
        caughtTime = 2.2;
        caughtScreen.classList.add('show');
      }
    }
    accumulator -= TICK;
  }
  const a = accumulator / TICK;
  for (const axis of ['x', 'y', 'z']) {
    smooth[axis] = previous[axis] + (player.pos[axis] - previous[axis]) * a;
    monsterSmooth[axis] = monsterPrevious[axis] + (monster.pos[axis] - monsterPrevious[axis]) * a;
  }
  monsterModel.update(monster, monsterSmooth, dt);
  updatePrompt();
  updateCamera(player, smooth, controls.look, dt);
  updateScene(now / 1000, camera);
  ambience.update(dt, camera.position);
  renderer.render(scene, camera);
});
