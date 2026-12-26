import * as THREE from 'three';
import './style.css';
import { TICK } from './config.js';
import { WEATHER } from './home/config.js';
import { createTouchControls } from './input/touch.js';
import { createCameraRig } from './player/camera.js';
import { createPlayer, stepPlayer } from './player/physics.js';
import {
  createVitals, damage, makeNoise, noiseLabel, NOISE, stepVitals, VITALS,
} from './player/vitals.js';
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
let vitals = createVitals();
const hud = document.querySelector('#hud');
const downedScreen = document.querySelector('#downed');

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
  controls.stand();
  vitals = createVitals();
  home.reset();
  inventory.torch = createInventory().torch;
  downedScreen.hidden = true;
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
  if (torch.docked || torch.charge <= 0 || vitals.state !== 'alive') return;
  torch.on = !torch.on;
});

// Взаимодействие: двери и вещи в доме.
const useButton = document.querySelector('#btn-use');
let focused = null;
controls.onUse(() => {
  if (!focused?.run || vitals.state !== 'alive') return;
  focused.run();
});

function doorAction() {
  const door = world.doors.target(player.pos, controls.look.yaw);
  if (!door) return null;
  const { id, kind } = door.def;
  return {
    text: `${door.open ? 'Закрыть' : 'Открыть'} ${kind === 'slide' ? 'ворота' : 'дверь'}`,
    run: () => {
      if (!world.doors.toggle(id, [player])) return;
      ambience.door(world.doors.state()[id]);
      makeNoise(vitals, NOISE.door);
    },
  };
}

function updatePrompt() {
  focused = vitals.state !== 'alive' ? null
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
  morning: 'Наступило утро. Ты дожил',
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
  const cycle = home.isNight() ? `Ночь ${d.night}` : `День ${d.night}`;
  const text = `${cycle} · ${hours}:${minutes} · ${WEATHER[d.weather].name}` +
    ` · Аккумулятор ${Math.floor(d.battery)}% · Дрова ${inventory.wood}`;
  if (statusBar.textContent !== text) statusBar.textContent = text;
  torchButton.disabled = torch.docked || torch.charge <= 0;
  torchButton.classList.toggle('on', torch.on);
  torchLight.intensity = torch.on && !torch.docked ? 30 * Math.min(1, 0.35 + torch.charge / 30) : 0;
  if ((toastTime -= dt) <= 0) toast.classList.remove('show');
  updateVitals();
}

const bars = ['health', 'stamina', 'torch'].map((n) => document.querySelector(`#bar-${n}`));
const noiseText = document.querySelector('#noise');
const downedTitle = document.querySelector('#downed-title');
const downedTime = document.querySelector('#downed-time');
const restartButton = document.querySelector('#btn-restart');
restartButton.addEventListener('click', restart);

function updateVitals() {
  [vitals.health, vitals.stamina, inventory.torch.charge].forEach((value, i) => {
    bars[i].style.transform = `scaleX(${value / 100})`;
  });
  bars[1].classList.toggle('empty', vitals.exhausted);
  const label = noiseLabel(vitals.noise);
  if (noiseText.textContent !== label) {
    noiseText.textContent = label;
    noiseText.dataset.level = ['Тихо', 'Шумно', 'Очень шумно'].indexOf(label);
  }
  hud.classList.toggle('hurt', vitals.safe > VITALS.safeAfterHit - 0.6);

  downedScreen.hidden = vitals.state === 'alive';
  if (vitals.state === 'alive') return;
  const dead = vitals.state === 'dead';
  downedTitle.textContent = dead ? 'ТЫ НЕ ДОЖИЛ ДО УТРА' : 'ТЫ УПАЛ';
  const left = Math.ceil(vitals.downLeft);
  downedTime.textContent = dead ? `Ночь ${home.data.night}`
    : `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
  restartButton.hidden = !dead;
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
    world.doors.update(TICK, [player]);
    const allowed = stepVitals(vitals, command, player, TICK);
    stepPlayer(player, allowed, TICK, world.boxes, world.groundAt);
    const target = {
      pos: player.pos, vel: player.vel, crouching: player.crouching,
      noise: vitals.noise, downed: vitals.state !== 'alive',
    };
    if (monster.update(target, TICK) === 'hit' && damage(vitals) && vitals.state === 'downed') {
      inventory.torch.on = false;
      controls.stand();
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
  updateCamera(player, smooth, controls.look, dt, vitals.state !== 'alive');
  updateStatus(dt);
  updateScene(now / 1000, dt, camera, home);
  ambience.update(dt, camera.position, home);
  renderer.render(scene, camera);
});
