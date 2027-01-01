// Мышь и клавиатура. Ничего не знает о мире: передаёт нажатия в общее управление.
// Мышь «захватывается», чтобы камера крутилась без края экрана: в браузере это Pointer Lock,
// в приложении — модуль Mouse (resources/android/java/MousePlugin.java).
import { Capacitor, registerPlugin } from '@capacitor/core';

const MOVE = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

/**
 * actions: { playing(), use(), light(), select(i), backpack(), pause(), next() }
 * playing() — идёт ли игра (не меню и не пауза).
 */
export function createDesktopControls(controls, surface, actions) {
  const native = Capacitor.isNativePlatform();
  const plugin = registerPlugin('Mouse');
  const down = new Set();
  let enabled = false;
  let captured = false;
  // Пока мышь захвачена, подсказка «щёлкни» не нужна.
  const mark = (on) => {
    captured = on;
    surface.classList.toggle('captured', on);
  };

  function movement() {
    let x = 0;
    let y = 0;
    for (const code of down) {
      x += MOVE[code]?.[0] ?? 0;
      y += MOVE[code]?.[1] ?? 0;
    }
    controls.keys(Math.sign(x), Math.sign(y));
  }

  function capture() {
    if (!enabled || !actions.playing()) return;
    mark(true);
    if (native) plugin.capture().catch(() => mark(false));
    else surface.requestPointerLock?.()?.catch?.(() => mark(false));
  }

  function release() {
    mark(false);
    if (native) plugin.release().catch(() => {});
    else if (document.pointerLockElement) document.exitPointerLock();
  }

  function forget() {
    down.clear();
    controls.keys(0, 0);
    controls.hold('run', false);
  }

  /** Кнопка мыши при захваченном курсоре: левая — удар или действие, правая — фонарик. */
  function button(which) {
    if (!actions.playing()) return;
    if (which === 0) {
      // С оружием в руке левая кнопка бьёт, действие остаётся на E.
      if (!actions.attack()) actions.use();
      actions.next();
    } else if (which === 2) actions.light();
  }

  const KEYS = {
    Space: () => controls.jump(),
    KeyC: () => controls.toggleCrouch(),
    ControlLeft: () => controls.toggleCrouch(),
    KeyE: () => actions.use(),
    KeyF: () => actions.light(),
    KeyR: () => actions.reload(),
    KeyH: () => actions.horn(),
    Digit1: () => actions.select(0),
    Digit2: () => actions.select(1),
    Digit3: () => actions.select(2),
    KeyN: () => actions.next(),
    KeyZ: () => actions.radio('here'),
    KeyX: () => actions.radio('help'),
    KeyV: () => actions.radio('run'),
  };

  window.addEventListener('keydown', (e) => {
    if (!enabled || e.target.tagName === 'INPUT') return;
    // Esc и Tab не должны уходить дальше: на Android это «назад» и переход по кнопкам.
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      if (!e.repeat) actions.pause();
      return;
    }
    if (e.code === 'Tab' || e.code === 'KeyI') {
      e.preventDefault();
      if (!e.repeat) actions.backpack();
      return;
    }
    if (!actions.playing()) return;
    if (MOVE[e.code]) {
      down.add(e.code);
      movement();
    } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') controls.hold('run', true);
    else if (KEYS[e.code] && !e.repeat) KEYS[e.code]();
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (down.delete(e.code)) movement();
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') controls.hold('run', false);
  });
  window.addEventListener('blur', () => {
    mark(false);
    forget();
  });
  document.addEventListener('visibilitychange', () => {
    mark(false);
    forget();
  });

  // Щелчок по игровому полю захватывает мышь. Палец захват не включает.
  surface.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || e.target.closest('button')) return;
    if (captured && !native && document.pointerLockElement) return;
    capture();
  });
  surface.addEventListener('contextmenu', (e) => e.preventDefault());

  if (native) {
    plugin.addListener('mouse', (e) => enabled && actions.playing() && controls.turn(e.dx, e.dy));
    plugin.addListener('button', (e) => enabled && button(e.button));
    plugin.addListener('wheel', (e) => enabled && actions.playing() && actions.scroll(e.step));
  } else {
    document.addEventListener('mousemove', (e) => {
      if (enabled && document.pointerLockElement && actions.playing()) controls.turn(e.movementX, e.movementY);
    });
    document.addEventListener('mousedown', (e) => {
      if (enabled && document.pointerLockElement) button(e.button);
    });
    document.addEventListener('wheel', (e) => {
      if (enabled && document.pointerLockElement && actions.playing()) actions.scroll(Math.sign(e.deltaY));
    });
    // Браузер забирает курсор по Esc сам — это тоже пауза.
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement || !captured) return;
      mark(false);
      if (enabled && actions.playing()) actions.pause();
    });
  }

  return {
    setEnabled(on) {
      enabled = on;
      if (!on) {
        release();
        forget();
      }
    },
    /** Игра встала (меню, пауза, рюкзак): отпустить курсор и клавиши. */
    release() {
      release();
      forget();
    },
  };
}
