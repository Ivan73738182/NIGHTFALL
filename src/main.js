import * as THREE from 'three';
import './style.css';
import { LOOK, TICK } from './config.js';
import { apply, capture } from './save/snapshot.js';
import { createSlots } from './save/slots.js';
import { loadSettings, normalize, QUALITY, saveSettings } from './settings.js';
import { createMenu } from './ui/menu.js';
import { WEATHER } from './home/config.js';
import { createTouchControls } from './input/touch.js';
import { createCameraRig } from './player/camera.js';
import { createPlayer, stepPlayer } from './player/physics.js';
import {
  createVitals, damage, makeNoise, noiseLabel, NOISE, stepVitals, VITALS,
} from './player/vitals.js';
import { findInteraction } from './home/interactions.js';
import { createHome } from './home/state.js';
import { createCar, EYE, SEATS, toWorld } from './car/car.js';
import { createCarView } from './world/car.js';
import { createDirector } from './events/director.js';
import { createPrintsView } from './events/views.js';
import { heldItem, indexOfKind, ITEMS, moveItem, selectSlot, toggleTorch } from './items/inventory.js';
import { createItemViews } from './items/views.js';
import { createItemWorld } from './items/world.js';
import { createHands } from './player/hands.js';
import { createAvatar } from './player/avatar.js';
import { createInventoryUI } from './ui/inventory.js';
import { createAmbience } from './audio/ambience.js';
import { createMonster } from './monster/brain.js';
import { createNav, inSafeZone } from './monster/nav.js';
import { lineOfSight } from './monster/senses.js';
import { createMonsterModel } from './monster/model.js';
import { createWorld } from './world/collision.js';
import { createScene } from './world/scene.js';

const renderer = new THREE.WebGLRenderer({
  canvas: document.querySelector('#game'),
  antialias: true,
  powerPreference: 'high-performance',
});

const world = createWorld();
const home = createHome();
world.wards = home.wards;
world.hour = () => home.data.time;
world.lamps = home.powered;
const director = createDirector();
const car = createCar(world);
world.carBody = car.bodyPoints;
world.quietNight = () => director.data.quietNight;
const items = createItemWorld();
const CANISTERS = [{ x: 9.25, y: 0.02, z: -14.4 }, { x: 9.25, y: 0.02, z: -15.1 }];
let inventory = items.loadout();
CANISTERS.forEach((spot) => items.spawn('fuel', spot));
const {
  scene, update: updateScene, flash, refresh: refreshLight, setQuality,
} = createScene(world, renderer);
const ambience = createAmbience();
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 70);
const updateCamera = createCameraRig(camera, world.boxes);
const controls = createTouchControls(document.querySelector('#hud'));
const player = createPlayer(world.spawn);
controls.look.yaw = Math.PI / 2; // в начале смотрим на камин
const previous = { ...player.pos };
const smooth = { ...player.pos };

const monster = createMonster(world);
const nav = createNav(world.boxes, world.groundAt);
const monsterModel = createMonsterModel(scene);
const monsterPrevious = { ...monster.pos };
const monsterSmooth = { ...monster.pos };
const carPrevious = { ...car.state };
const carSmooth = { ...car.state };
const ME = 'me'; // в LAN здесь будет номер игрока
const seatIndex = () => car.seatOf(ME);
let vitals = createVitals();
const hud = document.querySelector('#hud');
const downedScreen = document.querySelector('#downed');

function restart() {
  for (const door of world.doors.list) world.doors.set(door.def.id, false);
  Object.assign(player, createPlayer(world.spawn));
  Object.assign(previous, player.pos);
  controls.look.yaw = Math.PI / 2;
  controls.look.pitch = 0;
  controls.stand();
  vitals = createVitals();
  home.reset();
  director.reset();
  monster.reset();
  Object.assign(monsterPrevious, monster.pos);
  items.reset();
  inventory = items.loadout();
  CANISTERS.forEach((spot) => items.spawn('fuel', spot));
  car.reset();
  Object.assign(carPrevious, car.state);
  controls.drive(false);
  bagUI.close();
  downedScreen.hidden = true;
}

// Фонарик: один прожектор на камере, всегда в сцене (без перекомпиляции шейдеров).
const torchLight = new THREE.SpotLight(0xfff1d0, 0, 22, 0.42, 0.55, 1.4);
torchLight.position.set(0.18, -0.15, 0);
torchLight.target.position.set(0, 0, -5);
camera.add(torchLight, torchLight.target);
scene.add(camera);
const updateHands = createHands(camera);
const syncItems = createItemViews(scene);
const carView = createCarView(scene);
const syncPrints = createPrintsView(scene, world.groundAt);
const preview = createAvatar(scene); // персонаж на экране «Персонаж»
const torchButton = document.querySelector('#btn-light');
controls.onLight(() => {
  if (vitals.state !== 'alive') return;
  if (seatIndex() >= 0) {
    // За рулём кнопка фонарика включает фары.
    if (seatIndex() === 0) car.state.lights = !car.state.lights;
    return;
  }
  const problem = toggleTorch(inventory);
  if (problem) say(problem);
});

const bagUI = createInventoryUI({
  open: () => controls.release(),
  select: (i) => vitals.state === 'alive' && seatIndex() < 0 && selectSlot(inventory, i),
  move: (from, to) => vitals.state === 'alive' && moveItem(inventory, from, to),
  drop(index) {
    if (vitals.state !== 'alive' || seatIndex() >= 0) return;
    items.drop(inventory, index, player.pos, controls.look.yaw, world.boxes, world.groundAt);
  },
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
      const { axis, at, fixed, y } = door.def;
      monster.hear(axis === 'x' ? { x: at, y, z: fixed } : { x: fixed, y, z: at });
    },
  };
}

function itemAction() {
  const entry = items.target(player.pos, controls.look.yaw, world.boxes);
  if (!entry) return null;
  const { id, kind } = entry.item;
  return {
    text: `Подобрать: ${ITEMS[kind].name}`,
    run: () => {
      if (items.pickup(id, inventory) === 'full') say('Инвентарь полон');
    },
  };
}

function sit(seat) {
  if (!car.enter(seat, ME)) return;
  controls.drive(true);
  controls.look.yaw = 0; // в машине взгляд считается от её носа
  controls.look.pitch = -0.2;
  inventory.held = null;
  for (const item of inventory.slots) if (item?.kind === 'torch') item.on = false;
  Object.assign(player.vel, { x: 0, y: 0, z: 0 });
}

function leave(force = false) {
  const worldYaw = car.state.yaw + controls.look.yaw;
  const spot = car.exit(ME, force);
  if (!spot) return false;
  Object.assign(player.pos, spot);
  Object.assign(previous, spot);
  player.crouching = false;
  controls.look.yaw = worldYaw;
  controls.drive(false);
  updateCamera.snap(controls.look);
  return true;
}

const exitButton = document.querySelector('#btn-exit');
exitButton.addEventListener('pointerdown', () => {
  if (vitals.state === 'alive' && !leave()) say('Здесь не выйти');
});

function carAction() {
  const near = Math.hypot(player.pos.x - car.state.x, player.pos.z - car.state.z) < 2.9;
  if (near && heldItem(inventory)?.kind === 'fuel') {
    if (car.state.fuel > 99) return { text: 'Бак полон' };
    return { text: `Заправить · бак ${Math.floor(car.state.fuel)}%`, run: () => car.refuel(inventory) };
  }
  const seat = car.nearestSeat(player.pos);
  return seat < 0 ? null : { text: SEATS[seat].name, run: () => sit(seat) };
}

function updatePrompt() {
  const seated = seatIndex() >= 0;
  exitButton.hidden = !seated || Math.abs(car.state.speed) > 1.5;
  focused = vitals.state !== 'alive' || seated ? null
    : itemAction()
      ?? carAction()
      ?? findInteraction(home, inventory, player.pos, controls.look.yaw, items.create)
      ?? doorAction();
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
  lowBattery: 'Аккумулятор почти сел',
  batteryEmpty: 'Аккумулятор пуст: лампы погасли',
  fireOut: 'Камин погас — защиты больше нет',
  enraged: 'Не надо было идти за ним…',
  prints: 'Возле дома чьи-то следы…',
};

function say(text) {
  toast.textContent = text;
  toast.classList.add('show');
  toastTime = 3.5;
}

function batteryText(d) {
  const percent = `${Math.floor(d.battery)}%`;
  if (d.outage > 0) {
    const left = Math.ceil(d.outage);
    return `${percent} · Авария ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  }
  return `${percent}${d.flow > 0.001 ? ' ▲' : d.flow < -0.001 ? ' ▼' : ''}`;
}

const warmthOverlay = document.querySelector('#warmth');

function updateEvents(dt) {
  const ctx = {
    hour: home.data.time,
    night: home.data.night,
    pos: player.pos,
    yaw: controls.look.yaw,
    indoors: inSafeZone(player.pos.x, player.pos.z),
    powered: home.powered(),
    monster: monster.state === 'away' ? null : monster.pos,
    isFreeAt: nav.isFreeAt,
    canSee: (x, z) => lineOfSight(
      { x: player.pos.x, y: player.pos.y + 1.6, z: player.pos.z },
      { x, y: world.groundAt(x, z) + 1.8, z }, world.boxes),
  };
  for (const event of director.update(dt, ctx)) {
    if (event.type === 'prints') say(MESSAGES.prints);
    else ambience.scare(event.type, event.at, camera.position);
  }
}

const dash = document.querySelector('#dash');
const dashSpeed = document.querySelector('#dash-speed');
const fuelBar = document.querySelector('#bar-fuel');

function updateDash() {
  dash.hidden = seatIndex() < 0;
  if (dash.hidden) return;
  const speed = String(Math.round(Math.abs(car.state.speed) * 3.6));
  if (dashSpeed.textContent !== speed) dashSpeed.textContent = speed;
  fuelBar.style.transform = `scaleX(${car.state.fuel / 100})`;
}

function updateStatus(dt) {
  updateDash();
  warmthOverlay.style.opacity = home.warmth(player.pos).toFixed(2);
  const d = home.data;
  const hours = String(Math.floor(d.time)).padStart(2, '0');
  const minutes = String(Math.floor((d.time % 1) * 6) * 10).padStart(2, '0');
  const cycle = home.isNight() ? `Ночь ${d.night}` : `День ${d.night}`;
  const text = `${cycle} · ${hours}:${minutes} · ${WEATHER[d.weather].name}` +
    ` · Аккумулятор ${batteryText(d)}`;
  if (statusBar.textContent !== text) statusBar.textContent = text;
  const held = heldItem(inventory);
  const lit = held?.kind === 'torch' && held.on;
  const seat = seatIndex();
  torchButton.disabled = seat < 0 ? indexOfKind(inventory, 'torch') < 0 : seat !== 0;
  torchButton.classList.toggle('on', seat < 0 ? lit : car.state.lights);
  torchLight.intensity = lit ? 30 * Math.min(1, 0.35 + held.charge / 30) : 0;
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
  const torchSlot = indexOfKind(inventory, 'torch');
  const charge = torchSlot < 0 ? 0 : inventory.slots[torchSlot].charge;
  [vitals.health, vitals.stamina, charge].forEach((value, i) => {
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
  hud.classList.toggle('down', vitals.state !== 'alive');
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

// ——— Меню, настройки и сохранения ———
/** localStorage может быть недоступен — тогда игра работает без сохранений. */
const storage = {
  getItem: (k) => window.localStorage.getItem(k),
  setItem: (k, v) => window.localStorage.setItem(k, v),
  removeItem: (k) => window.localStorage.removeItem(k),
};
const slots = createSlots(storage);
const LOOK_BASE = LOOK.sensitivity;
let settings = loadSettings(storage);
let mode = 'menu'; // menu | game | paused
let slot = null;
let autosaveIn = 60;

const fpsLabel = document.querySelector('#fps');
const pauseNote = document.querySelector('#pause-note');

function applySettings() {
  const quality = QUALITY[settings.quality];
  LOOK.sensitivity = LOOK_BASE * settings.sensitivity;
  ambience.setVolumes(settings.sfx, settings.music);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.pixelRatio));
  setQuality(quality);
  resize();
  fpsLabel.hidden = !settings.showFps;
}

const gameState = () => ({
  home, world, items, car, monster, director, player, look: controls.look, inventory, vitals,
});

/** Сохраняет идущую игру в её слот. */
function save() {
  if (slot === null || mode === 'menu') return false;
  autosaveIn = 60;
  return slots.write('solo', slot, capture(gameState()));
}

function setMode(next) {
  mode = next;
  hud.hidden = next !== 'game';
  if (next !== 'game') {
    controls.release();
    bagUI.close();
  }
  if (next === 'menu') downedScreen.hidden = true;
  accumulator = 0;
  refreshLight();
}

function play(index) {
  preview.show(false);
  const existing = slots.read('solo', index);
  restart();
  slot = index;
  if (existing && !existing.damaged) {
    try {
      const loaded = apply(gameState(), existing);
      inventory = loaded.inventory;
      vitals = loaded.vitals;
      controls.crouch(loaded.crouching);
    } catch (error) {
      console.error('Сохранение повреждено', error);
      restart();
      slot = null; // чужой слот не перезаписываем
      return;
    }
    Object.assign(previous, player.pos);
    Object.assign(monsterPrevious, monster.pos);
    Object.assign(carPrevious, car.state);
    if (seatIndex() >= 0) {
      const { yaw, pitch } = controls.look;
      controls.drive(true);
      Object.assign(controls.look, { yaw, pitch });
    }
    updateCamera.snap(controls.look);
  } else updateCamera.snap(controls.look);
  menu.show(null);
  setMode('game');
  save();
}

function pause() {
  if (mode !== 'game') return;
  setMode('paused');
  save();
  pauseNote.textContent = '';
  menu.show('pause');
}

const menu = createMenu({
  slots: () => slots.list('solo'),
  play,
  remove: (index) => slots.remove('solo', index),
  resume() {
    menu.show(null);
    setMode('game');
  },
  save() {
    pauseNote.textContent = save() ? 'Игра сохранена' : 'Не удалось сохранить';
  },
  exit() {
    save();
    slot = null;
    setMode('menu');
    menu.show('main');
  },
  settings: () => settings,
  change(key, value) {
    settings = normalize({ ...settings, [key]: value });
    saveSettings(storage, settings);
    applySettings();
  },
});

// Где стоит персонаж в меню: перед калиткой, дом за спиной.
const STAGE = { x: 0.6, z: 0.4 };

document.querySelector('#btn-pause').addEventListener('click', pause);
restartButton.addEventListener('click', save);
// Свернули или закрыли игру — сохраняемся.
document.addEventListener('visibilitychange', () => document.hidden && pause());
window.addEventListener('pagehide', save);

// Фон меню: настоящий дом в вечернем лесу.
const menuHome = {
  data: { time: 20.1, weather: 'clear', fuel: 200, battery: 100, docked: [], outage: 0 },
  powered: () => true,
};

function renderMenu(now, dt) {
  const t = now / 1000;
  const dressing = menu.current() === 'character';
  preview.show(dressing);
  if (dressing) {
    const ground = world.groundAt(STAGE.x, STAGE.z);
    camera.position.set(STAGE.x - 0.75, ground + 1.2, STAGE.z + 2.3);
    camera.lookAt(STAGE.x - 0.75, ground + 0.95, STAGE.z);
    preview.setColor(settings.color);
    preview.root.position.set(STAGE.x, ground, STAGE.z);
    preview.root.rotation.y = Math.PI + Math.sin(t * 0.6) * 0.75; // показываем с боков
    preview.update({ speed: 0 }, dt);
  } else {
    camera.position.set(1 + Math.sin(t * 0.07) * 3, 3, 1.2);
    camera.lookAt(-4.5, 2.6, -14);
  }
  monsterModel.update({ state: 'away', yaw: 0 }, monster.pos, dt);
  monsterModel.silhouette(null, 0, player.pos, dt);
  syncPrints(director.data.prints);
  carView.update(car.state, car.state);
  syncItems(items.state.dropped, menuHome.data.docked);
  torchLight.intensity = dressing ? 9 : 0; // мягкая подсветка персонажа
  updateHands(null, dt, player, 1);
  updateScene(t, dt, camera, menuHome);
  ambience.menu(dt);
}

let frames = 0;
let framesAt = performance.now();

function countFrame(now) {
  frames += 1;
  if (now - framesAt < 500) return;
  fpsLabel.textContent = `${Math.round((frames * 1000) / (now - framesAt))} FPS`;
  frames = 0;
  framesAt = now;
}

let last = performance.now();
let accumulator = 0;

// Заставка уходит, когда мир уже нарисован: первые кадры самые долгие (компилируются шейдеры).
const loading = document.querySelector('#loading');
let bootFrames = 0;

function finishLoading() {
  if (bootFrames > 2 || ++bootFrames <= 2) return;
  loading.addEventListener('transitionend', () => loading.remove(), { once: true });
  loading.classList.add('done');
}

// Физика идёт с фиксированным шагом, картинка интерполируется между тиками.
renderer.setAnimationLoop((now) => {
  // Ограничение кадров: бережёт батарею и греет меньше.
  if (settings.fps === 30 && now - last < 1000 / 30 - 2) return;
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  countFrame(now);
  finishLoading();
  if (mode !== 'game') {
    if (mode === 'menu') renderMenu(now, dt);
    renderer.render(scene, camera);
    return;
  }
  if ((autosaveIn -= dt) <= 0) save();
  accumulator += dt;
  while (accumulator >= TICK) {
    Object.assign(previous, player.pos);
    Object.assign(monsterPrevious, monster.pos);
    Object.assign(carPrevious, car.state);
    const command = controls.readCommand();
    // Мир живёт своей жизнью, даже когда игрок пойман.
    const torches = inventory.slots.filter((i) => i?.kind === 'torch');
    for (const event of home.update(TICK, torches)) {
      if (event === 'thunder') {
        flash();
        ambience.thunder();
      } else say(MESSAGES[event]);
      if (event === 'morning') autosaveIn = 0; // новый день — сохраняемся
      // Каждое утро в гараже появляется канистра, если запас кончился.
      if (event === 'morning' && !items.state.dropped.some((d) => d.item.kind === 'fuel')) {
        items.spawn('fuel', CANISTERS[0]);
      }
    }
    const seated = seatIndex() >= 0;
    world.doors.update(TICK, seated ? car.bodyPoints() : [player, ...car.bodyPoints()]);
    car.update(TICK, seatIndex() === 0 ? { throttle: command.moveY, steer: command.moveX } : {},
      monster.state === 'away' ? [] : [{ x: monster.pos.x, z: monster.pos.z, r: 0.5 }]);
    const allowed = stepVitals(vitals, command, player, TICK);
    if (seated) {
      const at = toWorld(car.state, SEATS[seatIndex()].x, SEATS[seatIndex()].z);
      Object.assign(player.pos, at);
      // Мотор слышно: стоящий — тише, едущий — далеко.
      vitals.noise = car.state.fuel > 0 && car.state.seats[0] !== null ? (car.state.speed ? 20 : 9) : 0;
    } else stepPlayer(player, allowed, TICK, world.boxes, world.groundAt);
    const speed = seated ? car.state.speed : 0;
    const target = {
      pos: player.pos,
      vel: seated ? { x: -Math.sin(car.state.yaw) * speed, y: 0, z: -Math.cos(car.state.yaw) * speed } : player.vel,
      crouching: !seated && player.crouching,
      noise: vitals.noise, downed: vitals.state !== 'alive',
      light: seated ? car.state.lights : Boolean(heldItem(inventory)?.on),
      shielded: seated && Math.abs(speed) > 2, // на ходу не достать
    };
    const action = monster.update(target, TICK);
    if (action === 'enraged') say(MESSAGES.enraged);
    if (action === 'appeared') Object.assign(monsterPrevious, monster.pos);
    updateEvents(TICK);
    // Разозлённый после рассвета валит с одного удара.
    const power = monster.enraged ? VITALS.maxHealth : VITALS.hitDamage;
    if (action === 'hit' && damage(vitals, power) && vitals.state === 'downed') {
      inventory.held = null;
      for (const item of inventory.slots) if (item?.kind === 'torch') item.on = false;
      bagUI.close();
      controls.stand();
      if (seatIndex() >= 0) leave(true); // выпал из машины
    }
    accumulator -= TICK;
  }
  const a = accumulator / TICK;
  for (const axis of ['x', 'y', 'z']) {
    smooth[axis] = previous[axis] + (player.pos[axis] - previous[axis]) * a;
    monsterSmooth[axis] = monsterPrevious[axis] + (monster.pos[axis] - monsterPrevious[axis]) * a;
  }
  monsterModel.update(monster, monsterSmooth, dt);
  const spot = director.data.silhouette;
  monsterModel.silhouette(spot, spot ? world.groundAt(spot.x, spot.z) : 0, player.pos, dt);
  syncPrints(director.data.prints);
  for (const key of ['x', 'y', 'z', 'yaw']) carSmooth[key] = carPrevious[key] + (car.state[key] - carPrevious[key]) * a;
  carView.update(carSmooth, car.state);
  updatePrompt();
  if (seatIndex() >= 0) {
    const seatPose = SEATS[seatIndex()];
    const eye = toWorld(carSmooth, seatPose.x, seatPose.z - 0.04, EYE);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(controls.look.pitch, carSmooth.yaw + controls.look.yaw, 0);
  } else updateCamera(player, smooth, controls.look, dt, vitals.state !== 'alive');
  updateStatus(dt);
  bagUI.render(inventory);
  syncItems(items.state.dropped, home.data.docked);
  const held = seatIndex() >= 0 ? null : heldItem(inventory);
  const glow = held?.on || home.powered() ? 0.8 : home.isDay() ? 0.7 : 0.28;
  updateHands(vitals.state === 'alive' ? held : null, dt, player, glow);
  updateScene(now / 1000, dt, camera, home, director.data.flicker);
  ambience.update(dt, camera.position, home);
  renderer.render(scene, camera);
});

applySettings();
hud.hidden = true;
menu.show('main');
