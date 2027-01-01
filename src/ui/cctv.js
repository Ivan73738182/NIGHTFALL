// Экран компьютера: картинка с камер, переключение и «Встать».
import { autoPan, CAMERAS, clampPan, nightFilter, pcBars, viewPoint } from '../world/plan/cameras.js';

const HOLD = 4; // секунд после поворота пальцем камера не уезжает сама

/** actions: { stand() }. screen — холст игры: на него ложится фильтр ночного видения. */
export function createCctv(hud, actions, screen) {
  const $ = (s) => hud.querySelector(s);
  const panel = $('#cctv');
  const label = $('#cctv-name');
  const clock = $('#cctv-time');
  const mode = $('#cctv-mode');
  const battery = $('#cctv-battery');
  let filter = '';
  const tint = (value) => {
    if (value === filter) return;
    filter = value;
    screen.style.filter = value;
  };
  let index = 0;
  let pan = 0;
  let manual = 0;
  let last = null; // прошлый взгляд: из его изменений получается поворот камеры
  let open = false;
  const point = {};

  const select = (step) => {
    index = (index + step + CAMERAS.length) % CAMERAS.length;
    pan = 0;
    manual = 0;
    panel.classList.remove('switch');
    void panel.offsetWidth; // перезапуск вспышки помех
    panel.classList.add('switch');
  };
  $('#cctv-prev').addEventListener('pointerdown', () => select(-1));
  $('#cctv-next').addEventListener('pointerdown', () => select(1));
  $('#cctv-stand').addEventListener('pointerdown', () => actions.stand());

  function close() {
    if (!open) return;
    open = false;
    last = null;
    panel.hidden = true;
    hud.classList.remove('watching');
    tint('');
  }

  return {
    select,
    close,
    get index() { return index; },
    get pan() { return pan; },
    /**
     * Ставит камеру игры на выбранную камеру наблюдения.
     * look — взгляд игрока (палец или мышь),
     * state — { t, powered, night (0…1), time, charge (0…100) }.
     */
    update(camera, look, dt, state) {
      if (!open) {
        open = true;
        panel.hidden = false;
        hud.classList.add('watching');
        manual = 0;
        pan = 0;
      }
      const source = CAMERAS[index];
      if (last) {
        const turn = Math.atan2(Math.sin(look.yaw - last.yaw), Math.cos(look.yaw - last.yaw));
        if (Math.abs(turn) > 1e-4) {
          pan = clampPan(source, pan + turn);
          manual = HOLD;
        }
      }
      last = { yaw: look.yaw };
      manual = Math.max(0, manual - dt);
      if (state.powered && !manual) pan += (autoPan(source, index, state.t) - pan) * (1 - Math.exp(-2 * dt));
      const yaw = source.yaw + pan;
      viewPoint(source, yaw, point);
      camera.position.set(point.x, point.y, point.z);
      camera.rotation.set(source.pitch, yaw, 0);
      panel.classList.toggle('nosignal', !state.powered);
      tint(state.powered ? nightFilter(state.night) : '');
      const text = !state.powered ? 'NO SIGNAL' : state.night >= 0.5 ? 'NIGHT VISION' : 'COLOR';
      if (mode.textContent !== text) mode.textContent = text;
      const full = pcBars(state.charge);
      [...battery.children].forEach((bar, i) => bar.classList.toggle('on', i < full));
      battery.classList.toggle('low', full <= 1);
      const name = `КАМ ${index + 1}/${CAMERAS.length} · ${source.name}`;
      if (label.textContent !== name) label.textContent = name;
      if (clock.textContent !== state.time) clock.textContent = state.time;
    },
  };
}
