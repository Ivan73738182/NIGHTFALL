// Главное меню, слоты, пауза и настройки. Только отображает и сообщает о нажатиях.
import { PLAYER_COLORS } from '../player/colors.js';
import { QUALITY } from '../settings.js';

const two = (n) => String(n).padStart(2, '0');

function describe(save) {
  const { night, time, health, state, battery, savedAt } = save.info;
  const date = new Date(savedAt);
  const life = state === 'dead' ? 'погиб' : state === 'downed' ? 'лежит без сил' : `здоровье ${health}`;
  return {
    title: `Ночь ${night} · ${two(Math.floor(time))}:${two(Math.floor((time % 1) * 6) * 10)}`,
    info: `${life} · аккумулятор ${battery}%`,
    date: `${two(date.getDate())}.${two(date.getMonth() + 1)}.${date.getFullYear()} ${two(date.getHours())}:${two(date.getMinutes())}`,
  };
}

/**
 * actions: { slots(), play(i), remove(i), resume(), save(), exit(), settings(), change(key, value) }
 */
export function createMenu(actions) {
  const $ = (s) => document.querySelector(s);
  const root = $('#menu');
  const screens = [...root.querySelectorAll('[data-screen]')];
  const list = $('#slot-list');
  let back = 'main'; // куда вернуться из настроек
  let current = null;

  function show(name) {
    current = name;
    root.hidden = name === null;
    root.dataset.mode = name === 'pause' || (name === 'settings' && back === 'pause') ? 'pause' : 'main';
    screens.forEach((s) => { s.hidden = s.dataset.screen !== name; });
    if (name === 'slots') renderSlots();
    if (name === 'settings') renderSettings();
    if (name === 'character') renderSwatches();
  }

  function button(text, className, onClick) {
    const el = document.createElement('button');
    el.className = className;
    el.textContent = text;
    el.addEventListener('click', onClick);
    return el;
  }

  function renderSlots() {
    list.replaceChildren(...actions.slots().map((save, i) => {
      const card = document.createElement('div');
      card.className = 'slot-card';
      const text = !save ? { title: 'Пусто', info: 'Начать новую игру', date: '' }
        : save.damaged ? { title: 'Повреждено', info: 'Это сохранение не читается', date: '' } : describe(save);
      const open = button('', 'slot-open', () => (save?.damaged ? null : actions.play(i)));
      open.innerHTML = '<small></small><strong></strong><span></span><em></em>';
      [`Слот ${i + 1}`, text.title, text.info, text.date].forEach((value, n) => {
        open.children[n].textContent = value;
      });
      open.disabled = Boolean(save?.damaged);
      card.append(open);
      if (save) {
        let armed = false;
        const remove = button('Удалить', 'slot-remove', () => {
          if (!armed) {
            armed = true;
            remove.textContent = 'Точно удалить?';
            return;
          }
          actions.remove(i);
          renderSlots();
        });
        card.append(remove);
      }
      return card;
    }));
  }

  function renderSettings() {
    const s = actions.settings();
    for (const input of root.querySelectorAll('input[type=range]')) {
      input.value = s[input.dataset.key];
      input.nextElementSibling.textContent = `${Math.round(s[input.dataset.key] * 100)}%`;
    }
    for (const group of root.querySelectorAll('.choices')) {
      for (const b of group.children) b.classList.toggle('on', String(s[group.dataset.key]) === b.dataset.value);
    }
  }

  function renderSwatches() {
    const { color } = actions.settings();
    [...$('#swatches').children].forEach((b, i) => {
      b.classList.toggle('on', i === color);
      b.setAttribute('aria-checked', String(i === color));
    });
  }

  $('#swatches').append(...PLAYER_COLORS.map((c, i) => {
    const b = button(c.name, 'swatch', () => {
      actions.change('color', i);
      renderSwatches();
    });
    b.setAttribute('role', 'radio');
    b.style.setProperty('--tint', c.hex);
    return b;
  }));

  $('#quality-choices').append(...Object.entries(QUALITY).map(([value, q]) => {
    const b = document.createElement('button');
    b.dataset.value = value;
    b.textContent = q.name;
    return b;
  }));
  for (const input of root.querySelectorAll('input[type=range]')) {
    input.addEventListener('input', () => {
      actions.change(input.dataset.key, Number(input.value));
      renderSettings();
    });
  }
  for (const group of root.querySelectorAll('.choices')) {
    group.addEventListener('click', (e) => {
      const value = e.target.dataset.value;
      if (value === undefined) return;
      const parsed = value === 'true' ? true : value === 'false' ? false : Number(value) || value;
      actions.change(group.dataset.key, parsed);
      renderSettings();
    });
  }

  const on = (id, handler) => $(id).addEventListener('click', handler);
  on('#menu-play', () => show('slots'));
  on('#menu-settings', () => { back = 'main'; show('settings'); });
  on('#slots-back', () => show('main'));
  on('#menu-character', () => show('character'));
  on('#character-back', () => show('main'));
  on('#pause-resume', () => actions.resume());
  on('#pause-save', () => actions.save());
  on('#pause-settings', () => { back = 'pause'; show('settings'); });
  on('#pause-exit', () => actions.exit());
  on('#settings-back', () => show(back));

  return { show, current: () => current };
}
