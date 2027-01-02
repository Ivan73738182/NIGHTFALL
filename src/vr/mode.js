// Режим VR: когда он включён, что делает геймпад и что рисовать каждому глазу.
import { ACTIONS, AXES, DEFAULT_MAP, rebind } from '../input/gamepad.js';
import { createPadDrive } from '../input/paddrive.js';
import { createPadSource } from '../input/padsource.js';
import { activeLayer, createFocus } from '../ui/focus.js';
import { createVrHud, readHud } from './hud.js';
import { AIM_FOV, VR_FOV } from './stereo.js';
import { createStereoView } from './view.js';

const NORMAL_FOV = 72;
const REBIND_TIME = 6; // секунд ждём кнопку

/**
 * deps: { renderer, scene, camera, settings(), change(key, value), mode(), game, menu, changed(), wake() }
 *   game — действия для геймпада (см. paddrive), menu — { back(layer), pause() },
 *   changed() — включилось или выключилось разделение экрана.
 */
export function createVr(deps) {
  const { renderer, scene, camera, settings } = deps;
  const source = createPadSource();
  const view = createStereoView(renderer, scene, camera);
  const hud = createVrHud(camera);
  const focus = createFocus();
  const waiting = document.querySelector('#pad-wait');
  const status = document.querySelector('#pad-status');
  const list = document.querySelector('#pad-map');
  const device = document.querySelector('#vr-device');

  let pad = source.read();
  let split = false;   // экран разделён на два глаза
  let entered = false; // в этой игре очки уже включались
  let skipped = false; // игрок сам отказался от очков до выхода в меню
  let aiming = false;
  let captured = null;
  let binding = null;  // { action, left, ready }

  const drive = createPadDrive({
    game: { ...deps.game, aim: (on) => { aiming = on; } },
    menu: {
      dir: (side) => focus.move(activeLayer(), side),
      accept: () => focus.accept(),
      back: () => deps.menu.back(activeLayer()),
      pause: () => deps.menu.pause(),
    },
  });

  const supported = () => source.supported && typeof renderer.setScissor === 'function';

  /** Что мешает включить очки на этом устройстве (или пустая строка). */
  function problem() {
    if (!supported()) return 'Это устройство не поддерживает VR-режим или геймпады';
    if (Math.max(window.innerWidth, window.innerHeight) < 560) return 'Экран слишком мал для двух картинок';
    return '';
  }

  // ——— настройки ———
  const rows = Object.entries({ ...ACTIONS, ...AXES }).map(([action, name]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = action;
    button.addEventListener('click', () => {
      binding = binding?.action === action ? null : { action, left: REBIND_TIME, ready: false };
      renderMap();
    });
    return { action, name, button };
  });
  list.replaceChildren(...rows.map((r) => r.button));

  function renderMap() {
    const map = settings().padMap;
    for (const { action, name, button } of rows) {
      const wait = binding?.action === action;
      const value = wait ? (action in AXES ? 'наклони стик…' : 'нажми кнопку…') : map[action];
      const label = `${name}: ${value}`;
      if (button.textContent !== label) button.textContent = label;
      button.classList.toggle('on', wait);
    }
  }
  document.querySelector('#pad-reset').addEventListener('click', () => {
    binding = null;
    deps.change('padMap', DEFAULT_MAP);
    renderMap();
  });

  function capture(dt) {
    const idle = !pad.buttons.size && Object.values(pad.axes).every((v) => Math.abs(v) < 0.4);
    // Сначала всё отпущено: иначе назначится кнопка, которой открыли выбор.
    if (!binding.ready) binding.ready = idle;
    else {
      const axis = binding.action in AXES;
      const code = axis ? Object.keys(pad.axes).find((k) => Math.abs(pad.axes[k]) > 0.7 && !/HAT|TRIGGER|GAS|BRAKE/.test(k))
        : [...pad.buttons][0];
      if (code) {
        deps.change('padMap', rebind(settings().padMap, binding.action, code));
        binding = null;
        drive.reset();
        renderMap();
        return;
      }
    }
    if ((binding.left -= dt) <= 0 || deps.mode() === 'game') {
      binding = null;
      drive.reset();
      renderMap();
    }
  }

  function renderStatus() {
    const text = pad.connected ? `Геймпад подключён: ${pad.name}${source.last ? ` · кнопка ${source.last}` : ''}`
      : 'Геймпад не подключён. Включи его и соедини в настройках Bluetooth телефона';
    if (status.textContent !== text) status.textContent = text;
    status.classList.toggle('ok', pad.connected);
    const trouble = problem();
    const note = trouble || 'Устройство подходит. Очки MN+ телефон не определяет: это держатель с линзами — подстрой картинку ползунками';
    if (device.textContent !== note) device.textContent = note;
  }

  // ——— экран «подключите геймпад» ———
  document.querySelector('#pad-skip').addEventListener('click', () => {
    skipped = true;
    waiting.hidden = true;
  });

  function setSplit(on) {
    if (split === on) return;
    split = on;
    document.body.classList.toggle('vr', on);
    if (!on) {
      view.stop(window.innerWidth, window.innerHeight);
      hud.hide();
      camera.fov = NORMAL_FOV;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    }
    deps.changed();
  }

  return {
    get active() { return split; },
    get connected() { return pad.connected; },
    /** Выбран VR, а геймпада нет: одиночная игра ждёт. */
    get waiting() { return !waiting.hidden; },
    renderMap,
    problem,

    /** Раз в кадр, до мира. */
    frame(dt) {
      const chosen = settings().controls === 'vr';
      const mode = deps.mode();
      if (captured !== chosen) {
        captured = chosen;
        source.capture(chosen);
      }
      if (mode === 'menu') {
        entered = false;
        skipped = false;
      }
      if (!chosen) {
        waiting.hidden = true;
        entered = false;
        binding = null;
        setSplit(false);
        if (aiming) aiming = false;
        return;
      }
      const before = pad.connected;
      pad = source.read();
      if (pad.buttons.size) deps.wake();
      if (before && !pad.connected) drive.reset();

      const usable = !problem();
      const playing = mode !== 'menu' && !skipped && usable;
      if (playing && pad.connected) entered = true;
      // Очки включаются только в мире и держатся на паузе и при потере геймпада.
      setSplit(playing && entered);

      const lost = mode !== 'menu' && !skipped && !pad.connected;
      waiting.hidden = !lost && !(mode === 'game' && !skipped && !usable);
      if (!waiting.hidden) {
        waiting.classList.toggle('mini', split);
        waiting.querySelector('strong').textContent = usable ? (entered ? 'Геймпад отключён' : 'Подключите геймпад') : 'VR недоступен';
        waiting.querySelector('p').textContent = usable
          ? 'Включи Bluetooth-геймпад: игра продолжится сама' : problem();
      }

      const layer = activeLayer();
      focus.sync(pad.connected && layer && layer !== waiting ? layer : null);
      if (binding) capture(dt);
      else if (pad.connected && layer !== waiting) {
        drive.update(dt, pad, layer ? 'menu' : 'game', {
          map: settings().padMap, dead: settings().deadZone, speed: settings().vrSense, hasZ: pad.hasZ,
        });
      }
      if (!list.closest('[hidden]')) {
        renderStatus();
        renderMap();
      }
    },

    /** Угол обзора для очков — до того, как сцена отсекает невидимое. */
    lens(dt) {
      if (!split) return;
      const s = settings();
      const [eye] = view.layout(s, window.innerWidth, window.innerHeight);
      const goal = aiming ? AIM_FOV : VR_FOV;
      camera.fov += (goal - camera.fov) * Math.min(1, dt * 12);
      camera.aspect = eye.view.w / eye.view.h;
      camera.updateProjectionMatrix();
    },

    /** Нарисовать кадр. false — очки выключены, рисует обычный путь. */
    render() {
      if (!split) return false;
      const layer = activeLayer();
      const model = !pad.connected ? { message: ['Геймпад отключён', 'Переподключи его — управление вернётся само'] }
        : layer && layer.id !== 'downed' && layer !== waiting ? { menu: focus.describe(layer) }
          : readHud(document, { fov: camera.fov, aspect: camera.aspect });
      hud.show(model);
      view.render(settings(), window.innerWidth, window.innerHeight);
      return true;
    },
  };
}
