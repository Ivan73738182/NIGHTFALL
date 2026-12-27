// Быстрые слоты внизу экрана и окно рюкзака. Только отображает и сообщает о нажатиях.
import { ITEMS, QUICK, SIZE } from '../items/inventory.js';

const svg = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const ICONS = {
  torch: svg('M7 3h10l-1.5 6h-7zM8.5 9h7v12h-7zM12 12v3'),
  medkit: svg('M3 8h18v12H3zM9 8V5h6v3M12 11v6M9 14h6'),
  wood: svg('M5 9h12a3 4 0 010 8H5M5 9a3 4 0 000 8 3 4 0 000-8M5 12v2'),
  fuel: svg('M6 7h9l3 3v11H6zM9 7V4h5v3M9 12l6 6M15 12l-6 6'),
  bag: svg('M6 8h12l1 12H5zM9 8a3 3 0 016 0M8 13h8'),
};

function paint(button, item, selected) {
  const key = `${item?.kind ?? ''}:${item ? Math.ceil(item.charge ?? 0) : ''}:${selected}`;
  if (button.dataset.key === key) return;
  button.dataset.key = key;
  button.className = `slot ${item?.kind ?? ''}${selected ? ' selected' : ''}`;
  button.innerHTML = item ? ICONS[item.kind] : '';
  button.setAttribute('aria-label', item ? ITEMS[item.kind].name : 'Пустой слот');
  if (item?.kind === 'torch') {
    const bar = document.createElement('span');
    bar.className = 'charge';
    bar.style.transform = `scaleX(${item.charge / 100})`;
    button.append(bar);
  }
}

/** actions: { select(i), move(from, to), drop(i), give(i), open() } */
export function createInventoryUI(actions) {
  const $ = (s) => document.querySelector(s);
  const hud = $('#hud');
  const panel = $('#backpack');
  const quick = [...document.querySelectorAll('[data-quick]')];
  const cells = Array.from({ length: SIZE }, (_, i) => {
    const button = document.createElement('button');
    $(i < QUICK ? '#bag-quick' : '#bag-store').append(button);
    return button;
  });
  const hint = $('#bag-hint');
  const dropButton = $('#bag-drop');
  const giveButton = $('#bag-give');
  let chosen = null;
  let inventory = null;

  function setOpen(open) {
    panel.hidden = !open;
    hud.classList.toggle('bag-open', open);
    chosen = null;
    if (open) actions.open();
  }

  quick.forEach((b, i) => b.addEventListener('pointerdown', () => actions.select(i)));
  const bag = $('#btn-bag');
  bag.innerHTML = ICONS.bag;
  bag.addEventListener('click', () => setOpen(true));
  $('#bag-close').addEventListener('click', () => setOpen(false));
  panel.addEventListener('click', (e) => e.target === panel && setOpen(false));
  // Нажал на предмет, потом на другую ячейку — переложил.
  cells.forEach((b, i) => b.addEventListener('click', () => {
    if (chosen === null) chosen = inventory.slots[i] ? i : null;
    else {
      actions.move(chosen, i);
      chosen = null;
    }
  }));
  dropButton.addEventListener('click', () => {
    if (chosen !== null) actions.drop(chosen);
    chosen = null;
  });

  giveButton.addEventListener('click', () => {
    if (chosen !== null) actions.give(chosen);
    chosen = null;
  });

  return {
    close: () => setOpen(false),
    toggle: () => setOpen(panel.hidden),
    isOpen: () => !panel.hidden,
    /** friend — рядом есть кому передать вещь. */
    render(inv, friend = false) {
      inventory = inv;
      quick.forEach((b, i) => paint(b, inv.slots[i], inv.held === i));
      if (panel.hidden) return;
      if (chosen !== null && !inv.slots[chosen]) chosen = null;
      cells.forEach((b, i) => paint(b, inv.slots[i], chosen === i));
      dropButton.disabled = chosen === null;
      giveButton.hidden = !friend;
      giveButton.disabled = chosen === null;
      const item = chosen === null ? null : inv.slots[chosen];
      const text = item ? `${ITEMS[item.kind].name}: нажми другую ячейку, чтобы переложить` : 'Выбери предмет';
      if (hint.textContent !== text) hint.textContent = text;
    },
  };
}
