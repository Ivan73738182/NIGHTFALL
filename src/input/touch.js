import { LOOK } from '../config.js';

const STICK_RADIUS = 56;
const DEAD_ZONE = 0.12;
const MOUSE_SCALE = 0.55; // мышь проходит больше пикселей, чем палец

/** Сенсорное управление. Отдаёт только команды и ничего не знает о физике. */
export function createTouchControls(root) {
  const $ = (s) => root.querySelector(s);
  const zone = $('#move-zone');
  const stick = $('#stick');
  const knob = $('#knob');
  const look = { yaw: 0, pitch: 0 };
  const held = { run: false, crouch: false, jump: false };
  const move = { x: 0, y: 0 };
  let jumpQueued = false;
  const keys = { x: 0, y: 0, run: false }; // клавиатура складывается с сенсором
  const pad = { x: 0, y: 0, run: false };  // и геймпад
  let stickId = null;
  let origin = null;
  const lookPointers = new Map();
  const releases = [];

  function resetStick() {
    stickId = null;
    move.x = move.y = 0;
    knob.style.transform = '';
    stick.style.left = stick.style.top = '';
    stick.classList.remove('active');
  }

  function dragStick(e) {
    let dx = e.clientX - origin.x;
    let dy = e.clientY - origin.y;
    const len = Math.hypot(dx, dy);
    if (len > STICK_RADIUS) {
      dx *= STICK_RADIUS / len;
      dy *= STICK_RADIUS / len;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const power = Math.min(len / STICK_RADIUS, 1);
    const scaled = power < DEAD_ZONE ? 0 : (power - DEAD_ZONE) / (1 - DEAD_ZONE);
    const norm = Math.hypot(dx, dy) || 1;
    move.x = (dx / norm) * scaled;
    move.y = (-dy / norm) * scaled;
  }

  zone.addEventListener('pointerdown', (e) => {
    if (stickId !== null) return;
    stickId = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    origin = { x: e.clientX, y: e.clientY };
    stick.style.left = `${e.clientX}px`;
    stick.style.top = `${e.clientY}px`;
    stick.classList.add('active');
    dragStick(e);
  });
  zone.addEventListener('pointermove', (e) => e.pointerId === stickId && dragStick(e));
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    zone.addEventListener(type, (e) => e.pointerId === stickId && resetStick());
  }

  // Свайп работает и начатый на кнопке: можно бежать и крутить камеру одним пальцем.
  function bindLook(el, onDown, onUp) {
    let id = null;
    const release = () => {
      if (id === null) return;
      lookPointers.delete(id);
      id = null;
      onUp?.();
    };
    releases.push(release);
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId;
      el.setPointerCapture(id);
      lookPointers.set(id, { x: e.clientX, y: e.clientY });
      onDown?.();
    });
    el.addEventListener('pointermove', (e) => {
      const last = e.pointerId === id && lookPointers.get(id);
      if (!last) return;
      look.yaw -= (e.clientX - last.x) * LOOK.sensitivity;
      look.pitch -= (e.clientY - last.y) * LOOK.sensitivity;
      look.pitch = Math.max(-LOOK.maxPitch, Math.min(LOOK.maxPitch, look.pitch));
      lookPointers.set(id, { x: e.clientX, y: e.clientY });
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(type, (e) => e.pointerId === id && release());
    }
  }

  bindLook($('#look-zone'));
  let onUse = null;
  let onLight = null;
  let onAttack = null;
  let onReload = null;
  let onHorn = null;
  $('#btn-horn').addEventListener('pointerdown', () => onHorn?.());
  $('#btn-reload').addEventListener('pointerdown', () => onReload?.());
  $('#btn-attack').addEventListener('pointerdown', () => onAttack?.());
  $('#btn-use').addEventListener('pointerdown', () => onUse?.());
  $('#btn-light').addEventListener('pointerdown', () => onLight?.());
  for (const name of ['run', 'crouch', 'jump']) {
    const button = $(`#btn-${name}`);
    bindLook(
      button,
      () => {
        // Присед переключается нажатием, остальное — пока держишь.
        held[name] = name === 'crouch' ? !held.crouch : true;
        if (name === 'jump') jumpQueued = true;
        button.classList.toggle('pressed', held[name]);
      },
      () => {
        if (name === 'crouch') return;
        held[name] = false;
        button.classList.remove('pressed');
      },
    );
  }

  // Свернули игру — отпускаем всё, чтобы персонаж не бежал сам.
  const releaseAll = () => {
    resetStick();
    releases.forEach((r) => r());
    jumpQueued = false;
  };
  window.addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', releaseAll);
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    look,
    release: releaseAll,
    /** Левый стик геймпада: x — вправо, y — вперёд. */
    pad(x, y) {
      pad.x = x;
      pad.y = y;
    },
    padRun(on) {
      pad.run = on;
    },
    /** Поворот взгляда на угол в радианах. */
    spin(yaw, pitch) {
      look.yaw += yaw;
      look.pitch = Math.max(-LOOK.maxPitch, Math.min(LOOK.maxPitch, look.pitch + pitch));
    },
    keys(x, y) {
      keys.x = x;
      keys.y = y;
    },
    hold(name, on) {
      if (name === 'run') keys.run = on;
    },
    jump() {
      jumpQueued = true;
    },
    toggleCrouch() {
      this.crouch(!held.crouch);
    },
    /** Смещение мыши в пикселях. */
    turn(dx, dy) {
      look.yaw -= dx * LOOK.sensitivity * MOUSE_SCALE;
      look.pitch = Math.max(-LOOK.maxPitch, Math.min(LOOK.maxPitch, look.pitch - dy * LOOK.sensitivity * MOUSE_SCALE));
    },
    crouch(on) {
      held.crouch = on;
      $('#btn-crouch').classList.toggle('pressed', on);
    },
    /** В машине остаются только джойстик, обзор и фары. */
    drive(on) {
      releaseAll();
      held.run = held.jump = false;
      this.stand();
      root.classList.toggle('driving', on);
    },
    stand() {
      held.crouch = false;
      $('#btn-crouch').classList.remove('pressed');
    },
    onHorn(handler) {
      onHorn = handler;
    },
    onReload(handler) {
      onReload = handler;
    },
    onAttack(handler) {
      onAttack = handler;
    },
    onLight(handler) {
      onLight = handler;
    },
    onUse(handler) {
      onUse = handler;
    },
    /** Команда на один тик; прыжок срабатывает один раз на нажатие. */
    readCommand() {
      const jump = jumpQueued;
      jumpQueued = false;
      return {
        moveX: pad.x || keys.x || move.x, moveY: pad.y || keys.y || move.y, yaw: look.yaw,
        run: held.run || keys.run || pad.run, crouch: held.crouch, jump,
      };
    },
  };
}
