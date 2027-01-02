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
 * actions: { slots(kind), play(kind, i), remove(kind, i), resume(), save(), exit(), settings(),
 *   change(key, value), find(), join(ip), leaveJoin(), lan: есть ли игра по Wi-Fi }
 * kind — 'solo' или 'lan'.
 */
export function createMenu(actions) {
  const $ = (s) => document.querySelector(s);
  const root = $('#menu');
  const screens = [...root.querySelectorAll('[data-screen]')];
  const list = $('#slot-list');
  let back = 'main'; // куда вернуться из настроек
  let current = null;
  let kind = 'solo'; // чьи слоты открыты
  const rooms = new Map();

  function show(name) {
    current = name;
    root.hidden = name === null;
    root.dataset.mode = name === 'pause' || (name === 'settings' && back === 'pause') ? 'pause' : 'main';
    screens.forEach((s) => { s.hidden = s.dataset.screen !== name; });
    if (name === 'slots') {
      $('#slots-title').textContent = kind === 'lan' ? 'Комната: выбери слот' : 'Одиночная игра';
      renderSlots();
    }
    if (name === 'settings') {
      renderSettings();
      // Посреди игры не перезагружаем: пропало бы несохранённое.
      $('#restart-now').hidden = back === 'pause';
    }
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
    list.style.setProperty('--columns', kind === 'lan' ? 5 : 3);
    list.replaceChildren(...actions.slots(kind).map((save, i) => {
      const card = document.createElement('div');
      card.className = 'slot-card';
      const text = !save ? { title: 'Пусто', info: 'Начать новую игру', date: '' }
        : save.damaged ? { title: 'Повреждено', info: 'Это сохранение не читается', date: '' } : describe(save);
      const open = button('', 'slot-open', () => (save?.damaged ? null : actions.play(kind, i)));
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
          actions.remove(kind, i);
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
      const value = s[input.dataset.key];
      input.value = value;
      const { unit } = input.dataset;
      input.nextElementSibling.textContent = unit === 'mm' ? `${Math.round(value)} мм`
        : unit === 'shift' ? `${value > 0 ? '+' : ''}${Math.round(value * 100)}%` : `${Math.round(value * 100)}%`;
    }
    for (const group of root.querySelectorAll('.choices')) {
      for (const b of group.children) b.classList.toggle('on', String(s[group.dataset.key]) === b.dataset.value);
    }
    $('#season-pick').hidden = s.seasonMode !== 'custom';
    $('#keys-help').hidden = s.controls !== 'desktop';
    $('#vr-options').hidden = s.controls !== 'vr';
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

  $('#restart-now').addEventListener('click', () => window.location.reload());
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
  function renderRooms() {
    $('#room-list').replaceChildren(...[...rooms].map(([ip, info]) => {
      const b = button('', 'room', () => actions.join(ip));
      b.innerHTML = '<strong></strong><span></span>';
      b.children[0].textContent = `Комната · ночь ${Number(info.night) || 1}`;
      b.children[1].textContent = `${ip} · игроков ${Number(info.players) || 1}/4`;
      return b;
    }));
  }

  if (!actions.lan) {
    $('#menu-multiplayer').disabled = true;
    $('#lan-note').textContent = 'только в приложении';
  }
  on('#menu-play', () => { kind = 'solo'; show('slots'); });
  on('#menu-multiplayer', () => show('lan'));
  on('#lan-back', () => show('main'));
  on('#lan-create', () => { kind = 'lan'; show('slots'); });
  on('#lan-find', () => {
    rooms.clear();
    renderRooms();
    $('#join-status').textContent = 'Ищу комнаты…';
    show('join');
    actions.find();
  });
  on('#join-back', () => { actions.leaveJoin(); show('lan'); });
  on('#join-go', () => actions.join($('#join-ip').value.trim()));
  on('#menu-settings', () => { back = 'main'; show('settings'); });
  on('#slots-back', () => show(kind === 'lan' ? 'lan' : 'main'));
  on('#menu-character', () => show('character'));
  on('#character-back', () => show('main'));
  on('#pause-resume', () => actions.resume());
  on('#pause-save', () => actions.save());
  on('#pause-settings', () => { back = 'pause'; show('settings'); });
  on('#pause-exit', () => actions.exit());
  on('#settings-back', () => show(back));

  return {
    show,
    current: () => current,
    /** Пояснение под качеством и нужна ли перезагрузка. */
    season(text) {
      $('#season-help').textContent = text;
    },
    quality(hint, restart) {
      $('#quality-help').textContent = hint;
      $('#restart-note').hidden = !restart;
    },
    room(ip, info) {
      rooms.set(ip, info);
      renderRooms();
      $('#join-status').textContent = '';
    },
    joinStatus(text) {
      $('#join-status').textContent = text;
    },
    /** Подпись паузы в игре по сети: мир не останавливается. */
    pauseRoom(text, canSave) {
      $('#pause-title').textContent = text ? 'Меню' : 'Пауза';
      $('#pause-room').textContent = text;
      $('#pause-save').hidden = !canSave;
    },
    hasRooms: () => rooms.size > 0,
  };
}
