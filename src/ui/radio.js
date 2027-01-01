// Кнопка рации, выбор сигнала и метки друзей на экране.
import { MARK_TIME, onScreen, RADIO } from '../game/radio.js';
import { PLAYER_COLORS } from '../player/colors.js';

/** actions: { send(msg) } */
export function createRadioUI(hud, actions) {
  const button = hud.querySelector('#btn-radio');
  const menu = hud.querySelector('#radio-menu');
  const layer = hud.querySelector('#marks');
  const marks = new Map(); // кто подал сигнал → метка
  let closeIn = 0;

  const toggle = (open = menu.hidden) => {
    menu.hidden = !open;
    closeIn = 4;
  };
  const send = (msg) => {
    menu.hidden = true;
    actions.send(msg);
  };
  button.addEventListener('pointerdown', () => toggle());
  for (const [msg, { text }] of Object.entries(RADIO)) {
    const item = document.createElement('button');
    item.textContent = text;
    item.addEventListener('pointerdown', () => send(msg));
    menu.append(item);
  }

  function clear() {
    for (const mark of marks.values()) mark.node.remove();
    marks.clear();
  }

  return {
    send,
    clear,
    /** Событие 'radio'. mine — это свой сигнал: расстояние до него не нужно подписывать цветом друга. */
    show(event) {
      marks.get(event.by)?.node.remove();
      const node = document.createElement('div');
      node.className = `mark ${event.msg}`;
      node.style.setProperty('--tint', PLAYER_COLORS[event.color].hex);
      node.innerHTML = '<i></i><b></b><span></span>';
      node.querySelector('b').textContent = RADIO[event.msg].text;
      layer.append(node);
      marks.set(event.by, { node, point: event.point, left: MARK_TIME });
    },
    /** online — рация есть только в игре по сети. view — см. onScreen. */
    update(dt, online, view) {
      button.hidden = !online;
      hud.classList.toggle('lan', online);
      if (!online) {
        menu.hidden = true;
        if (marks.size) clear();
        return;
      }
      if (!menu.hidden && (closeIn -= dt) <= 0) menu.hidden = true;
      for (const [by, mark] of marks) {
        if ((mark.left -= dt) <= 0) {
          mark.node.remove();
          marks.delete(by);
          continue;
        }
        const spot = onScreen(mark.point, view);
        mark.node.style.left = `${(spot.x * 100).toFixed(1)}%`;
        mark.node.style.top = `${(spot.y * 100).toFixed(1)}%`;
        mark.node.classList.toggle('off', spot.off);
        mark.node.classList.toggle('fade', mark.left < 1);
        const metres = `${Math.round(Math.hypot(mark.point.x - view.x, mark.point.y - view.y, mark.point.z - view.z))} м`;
        const label = mark.node.querySelector('span');
        if (label.textContent !== metres) label.textContent = metres;
      }
    },
  };
}
