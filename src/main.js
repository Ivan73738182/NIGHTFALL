import * as THREE from 'three';
import './style.css';
import { TICK } from './config.js';
import { WEATHER } from './home/config.js';
import { createTouchControls } from './input/touch.js';
import { createCameraRig } from './player/camera.js';
import { createPlayer, stepPlayer } from './player/physics.js';
import { findInteraction } from './home/interactions.js';
import { createHome, createInventory } from './home/state.js';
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
const home = createHome();
world.wards = home.wards;
const inventory = createInventory();
const { scene, update: updateScene, flash } = createScene(world, renderer);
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
  inventory.wood = 0;
  inventory.torch.on = false;
  monster.reset();
  Object.assign(monsterPrevious, monster.pos);
  caughtScreen.classList.remove('show');
}

// Фонарик: один прожектор на камере, всегда в сцене (без перекомпиляции шейдеров).
const torchLight = new THREE.SpotLight(0xfff1d0, 0, 22, 0.42, 0.55, 1.4);
torchLight.position.set(0.18, -0.15, 0);
torchLight.target.position.set(0, 0, -5);
camera.add(torchLight, torchLight.target);
scene.add(camera);
const torchButton = document.querySelector('#btn-light');
controls.onLight(() => {
  const torch = inventory.torch;
  if (torch.docked || torch.charge <= 0 || caughtTime > 0) return;
  torch.on = !torch.on;
});

// Взаимодействие: двери и вещи в доме.
const useButton = document.querySelector('#btn-use');
let focused = null;
controls.onUse(() => {
  if (!focused?.run || caughtTime > 0) return;
  focused.run();
});

function doorAction() {
  const door = world.doors.target(player.pos, controls.look.yaw);
  if (!door) return null;
  const { id, kind } = door.def;
  return {
    text: `${door.open ? 'Закрыть' : 'Открыть'} ${kind === 'slide' ? 'ворота' : 'дверь'}`,
    run: () => {
      if (world.doors.toggle(id, [player])) ambience.door(world.doors.state()[id]);
    },
  };
}

function updatePrompt() {
  focused = caughtTime > 0 ? null
    : findInteraction(home, inventory, player.pos, controls.look.yaw) ?? doorAction();
  useButton.hidden = !focused;
  if (!focused) return;
  useButton.classList.toggle('info', !focused.run);
  if (useButton.textContent !== focused.text) useButton.textContent = focused.text;
}

// Строка состояния и короткие сообщения.
const statusBar = document.querySelector('#status');
const toast = document.querySelector('#toast');
let toastTime = 0;
const MESSAGES = {
  outage: 'Молния! Электричество отключилось на 5 минут',
  restored: 'Электричество вернулось',
  panelsOn: 'Солнечные панели включены',
  panelsFailed: 'Включение панелей прервано',
};

function say(text) {
  toast.textContent = text;
  toast.classList.add('show');
  toastTime = 3.5;
}

function updateStatus(dt) {
  const d = home.data;
  const hours = String(Math.floor(d.time)).padStart(2, '0');
  const minutes = String(Math.floor((d.time % 1) * 6) * 10).padStart(2, '0');
  const torch = inventory.torch;
  const text = `${hours}:${minutes} · ${WEATHER[d.weather].name} · Аккумулятор ${Math.floor(d.battery)}%` +
    ` · Дрова ${inventory.wood} · Фонарик ${torch.docked ? 'на зарядке' : `${Math.floor(torch.charge)}%`}`;
  if (statusBar.textContent !== text) statusBar.textContent = text;
  torchButton.disabled = torch.docked || torch.charge <= 0;
  torchButton.classList.toggle('on', torch.on);
  torchLight.intensity = torch.on && !torch.docked ? 30 * Math.min(1, 0.35 + torch.charge / 30) : 0;
  if ((toastTime -= dt) <= 0) toast.classList.remove('show');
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
    // Мир живёт своей жизнью, даже когда игрок пойман.
    for (const event of home.update(TICK, [inventory.torch])) {
      if (event === 'thunder') {
        flash();
        ambience.thunder();
      } else say(MESSAGES[event]);
    }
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
  updateStatus(dt);
  updateScene(now / 1000, dt, camera, home);
  ambience.update(dt, camera.position, home);
  renderer.render(scene, camera);
});
