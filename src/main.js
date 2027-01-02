import * as THREE from 'three';
import './style.css';
import { LOOK, PLAYER, TICK } from './config.js';
import { apply, applyRoom, capture, captureRoom, playerGame } from './save/snapshot.js';
import { createSlots } from './save/slots.js';
import { loadSettings, normalize, QUALITY, saveSettings } from './settings.js';
import { createAutoScale, needsRestart } from './quality.js';
import { setModelDetail } from './world/detail.js';
import { createMenu } from './ui/menu.js';
import { WEATHER } from './home/config.js';
import { ZONES, zoneAt } from './world/plan/geography.js';
import { createTouchControls } from './input/touch.js';
import { createDesktopControls } from './input/desktop.js';
import { createCameraRig } from './player/camera.js';
import { noiseLabel, VITALS } from './player/vitals.js';
import { createSession } from './game/session.js';
import { createClient, createHost, PROTOCOL } from './net/protocol.js';
import { createLan } from './net/lan.js';
import { searchHint } from './net/hint.js';
import { PLAYER_COLORS } from './player/colors.js';
import { createRemotes } from './world/remotes.js';
import { EYE, SEATS, surfaceAt, toWorld } from './car/car.js';
import { createCarView } from './world/car.js';
import { createPrintsView } from './events/views.js';
import { heldItem, indexOfKind } from './items/inventory.js';
import { armedWith, GUN, gunOf } from './items/weapons.js';
import { createItemViews } from './items/views.js';
import { createHands } from './player/hands.js';
import { createAvatar } from './player/avatar.js';
import { createInventoryUI } from './ui/inventory.js';
import { benchNear } from './craft/recipes.js';
import { createAmbience } from './audio/ambience.js';
import { createMonsterModel } from './monster/model.js';
import { createRamView } from './monster/ramview.js';
import { createScene } from './world/scene.js';
import { createCameraProps } from './world/cameras.js';
import { createCctv } from './ui/cctv.js';
import { createRadioUI } from './ui/radio.js';
import { createMapUI } from './ui/map.js';
import { BUNKERS, mapPoint, roomAt } from './world/plan/bunkers.js';
import { RADIO } from './game/radio.js';
import { nightVision } from './world/plan/cameras.js';
import { DESK } from './world/plan/cameras.js';
import { createVr } from './vr/mode.js';
import { VR_QUALITY } from './vr/stereo.js';
import { resolveSeason, season, SEASONS, setSeason, snowy } from './world/season.js';

/** localStorage может быть недоступен — тогда игра работает без сохранений. */
const storage = {
  getItem: (k) => window.localStorage.getItem(k),
  setItem: (k, v) => window.localStorage.setItem(k, v),
  removeItem: (k) => window.localStorage.removeItem(k),
};
let settings = loadSettings(storage, navigator.deviceMemory ?? null);
const booted = settings.quality; // сглаживание и модели берутся при запуске
// Сезон красит мир при постройке, поэтому тоже выбирается при запуске.
const bootSeason = resolveSeason(settings);
setSeason(bootSeason);
setModelDetail(QUALITY[booted].liteModels);
const autoScale = createAutoScale();

const renderer = new THREE.WebGLRenderer({
  canvas: document.querySelector('#game'),
  antialias: QUALITY[booted].antialias,
  powerPreference: 'high-performance',
});

// Один мир на всю игру: сцена строится по нему, а состояние меняют соло, хост или гость.
const session = createSession();
const { world, home, car, monster, ram, director, items } = session;
const {
  scene, update: updateScene, flash, refresh: refreshLight, setQuality,
} = createScene(world, renderer, QUALITY[booted].liteModels);
const ambience = createAmbience((a, b) => world.between?.(a, b) ?? world.boxes);
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 70);
let vr = null; // режим очков создаётся после меню
const updateCamera = createCameraRig(camera, world.boxes);
const controls = createTouchControls(document.querySelector('#hud'));
const monsterModel = createMonsterModel(scene);

let self = 'me'; // свой id: в гостях — постоянный id телефона
let net = null;  // null — одиночная игра, { role: 'host' | 'guest', ... }
let me = null;   // свой персонаж
const previous = { ...world.spawn };
const smooth = { ...world.spawn };
const monsterPrevious = { ...monster.pos };
const monsterSmooth = { ...monster.pos };
const ramView = createRamView(scene);
const ramPrevious = { ...ram.pos };
const ramSmooth = { ...ram.pos };
const carPrevious = { ...car.state };
const carSmooth = { ...car.state };
const seatIndex = () => car.seatOf(self);
const downedNow = () => me.vitals.state !== 'alive';

/** Камера и джойстик работают с тем же объектом взгляда, что и мир. */
function linkSelf() {
  me = session.players.get(self);
  if (me.look !== controls.look) {
    Object.assign(controls.look, me.look);
    me.look = controls.look;
  }
}

/** После загрузки или входа: без плавного доезда от старых позиций. */
function snapViews() {
  Object.assign(previous, me.body.pos);
  Object.assign(smooth, me.body.pos);
  Object.assign(monsterPrevious, monster.pos);
  Object.assign(monsterSmooth, monster.pos);
  Object.assign(ramPrevious, ram.pos);
  Object.assign(ramSmooth, ram.pos);
  Object.assign(carPrevious, car.state);
  Object.assign(carSmooth, car.state);
  if (seatIndex() >= 0) {
    const { yaw, pitch } = controls.look;
    controls.drive(true);
    Object.assign(controls.look, { yaw, pitch });
  }
  updateCamera.snap(controls.look);
}

/** Чистый мир с одним своим персонажем. */
function freshWorld() {
  controls.drive(false);
  self = 'me';
  session.clear();
  session.addPlayer(self, settingsColor());
  linkSelf();
  controls.look.yaw = Math.PI / 2; // в начале смотрим на камин
  controls.look.pitch = 0;
}
const hud = document.querySelector('#hud');
const downedScreen = document.querySelector('#downed');

// Фонарик: один прожектор на камере, всегда в сцене (без перекомпиляции шейдеров).
const torchLight = new THREE.SpotLight(0xfff1d0, 0, 22, 0.42, 0.55, 1.4);
torchLight.position.set(0.18, -0.15, 0);
torchLight.target.position.set(0, 0, -5);
camera.add(torchLight, torchLight.target);
scene.add(camera);
const updateHands = createHands(camera);
const syncItems = createItemViews(scene);
const carView = createCarView(scene, QUALITY[booted].liteModels);
const syncPrints = createPrintsView(scene, world.groundAt);
const preview = createAvatar(scene); // персонаж на экране «Персонаж»
const remotes = createRemotes(scene);
const cameraProps = createCameraProps(scene);
const cctv = createCctv(hud, { stand: () => act({ type: 'stand' }) }, document.querySelector('#game'));
const radioUI = createRadioUI(hud, { send: (msg) => act({ type: 'radio', msg }) });
const selfAvatar = createAvatar(scene, 0); // себя видно на камере в кабинете
const atDesk = () => Boolean(me.desk) && !downedNow();

/** Действие своего игрока: в гостях его выполняет хост. */
function act(action) {
  if (net?.role === 'guest') net.client?.act(action);
  else session.act(self, action);
}

const torchButton = document.querySelector('#btn-light');
controls.onLight(() => act({ type: 'torch' }));

const attackButton = document.querySelector('#btn-attack');
/** Удар или выстрел тем, что в руке. false — в руке не оружие. */
function strike() {
  const item = heldItem(me.inventory);
  if (!armedWith(item) || seatIndex() >= 0) return false;
  if (!session.weaponReady(self)) return true;
  if (!gunOf(item)) {
    act({ type: 'attack' });
    updateHands.swing();
    ambience.whoosh();
  } else if (item.ammo > 0) {
    act({ type: 'attack' });
    updateHands.shoot();
  } else if (session.reloadable(me.inventory)) reload();
  else {
    ambience.empty();
    say('Патронов нет');
  }
  return true;
}
function reload() {
  if (seatIndex() >= 0 || downedNow() || me.attackWait > 0 || !session.reloadable(me.inventory)) return;
  act({ type: 'reload' });
  updateHands.reload(GUN.reload);
  ambience.reload(camera.position, camera.position, true);
}
const reloadButton = document.querySelector('#btn-reload');
const ammoText = document.querySelector('#ammo');
const attackIcon = document.querySelector('#attack-icon');
const BLADE = attackIcon.getAttribute('d');
const SIGHT = 'M12 5a7 7 0 100 14 7 7 0 000-14zM12 2v5M12 17v5M2 12h5M17 12h5';
controls.onReload(reload);
const hornButton = document.querySelector('#btn-horn');
const horn = () => seatIndex() === 0 && !downedNow() && act({ type: 'horn' });
controls.onHorn(horn);
controls.onAttack(strike);


const desktop = createDesktopControls(controls, document.querySelector('#hud'), {
  playing: () => mode === 'game' && !bagUI.isOpen() && !mapUI.isOpen(),
  use: () => {
    if (atDesk()) act({ type: 'stand' });
    else if (seatIndex() >= 0) act({ type: 'exit' });
    else useFocused();
  },
  light: () => act({ type: 'torch' }),
  attack: () => strike(),
  reload: () => reload(),
  horn: () => horn(),
  radio: (msg) => net && !atDesk() && radioUI.send(msg),
  // За компьютером клавиши 1 и 2 листают камеры.
  select: (index) => (atDesk() ? cctv.select(index ? 1 : -1) : act({ type: 'select', index })),
  // Колесо перебирает быстрые слоты.
  scroll: (step) => {
    if (atDesk()) return cctv.select(step > 0 ? 1 : -1);
    const from = me.inventory.held ?? (step > 0 ? -1 : 3);
    for (let n = 1; n <= 3; n++) {
      const index = (from + step * n + 6) % 3;
      if (me.inventory.slots[index]) return act({ type: 'select', index });
    }
    return null;
  },
  backpack: () => mode === 'game' && bagUI.toggle(),
  pause: () => {
    if (mode === 'game' && mapUI.isOpen()) mapUI.close();
    else if (mode === 'game' && bagUI.isOpen()) bagUI.close();
    else if (mode === 'game') pause();
    else if (mode === 'paused' && menu.current() === 'pause') resume();
  },
  /** Следующий игрок в режиме наблюдения. */
  next: () => (downedNow() ? spectateNext() : null),
});

const bagUI = createInventoryUI({
  open: () => {
    controls.release();
    desktop.release();
  },
  select: (index) => act({ type: 'select', index }),
  move: (index, to) => act({ type: 'move', index, to }),
  drop: (index) => act({ type: 'drop', index }),
  give: (index) => act({ type: 'give', index }),
  craft: (recipe) => act({ type: 'craft', recipe }),
});

const mapUI = createMapUI({
  open: () => {
    controls.release();
    desktop.release();
  },
});
const mapButton = document.querySelector('#btn-map');
mapButton.addEventListener('click', () => mapUI.toggle());
addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && mode === 'game' && !mapButton.hidden) mapUI.toggle();
  else if (e.code === 'Escape') mapUI.close();
});

/** Карта открыта, пока она при себе и игрок на ногах. */
function updateMap() {
  const has = indexOfKind(me.inventory, 'map') >= 0;
  mapButton.hidden = !has || atDesk();
  if (!mapUI.isOpen()) return;
  if (!has || mode !== 'game' || downedNow()) return mapUI.close();
  const found = home.data.found ?? {};
  const point = (pos) => mapPoint(pos);
  const spot = point(me.body.pos);
  mapUI.draw({
    me: { x: spot.x, z: spot.z, yaw: controls.look.yaw + (seatIndex() >= 0 ? car.state.yaw : 0) },
    allies: session.online().filter((p) => p.id !== self).map((p) => ({ x: point(p.body.pos).x, z: point(p.body.pos).z, color: PLAYER_COLORS[p.color]?.hex ?? '#ffffff' })),
    car: car.state,
    places: BUNKERS.filter((b) => found[b.id]).map((b) => ({ x: b.hatch.x, z: b.hatch.z, name: b.name })),
  });
}

/** Кнопка действия и клавиша E: верстак открывает окно крафта на своём экране. */
function useFocused() {
  if (!focused?.run) return;
  if (focused.key === 'bench') bagUI.openCraft();
  else act({ type: 'use', key: focused.key });
}

// Взаимодействие: двери, вещи, машина, союзники.
const useButton = document.querySelector('#btn-use');
let focused = null;
controls.onUse(useFocused);


const exitButton = document.querySelector('#btn-exit');
exitButton.addEventListener('pointerdown', () => act({ type: 'exit' }));

function updatePrompt() {
  const seated = seatIndex() >= 0;
  exitButton.hidden = !seated || Math.abs(car.state.speed) > 1.5 || downedNow();
  hornButton.hidden = seatIndex() !== 0 || downedNow();
  focused = session.prompt(self);
  useButton.hidden = !focused;
  if (!focused) return;
  useButton.classList.toggle('info', !focused.run);
  // Полоска перевязки прямо на кнопке.
  useButton.classList.toggle('care', focused.progress !== undefined);
  useButton.style.setProperty('--progress', `${Math.round((focused.progress ?? 0) * 100)}%`);
  const name = settings.controls === 'desktop' ? 'E' : vr?.active ? settings.padMap.use : '';
  const key = name && focused.run ? `${name} · ` : '';
  if (useButton.textContent !== key + focused.text) useButton.textContent = key + focused.text;
}

// Строка состояния и короткие сообщения.
const statusBar = document.querySelector('#status');
const toast = document.querySelector('#toast');
let toastTime = 0;
const MESSAGES = {
  outage: 'Молния! Электричество на 5 минут отключено. Без света оно может войти',
  restored: 'Электричество вернулось',
  morning: 'Наступило утро. Ты дожил. В домах снова есть припасы',
  noDawn: 'Солнце не взошло… Эта ночь продлится до следующего утра. Панели молчат — берегите свет',
  sunBack: 'Солнце вернулось. Вы пережили вечную ночь',
  panelsOn: 'Солнечные панели включены',
  panelsFailed: 'Включение панелей прервано',
  lowBattery: 'Аккумулятор почти сел',
  batteryEmpty: 'Аккумулятор пуст. Без света оно может войти в дом',
  fireOut: 'Камин погас — защиты больше нет',
  enraged: 'Не надо было идти за ним…',
  prints: 'Возле дома чьи-то следы…',
};

function say(text) {
  toast.textContent = text;
  toast.classList.add('show');
  toastTime = 3.5;
}

/** Название местности, когда ушли от дома. */
function placeText(pos) {
  const room = roomAt(pos);
  if (room) return ` · ${room.name}`;
  const { x, z } = pos;
  const zone = zoneAt(x, z);
  return zone === 'home' ? '' : ` · ${ZONES[zone].name}`;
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

/** События мира для этого телефона: надписи, звуки, переносы. */
function handle(events) {
  for (const e of events) {
    if (e.to && e.to !== self) continue;
    if (e.type === 'say') say(e.text);
    else if (e.type === 'home') {
      say(MESSAGES[e.name]);
      if (e.name === 'morning' || e.name === 'noDawn') autosaveIn = 0; // новый день — сохраняемся
    } else if (e.type === 'thunder' && !snowy()) { // в метель не гремит
      flash();
      ambience.thunder();
    } else if (e.type === 'scare') {
      const side = camera.matrixWorld.elements; // первый столбец — «вправо»
      ambience.scare(e.kind, e.at, camera.position, { x: side[0], z: side[2] });
    }
    else if (e.type === 'ram') {
      const side = camera.matrixWorld.elements;
      ambience.ram(e.kind, e.at, camera.position, { x: side[0], z: side[2] });
    }
    else if (e.type === 'door') ambience.door(e.open, e.at);
    else if (e.type === 'craft') ambience.craft();
    else if (e.type === 'swing') ambience.swing(e.hit, e.at, camera.position, e.by === self, e.react);
    else if (e.type === 'shot') ambience.shot(e.hit, e.at, camera.position, e.by === self, e.react);
    else if (e.type === 'horn') ambience.horn(e.at, camera.position);
    else if (e.type === 'reload') {
      if (e.by !== self) ambience.reload(e.at, camera.position, false); // свой уже прозвучал
    }
    else if (e.type === 'appeared') Object.assign(monsterPrevious, monster.pos);
    else if (e.type === 'down') {
      bagUI.close();
      mapUI.close();
      controls.stand();
    } else if (e.type === 'teleport') {
      controls.drive(e.seat >= 0);
      controls.stand();
      Object.assign(controls.look, { yaw: e.yaw, pitch: e.pitch });
      Object.assign(previous, me.body.pos);
      updateCamera.snap(controls.look);
    } else if (e.type === 'radio') {
      radioUI.show(e);
      ambience.radio(e.msg);
      if (e.by !== self) say(`${PLAYER_COLORS[e.color].name} ${RADIO[e.msg].toast}`);
    } else if (e.type === 'restart') {
      bagUI.close();
      mapUI.close();
      radioUI.clear();
    }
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
  warmthOverlay.style.opacity = home.warmth(me.body.pos).toFixed(2);
  const d = home.data;
  const hours = String(Math.floor(d.time)).padStart(2, '0');
  const minutes = String(Math.floor((d.time % 1) * 6) * 10).padStart(2, '0');
  const cycle = d.dark ? `Вечная ночь · ${d.night}` : home.isNight() ? `Ночь ${d.night}` : `День ${d.night}`;
  const text = `${cycle} · ${hours}:${minutes} · ${season().weather?.[d.weather] ?? WEATHER[d.weather].name}` +
    ` · Аккумулятор ${batteryText(d)}` +
    placeText(me.body.pos);
  if (statusBar.textContent !== text) statusBar.textContent = text;
  const held = heldItem(me.inventory);
  const lit = held?.kind === 'torch' && held.on;
  const seat = seatIndex();
  torchButton.disabled = downedNow() || (seat < 0 ? indexOfKind(me.inventory, 'torch') < 0 : seat !== 0);
  torchButton.classList.toggle('on', seat < 0 ? lit : car.state.lights);
  const weapon = seat < 0 && !downedNow() ? armedWith(held) : null;
  const gun = weapon ? gunOf(held) : null;
  attackButton.classList.toggle('gun', Boolean(gun));
  const icon = gun ? SIGHT : BLADE;
  if (attackIcon.getAttribute('d') !== icon) attackIcon.setAttribute('d', icon);
  ammoText.hidden = !gun;
  if (gun) {
    const text = `${held.ammo} / ${session.spare(me.inventory)}`;
    if (ammoText.textContent !== text) ammoText.textContent = text;
  }
  reloadButton.hidden = !gun || held.ammo >= GUN.mag || !session.spare(me.inventory);
  reloadButton.classList.toggle('wait', me.attackWait > 0);
  attackButton.hidden = !weapon;
  attackButton.classList.toggle('wait', Boolean(weapon) && !session.weaponReady(self));
  // Случайное событие «мигает свет» задевает и фонарик.
  const blink = director.data.flicker > 0 && Math.sin(performance.now() * 0.043) + Math.sin(performance.now() * 0.017) < -0.3;
  torchLight.intensity = lit ? 30 * Math.min(1, 0.35 + held.charge / 30) * (blink ? 0.12 : 1) : 0;
  if ((toastTime -= dt) <= 0) toast.classList.remove('show');
  updateVitals();
  updateTeam();
}

const bars = ['health', 'stamina', 'torch'].map((n) => document.querySelector(`#bar-${n}`));
const noiseText = document.querySelector('#noise');
const downedTitle = document.querySelector('#downed-title');
const downedTime = document.querySelector('#downed-time');
const restartButton = document.querySelector('#btn-restart');
const spectateButton = document.querySelector('#btn-spectate');
let spectating = null; // id игрока, за которым смотрим после своей смерти

const others = () => [...session.players.values()].filter((p) => p.id !== self && p.online);
const watchable = () => others().filter((p) => p.vitals.state !== 'dead');
function spectateNext() {
  const list = watchable();
  if (!list.length) return;
  const at = list.findIndex((p) => p.id === spectating);
  spectating = list[(at + 1) % list.length].id;
}
spectateButton.addEventListener('click', spectateNext);

const clockText = (seconds) => {
  const left = Math.ceil(seconds);
  return `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
};

function updateVitals() {
  const { vitals, inventory } = me;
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
  const dead = vitals.state === 'dead';
  const list = dead && net ? watchable() : [];
  if (!list.some((p) => p.id === spectating)) spectating = list[0]?.id ?? null;
  downedScreen.classList.toggle('spectate', list.length > 0);
  spectateButton.hidden = list.length < 2;
  if (vitals.state === 'alive') return;
  if (list.length) {
    const watched = list.find((p) => p.id === spectating);
    downedTitle.textContent = 'ТЫ НЕ ДОЖИЛ · НАБЛЮДЕНИЕ';
    downedTime.textContent = `${PLAYER_COLORS[watched.color].name} игрок`;
  } else {
    downedTitle.textContent = dead ? (net ? 'НИКТО НЕ ДОЖИЛ ДО УТРА' : 'ТЫ НЕ ДОЖИЛ ДО УТРА') : 'ТЫ УПАЛ';
    const helper = others().find((p) => p.care?.kind === 'revive' && p.care.target === self);
    downedTime.textContent = dead ? `Ночь ${home.data.night}`
      : helper ? `Тебя поднимают… ${Math.floor((1 - helper.care.left / helper.care.total) * 100)}%`
        : `${clockText(vitals.downLeft)}${net && others().length ? ' · ждите помощи' : ''}`;
  }
  // В комнате ночь перезапускает только хост и только когда не осталось никого.
  restartButton.hidden = !dead || list.length > 0 || net?.role === 'guest';
}

const team = document.querySelector('#team');
let teamText = '';

function updateTeam() {
  const rows = net ? others().map((p) => ({
    color: PLAYER_COLORS[p.color].hex,
    text: p.vitals.state === 'dead' ? 'погиб'
      : p.vitals.state === 'downed' ? `лежит ${clockText(p.vitals.downLeft)}` : `${p.vitals.health} HP`,
  })) : [];
  team.hidden = !rows.length;
  const next = JSON.stringify(rows);
  if (next === teamText) return;
  teamText = next;
  team.replaceChildren(...rows.map((row) => {
    const li = document.createElement('li');
    li.textContent = row.text;
    li.style.setProperty('--tint', row.color);
    return li;
  }));
}

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ——— Меню, настройки и сохранения ———
const slots = createSlots(storage);
const LOOK_BASE = LOOK.sensitivity;
let mode = 'menu'; // menu | game | paused
let slot = null;
let autosaveIn = 60;

const fpsLabel = document.querySelector('#fps');
const pauseNote = document.querySelector('#pause-note');

let applied = null;
let scale = 1;

/** Разрешение картинки с учётом автоподстройки. */
function sharpness() {
  const glasses = vr?.active ? VR_QUALITY[settings.vrQuality].pixels : 1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[settings.quality].pixelRatio) * scale * glasses);
  resize();
}

function applySettings() {
  const quality = QUALITY[settings.quality];
  LOOK.sensitivity = LOOK_BASE * settings.sensitivity;
  ambience.setVolumes({
    master: settings.master, ambient: settings.ambient, monsters: settings.monsters,
    effects: settings.sfx, music: settings.music,
  });
  ambience.setSpatial(settings.spatial);
  // Качество пересобирает шейдеры, поэтому только когда оно действительно сменилось.
  if (settings.quality !== applied) {
    applied = settings.quality;
    autoScale.reset();
    scale = 1;
    camera.far = quality.far;
    setQuality(quality);
    remotes.setMaxLights(quality.friendLights);
  }
  sharpness();
  menu.quality(quality.hint, needsRestart(booted, settings.quality) || resolveSeason(settings) !== bootSeason);
  const picked = SEASONS[resolveSeason(settings)].name;
  menu.season(settings.seasonMode === 'custom' ? `Выбрано: ${picked}` : `Сейчас по календарю: ${picked}`);
  fpsLabel.hidden = !settings.showFps;
  const pc = settings.controls === 'desktop';
  desktop.setEnabled(pc);
  hud.classList.toggle('desktop', pc);
}

const settingsColor = () => settings.color;

/** Сохраняет идущую игру в её слот. Гость не сохраняет: мир принадлежит хосту. */
function save() {
  if (slot === null || mode === 'menu' || net?.role === 'guest') return false;
  autosaveIn = 60;
  return net
    ? slots.write('lan', slot, captureRoom(session, net.roster, self))
    : slots.write('solo', slot, capture(playerGame(session, me)));
}

function setMode(next) {
  mode = next;
  hud.hidden = next !== 'game';
  if (next !== 'game') {
    controls.release();
    desktop.release();
    bagUI.close();
    mapUI.close();
  }
  if (next === 'menu') downedScreen.hidden = true;
  if (next === 'menu' || (next === 'paused' && !net)) ambience.carStop();
  accumulator = 0;
  refreshLight();
}

function startGame() {
  preview.show(false);
  menu.show(null);
  snapViews();
  setMode('game');
}

/** Новая или сохранённая игра. false — сохранение не читается. */
function load(kind, index) {
  const existing = slots.read(kind, index);
  freshWorld();
  slot = index;
  if (!existing || existing.damaged) return { me: settings.color };
  try {
    if (kind === 'lan') {
      const roster = applyRoom(session, existing, self);
      linkSelf();
      roster[self] = settings.color;
      me.color = settings.color;
      return roster;
    }
    const loaded = apply(playerGame(session, me), existing);
    me.inventory = loaded.inventory;
    me.vitals = loaded.vitals;
    controls.crouch(loaded.crouching);
  } catch (error) {
    console.error('Сохранение повреждено', error);
    slot = null; // чужой слот не перезаписываем
    return null;
  }
  return { me: settings.color };
}

// ——— Игра по Wi-Fi ———
const lan = createLan();
let myIps = [];
let roomRefresh = 0;
let joining = 0;

/** Постоянный id телефона: по нему хост узнаёт вернувшегося игрока. */
function playerId() {
  const key = 'nightfall.playerId';
  let id = null;
  try {
    id = storage.getItem(key);
  } catch { /* без памяти id будет временным */ }
  if (!id) {
    id = `p-${Math.random().toString(36).slice(2, 12)}`;
    try {
      storage.setItem(key, id);
    } catch { /* см. выше */ }
  }
  return id;
}

const roomInfo = () => JSON.stringify({ v: PROTOCOL, night: home.data.night, players: session.online().length });

function roomText() {
  const where = net.role === 'host'
    ? myIps.length ? `IP комнаты: ${myIps.join(' или ')}` : 'Нет Wi-Fi: включите сеть или точку доступа'
    : `Подключено к ${net.ip}`;
  return `${where} · игроков ${session.online().length}/4`;
}

async function hostGame(index) {
  const roster = load('lan', index);
  if (!roster) return;
  try {
    myIps = await lan.host(roomInfo());
  } catch (error) {
    console.error(error);
    slot = null;
    menu.show('lan');
    return;
  }
  const host = createHost({ session, roster, selfId: self, transport: lan.transport });
  net = { role: 'host', host, roster };
  lan.on({
    message: (peer, data) => host.message(peer, data),
    peer: (peer, open) => { if (!open) host.closed(peer); },
  });
  startGame();
  save();
  say(myIps.length ? `Комната открыта · IP ${myIps[0]}` : 'Нет Wi-Fi: друзья не смогут подключиться');
}

/** Уйти из комнаты и вернуться в меню. reason — что пошло не так. */
function leaveNet(reason) {
  joining += 1;
  const old = net;
  if (!old) return;
  if (old.role === 'host') {
    save();
    old.host.close();
  } else old.client?.close();
  net = null;
  lan.on({});
  lan.stop();
  remotes.disable();
  slot = null;
  freshWorld();
  setMode('menu');
  if (reason) {
    menu.show('join');
    menu.joinStatus(reason);
  } else menu.show('main');
}

async function joinGame(ip) {
  if (!/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) return menu.joinStatus('IP выглядит так: 192.168.0.5');
  leaveJoin();
  const attempt = joining;
  menu.joinStatus(`Подключаюсь к ${ip}…`);
  const connection = { role: 'guest', ip, client: null };
  let failed = null;
  const fail = (reason) => {
    failed = reason;
    if (attempt !== joining) return;
    if (net === connection) leaveNet(reason);
    else {
      joining += 1;
      lan.stop();
      menu.joinStatus(reason);
    }
  };
  lan.on({
    message: (_, data) => connection.client?.message(data),
    peer: (_, open) => { if (!open) fail('Связь с хостом потеряна'); },
  });
  try {
    await lan.join(ip);
  } catch {
    return fail('Нет ответа. Проверьте IP и что телефоны в одной сети');
  }
  if (attempt !== joining || failed) return;
  const id = playerId();
  connection.client = createClient({
    session,
    id,
    color: settings.color,
    transport: { send: (_, data) => lan.transport.send('host', data) },
    on: {
      welcome() {
        net = connection;
        self = id;
        me = null;
        linkSelf();
        slot = null;
        startGame();
        say('Ты в комнате');
      },
      events: handle,
      rejected: fail,
    },
  });
  connection.client.start();
  setTimeout(() => {
    if (attempt === joining && net !== connection) fail('Хост не отвечает');
  }, 6000);
}

/** Отменить поиск или незаконченное подключение. */
function leaveJoin() {
  joining += 1;
  if (!net) {
    lan.on({ room: foundRoom });
    lan.stop();
  }
}

function foundRoom(ip, text) {
  let info = {};
  try {
    info = JSON.parse(text);
  } catch { /* комната без описания */ }
  menu.room(ip, info);
}

let searching = 0;
function find() {
  lan.on({ room: foundRoom });
  clearInterval(searching);
  let tries = 0;
  const look = async () => {
    if (menu.current() !== 'join') return clearInterval(searching);
    lan.discover();
    if (++tries <= 2 || menu.hasRooms()) return;
    const ips = await lan.addresses().catch(() => []);
    // Пока ждали адрес, комната могла найтись или игрок уже подключается.
    if (menu.current() === 'join' && !menu.hasRooms() && !net) menu.joinStatus(searchHint(ips));
  };
  searching = setInterval(look, 2500);
  lan.discover();
}

function play(kind, index) {
  if (kind === 'lan') return hostGame(index);
  if (!load('solo', index)) return;
  startGame();
  save();
}

function pause() {
  if (mode !== 'game') return;
  setMode('paused');
  save();
  pauseNote.textContent = '';
  menu.pauseRoom(net ? roomText() : '', net?.role !== 'guest');
  menu.show('pause');
}

function resume() {
  menu.show(null);
  setMode('game');
}

/** Быстрый слот по кругу: крестовина геймпада. */
function cycleSlot(step) {
  const from = me.inventory.held ?? (step > 0 ? -1 : 3);
  for (let n = 1; n <= 3; n++) {
    const index = (from + step * n + 6) % 3;
    if (me.inventory.slots[index]) return act({ type: 'select', index });
  }
  return null;
}

/** То же, что кнопка «действие» и клавиша E. */
function interact() {
  if (atDesk()) act({ type: 'stand' });
  else if (seatIndex() >= 0) act({ type: 'exit' });
  else useFocused();
}

const PAD_PRESS = {
  jump: () => controls.jump(),
  crouch: () => controls.toggleCrouch(),
  use: interact,
  torch: () => act({ type: 'torch' }),
  extra: () => (seatIndex() === 0 ? horn() : reload()),
  attack: () => { if (!strike()) interact(); },
  pause: () => pause(),
  menu: () => bagUI.toggle(),
};

/** Кнопка слоя меню: часть слушает касание, часть — щелчок. */
function tap(selector) {
  const el = document.querySelector(selector);
  if (!el) return;
  el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 99 }));
  el.click();
}

const menu = createMenu({
  lan: lan.available,
  slots: (kind) => slots.list(kind),
  play,
  remove: (kind, index) => slots.remove(kind, index),
  find,
  join: joinGame,
  leaveJoin,
  resume,
  save() {
    pauseNote.textContent = save() ? 'Игра сохранена' : 'Не удалось сохранить';
  },
  exit() {
    if (net) return leaveNet();
    save();
    slot = null;
    setMode('menu');
    menu.show('main');
  },
  settings: () => settings,
  change: changeSetting,
});

function changeSetting(key, value) {
  settings = normalize({ ...settings, [key]: value });
  saveSettings(storage, settings);
  applySettings();
}

vr = createVr({
  renderer,
  scene,
  camera,
  settings: () => settings,
  change: changeSetting,
  mode: () => mode,
  changed: sharpness,
  wake: () => ambience.wake(),
  game: {
    move: (x, y) => controls.pad(x, y),
    turn: (yaw, pitch) => (mode === 'game' ? controls.spin(yaw, pitch) : null),
    run: (on) => controls.padRun(on),
    press: (action) => PAD_PRESS[action]?.(),
    dpad(side) {
      if (atDesk()) {
        if (side === 'left' || side === 'right') cctv.select(side === 'left' ? -1 : 1);
      } else if (side === 'left' || side === 'right') cycleSlot(side === 'left' ? -1 : 1);
      else if (side === 'up' && net) tap('#btn-radio');
      else if (side === 'down' && downedNow()) spectateNext();
    },
  },
  menu: {
    back(layer) {
      if (layer?.id === 'craft') tap('#craft-close');
      else if (layer?.id === 'backpack') tap('#bag-close');
      else if (layer?.id === 'radio-menu') layer.hidden = true;
      else if (layer?.id === 'menu') {
        if (menu.current() === 'pause') resume();
        else tap('#menu [data-screen]:not([hidden]) .back');
      }
    },
    pause() {
      if (mode === 'game' && bagUI.isOpen()) bagUI.close();
      else if (mode === 'game') pause();
      else if (mode === 'paused' && menu.current() === 'pause') resume();
    },
  },
});

// Где стоит персонаж в меню: перед калиткой, дом за спиной.
const STAGE = { x: 0.6, z: 0.4 };

document.querySelector('#btn-pause').addEventListener('click', pause);
restartButton.addEventListener('click', () => {
  session.restart();
  const events = session.drain();
  handle(events);
  net?.host?.publish(events);
  save();
});
// Свернули игру: одиночная встаёт на паузу, хост сохраняет комнату.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (net) save();
  else pause();
});
window.addEventListener('pagehide', save);

// Фон меню: настоящий дом в вечернем лесу.
const menuHome = {
  data: { time: 20.1, weather: 'clear', fuel: 200, battery: 100, docked: [], outage: 0 },
  isDay: () => false,
  skyHour: () => 20.1,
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
  monsterModel.silhouette(null, 0, me.body.pos, dt);
  ramView.update({ state: 'away' }, ram.pos, dt);
  syncPrints(director.data.prints);
  carView.update(car.state, car.state, { dt });
  syncItems([], menuHome.data.docked);
  torchLight.intensity = dressing ? 9 : 0; // мягкая подсветка персонажа
  updateHands(null, dt, me.body, 1);
  updateScene(t, dt, camera, menuHome);
  ambience.menu(dt);
}

let frames = 0;
let busy = 0; // сколько миллисекунд процессор занят кадрами
let framesAt = performance.now();

function countFrame(now) {
  frames += 1;
  if (now - framesAt < 500) return;
  const fps = (frames * 1000) / (now - framesAt);
  // Подробности помогают понять, что тормозит: вызовы отрисовки, треугольники, время кадра.
  const { calls = 0, triangles = 0 } = renderer.info?.render ?? {};
  fpsLabel.textContent = `${Math.round(fps)} FPS · ${calls} выз · ${Math.round(triangles / 1000)}т · ${Math.round(busy / frames)} мс`;
  busy = 0;
  // Долгая пауза (свернули игру) — не повод снижать чёткость.
  if (mode === 'game' && now - framesAt < 1500 && QUALITY[settings.quality].adaptive) {
    const next = autoScale.sample(fps, settings.fps);
    if (next !== scale) {
      scale = next;
      sharpness();
    }
  }
  frames = 0;
  framesAt = now;
}

let last = performance.now();
let accumulator = 0;
let promptAt = 0;

// Заставка уходит, когда мир уже нарисован: первые кадры самые долгие (компилируются шейдеры).
const loading = document.querySelector('#loading');
let bootFrames = 0;

function finishLoading() {
  if (bootFrames > 2 || ++bootFrames <= 2) return;
  loading.addEventListener('transitionend', () => loading.remove(), { once: true });
  loading.classList.add('done');
}

const IDLE = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };
const spectator = { yaw: 0, pitch: 0, pos: null };

/** Глаза того, за кем наблюдаем. */
function spectate(target, dt) {
  const seat = car.state.seats.indexOf(target.id);
  const pose = netPose(target.id);
  const look = pose ?? target.look;
  const base = seat >= 0 ? toWorld(carSmooth, SEATS[seat].x, SEATS[seat].z) : pose ?? target.body.pos;
  const height = seat >= 0 ? EYE : target.vitals.state === 'downed' ? 0.35
    : target.body.crouching ? PLAYER.crouchEye : PLAYER.standEye;
  const yaw = look.yaw + (seat >= 0 ? carSmooth.yaw : 0);
  const goal = { x: base.x, y: base.y + height, z: base.z };
  if (!spectator.pos || Math.hypot(goal.x - spectator.pos.x, goal.z - spectator.pos.z) > 3) {
    Object.assign(spectator, { pos: goal, yaw, pitch: look.pitch });
  }
  const k = 1 - Math.exp(-14 * dt);
  for (const axis of ['x', 'y', 'z']) spectator.pos[axis] += (goal[axis] - spectator.pos[axis]) * k;
  spectator.yaw += Math.atan2(Math.sin(yaw - spectator.yaw), Math.cos(yaw - spectator.yaw)) * k;
  spectator.pitch += (look.pitch - spectator.pitch) * k;
  camera.position.set(spectator.pos.x, spectator.pos.y, spectator.pos.z);
  camera.rotation.set(spectator.pitch, spectator.yaw, 0);
}

/** Плавное положение другого игрока в сетевой игре. */
const netPose = (id) => (net?.role === 'host' ? net.host.pose(id) : net?.client?.pose(id)) ?? null;

function tick(command) {
  const guest = net?.role === 'guest';
  Object.assign(previous, me.body.pos);
  if (guest) {
    // Двери и своё движение считаем на месте, остальной мир приходит от хоста.
    Object.assign(carPrevious, car.state);
    world.doors.update(TICK, seatIndex() >= 0 ? car.bodyPoints() : [me.body, ...car.bodyPoints()]);
    const drive = seatIndex() === 0 && !downedNow()
      ? { throttle: command.moveY, steer: command.moveX } : { throttle: 0, steer: 0 };
    net.client.drive(TICK, drive);
    session.stepLocal(self, command, TICK); // в машине садимся уже по новому её положению
    net.client.tick(TICK, drive);
    return;
  }
  Object.assign(ramPrevious, ram.pos);
  Object.assign(monsterPrevious, monster.pos);
  Object.assign(carPrevious, car.state);
  session.step(TICK, { [self]: command });
  const events = session.drain();
  handle(events);
  if (net) {
    net.host.publish(events);
    net.host.tick(TICK);
    if ((roomRefresh -= TICK) <= 0) {
      roomRefresh = 2;
      lan.setInfo(roomInfo());
      if (mode === 'paused') menu.pauseRoom(roomText(), true);
    }
  }
}

/** Отрисовка кадра. На слабых телефонах выключенный фонарь не должен стоить ничего. */
function draw(started) {
  if (QUALITY[booted].liteModels) torchLight.visible = torchLight.intensity > 0;
  if (!vr.render()) renderer.render(scene, camera);
  busy += performance.now() - started;
}

// Физика идёт с фиксированным шагом, картинка интерполируется между тиками.
renderer.setAnimationLoop((now) => {
  // Ограничение кадров: бережёт батарею и греет меньше.
  if (settings.fps === 30 && now - last < 1000 / 30 - 2) return;
  const dt = Math.min(Math.max((now - last) / 1000, 0), 0.1);
  last = now;
  const started = performance.now();
  countFrame(now);
  finishLoading();
  vr.frame(dt);
  vr.lens(dt);
  // В комнате мир не останавливается, пока открыто меню. Одиночная игра ждёт и геймпад.
  if (!net && (mode !== 'game' || vr.waiting)) {
    if (mode === 'menu') renderMenu(now, dt);
    else accumulator = 0;
    draw(started);
    return;
  }
  if (net?.role !== 'guest' && (autosaveIn -= dt) <= 0) save();
  accumulator += dt;
  while (accumulator >= TICK) {
    tick(mode === 'game' && !vr.waiting ? controls.readCommand() : { ...IDLE, yaw: controls.look.yaw });
    accumulator -= TICK;
  }
  const guest = net?.role === 'guest';
  const a = accumulator / TICK;
  for (const axis of ['x', 'y', 'z']) smooth[axis] = previous[axis] + (me.body.pos[axis] - previous[axis]) * a;
  // Чужое у гостя берётся из буфера сети; свою машину за рулём считаем сами.
  const netMonster = guest ? netPose('monster') : null;
  const netCar = guest && !net.client.driving() ? netPose('car') : null;
  const netRam = guest ? netPose('ram') : null;
  for (const axis of ['x', 'y', 'z']) {
    ramSmooth[axis] = netRam ? netRam[axis]
      : guest ? ram.pos[axis] : ramPrevious[axis] + (ram.pos[axis] - ramPrevious[axis]) * a;
  }
  for (const axis of ['x', 'y', 'z']) {
    monsterSmooth[axis] = netMonster ? netMonster[axis]
      : guest ? monster.pos[axis]
        : monsterPrevious[axis] + (monster.pos[axis] - monsterPrevious[axis]) * a;
  }
  for (const key of ['x', 'y', 'z', 'yaw']) {
    carSmooth[key] = netCar ? netCar[key] : carPrevious[key] + (car.state[key] - carPrevious[key]) * a;
  }
  monsterModel.update(netMonster ? { ...monster, yaw: netMonster.yaw } : monster, monsterSmooth, dt);
  ramView.update(netRam ? { ...ram, yaw: netRam.yaw } : ram, ramSmooth, dt);
  // На камерах только настоящие монстры: видение-силуэт туда не попадает.
  const spot = atDesk() ? null : director.data.silhouette;
  monsterModel.silhouette(spot, spot ? world.groundAt(spot.x, spot.z) : 0, me.body.pos, dt);
  syncPrints(director.data.prints);
  const wet = world.wet();
  carView.update(carSmooth, car.state, { dt, wet });
  if (now - promptAt >= 100) {
    promptAt = now;
    updatePrompt();
  }
  const watched = me.vitals.state === 'dead' && spectating ? session.players.get(spectating) : null;
  if (watched) spectate(watched, dt);
  else if (seatIndex() >= 0) {
    const seatPose = SEATS[seatIndex()];
    const eye = toWorld(carSmooth, seatPose.x, seatPose.z - 0.04, EYE);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(controls.look.pitch, carSmooth.yaw + controls.look.yaw, 0);
  } else if (atDesk()) {
    const time = home.skyHour();
    cctv.update(camera, controls.look, dt, {
      t: home.data.clock, powered: home.camerasOn(), night: nightVision(time), charge: home.data.pcBattery,
      time: `${String(Math.floor(time)).padStart(2, '0')}:${String(Math.floor((time % 1) * 60)).padStart(2, '0')}`,
    });
  } else updateCamera(me.body, smooth, controls.look, dt, downedNow());
  if (!atDesk()) cctv.close();
  // Поворот камеры видят все: сидящий сообщает его хозяину мира.
  me.pan = atDesk() ? { index: cctv.index, angle: cctv.pan } : null;
  const pan = atDesk() ? me.pan : home.data.pan;
  cameraProps.update(home.data.clock, camera.position, home.camerasOn(), pan && { index: pan.index, pan: pan.angle });
  selfAvatar.show(atDesk());
  if (atDesk()) {
    selfAvatar.setColor(me.color);
    selfAvatar.root.position.set(DESK.seat.x, DESK.seat.y + 0.05, DESK.seat.z);
    selfAvatar.root.rotation.y = DESK.yaw;
    selfAvatar.update({ seated: true }, dt);
  }
  if (net) remotes.update(session, self, carSmooth, dt, watched?.id ?? null, netPose);
  updateStatus(dt);
  updateMap();
  bagUI.render(me.inventory, Boolean(session.giveTarget(self)), seatIndex() < 0 && benchNear(me.body.pos));
  syncItems(items.state.dropped, home.data.docked, camera.position);
  const held = seatIndex() >= 0 || atDesk() ? null : heldItem(me.inventory);
  const glow = held?.on || home.powered() ? 0.8 : home.isDay() ? 0.6 : 0.16;
  updateHands.tint(me.color);
  updateHands(me.vitals.state === 'alive' ? held : null, dt, me.body, glow);
  if (atDesk()) torchLight.intensity = 0;
  // Ночной режим камер: картинка светлее, так же плавно, как и зеленеет.
  const boost = atDesk() && home.camerasOn() ? 1 + 2.2 * nightVision(home.skyHour()) : 1;
  updateScene(now / 1000, dt, camera, home, director.data.flicker, boost);
  {
    // Метки друзей: где они на экране при нынешнем взгляде камеры.
    const m = camera.matrixWorld.elements;
    radioUI.update(dt, Boolean(net) && me.vitals.state !== 'dead', {
      x: camera.position.x, y: camera.position.y, z: camera.position.z,
      yaw: Math.atan2(m[8], m[10]), pitch: Math.asin(Math.max(-1, Math.min(1, -m[9]))),
      fov: camera.fov, aspect: camera.aspect,
    });
  }
  // Первый столбец матрицы камеры — «вправо»: по нему звуки расходятся по ушам.
  const side = camera.matrixWorld.elements;
  // Слышно всегда там, где сидит игрок, а не там, где камера.
  ambience.update(dt, atDesk() ? me.body.pos : camera.position, home, { x: side[0], z: side[2] });
  ambience.creatures(dt, {
    monster: { pos: monsterSmooth, state: monster.state },
    ram: { pos: ramSmooth, state: ram.state },
    players: [...session.players.values()]
      .filter((p) => p.online && p.vitals.state === 'alive' && car.seatOf(p.id) < 0 && !p.desk)
      .map((p) => ({
        id: p.id, self: p.id === self, crouching: p.body.crouching,
        pos: p.id === self ? smooth : netPose(p.id) ?? p.body.pos,
      })),
  });
  ambience.car(dt, car.state, camera.position, {
    right: { x: side[0], z: side[2] }, inside: seatIndex() >= 0, wet,
    surface: surfaceAt(car.state.x, car.state.z, wet),
  });
  draw(started);
});

applySettings();
freshWorld();
hud.hidden = true;
menu.show('main');
