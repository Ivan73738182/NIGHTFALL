// Быстрые слоты внизу экрана и окно рюкзака. Только отображает и сообщает о нажатиях.
import { have, RECIPES } from '../craft/recipes.js';
import { iconUrl } from '../items/icons.js';
import { amount, ITEMS, label, QUICK, SIZE } from '../items/inventory.js';
import { hasToolShape } from '../items/toolshapes.js';
import { weaponOf, wear } from '../items/weapons.js';

const svg = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const ICONS = {
  torch: svg('M7 3h10l-1.5 6h-7zM8.5 9h7v12h-7zM12 12v3'),
  medkit: svg('M3 8h18v12H3zM9 8V5h6v3M12 11v6M9 14h6'),
  wood: svg('M5 9h12a3 4 0 010 8H5M5 9a3 4 0 000 8 3 4 0 000-8M5 12v2'),
  fuel: svg('M6 7h9l3 3v11H6zM9 7V4h5v3M9 12l6 6M15 12l-6 6'),
  branch: svg('M4 20L20 4M9 15L5 12M13 11l-1-5M15 9l5 1'),
  planks: svg('M3 6h18v5H3zM3 13h18v5H3zM7 8.5h.1M17 15.5h.1'),
  metal: svg('M4 17l3-9h10l3 9zM7 8l2 9M17 8l-2 9'),
  plastic: svg('M9 3h6v3l2 3v12H7V9l2-3zM7 13h10'),
  cloth: svg('M5 4h12l2 4-2 12H5l2-12zM7 8h12'),
  parts: svg('M12 8a4 4 0 100 8 4 4 0 000-8zM12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2'),
  battery: svg('M7 6h10v15H7zM10 3h4v3M12 10v6M9 13h6'),
  club: svg('M5 19l5-5M10 14l6-9a3 3 0 014 4l-9 6zM4 17l3 3'),
  pipe: svg('M5 20L17 8M17 8V4h4M7 21l-4-4'),
  axe: svg('M6 21L16 7M12 4c4 0 7 2 8 6-3 2-6 2-8 0z'),
  pistol: svg('M3 7h18v4h-8l-1 3h-2l-2 6H4l2-9H3zM12 11v3'),
  ammo: svg('M7 21V9a2 4 0 014 0v12zM13 21V9a2 4 0 014 0v12zM7 17h4M13 17h4'),
  bag: svg('M6 8h12l1 12H5zM9 8a3 3 0 016 0M8 13h8'),
};

function paint(button, item, selected) {
  const key = `${item?.kind ?? ''}:${item ? amount(item) : 0}:${item ? Math.ceil(item.charge ?? item.dur ?? item.ammo ?? 0) : ''}:${selected}`;
  if (button.dataset.key === key) return;
  button.dataset.key = key;
  button.className = `slot ${item?.kind ?? ''}${selected ? ' selected' : ''}`;
  // Фонарик и оружие выглядят в рюкзаке так же, как в руке.
  button.innerHTML = !item ? '' : hasToolShape(item.kind) ? `<img class="art" alt="" src="${iconUrl(item.kind)}">` : ICONS[item.kind];
  button.setAttribute('aria-label', item ? label(item) : 'Пустой слот');
  const loaded = item?.kind === 'pistol';
  if (item && (loaded || amount(item) > 1)) {
    const count = document.createElement('span');
    count.className = 'count';
    count.textContent = loaded ? item.ammo : amount(item);
    button.append(count);
  }
  // Полоска снизу: заряд фонарика или прочность оружия.
  const left = item?.kind === 'torch' ? item.charge / 100 : weaponOf(item) ? wear(item) : null;
  if (left !== null) {
    const bar = document.createElement('span');
    bar.className = 'charge';
    bar.style.transform = `scaleX(${left})`;
    button.append(bar);
  }
}

/** actions: { select(i), move(from, to), drop(i), give(i), craft(id), open() } */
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

  const craftPanel = $('#craft');
  const craftNote = $('#craft-note');
  const rows = RECIPES.map((recipe) => {
    const row = document.createElement('li');
    row.innerHTML = `<span class="slot ${recipe.out}">${ICONS[recipe.out]}</span>`
      + `<div><b>${ITEMS[recipe.out].name}</b><small></small></div><button>Создать</button>`;
    const button = row.querySelector('button');
    button.addEventListener('click', () => actions.craft(recipe.id));
    $('#craft-list').append(row);
    return { recipe, button, costs: row.querySelector('small'), key: '' };
  });

  function setCraft(open) {
    craftPanel.hidden = !open;
    hud.classList.toggle('bag-open', open);
    if (open) {
      panel.hidden = true;
      actions.open();
    }
  }
  $('#bag-craft').addEventListener('click', () => setCraft(true));
  $('#craft-close').addEventListener('click', () => setCraft(false));
  craftPanel.addEventListener('click', (e) => e.target === craftPanel && setCraft(false));

  function setOpen(open) {
    craftPanel.hidden = true;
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
    toggle: () => (craftPanel.hidden ? setOpen(panel.hidden) : setOpen(false)),
    openCraft: () => setCraft(true),
    isOpen: () => !panel.hidden || !craftPanel.hidden,
    /** friend — рядом есть кому передать вещь, bench — стоим у верстака. */
    render(inv, friend = false, bench = false) {
      inventory = inv;
      quick.forEach((b, i) => paint(b, inv.slots[i], inv.held === i));
      if (!craftPanel.hidden) {
        const note = bench ? 'Ты у верстака' : 'Создавать можно у верстака: гараж, подвал или мастерская';
        if (craftNote.textContent !== note) craftNote.textContent = note;
        for (const r of rows) {
          const owned = Object.keys(r.recipe.cost).map((kind) => have(inv, kind));
          const key = `${bench}:${owned}`;
          if (r.key === key) continue;
          r.key = key;
          const costs = Object.entries(r.recipe.cost);
          r.costs.replaceChildren(...costs.map(([kind, need], n) => {
            const part = document.createElement('span');
            part.textContent = `${ITEMS[kind].name} ${Math.min(owned[n], need)}/${need}`;
            if (owned[n] < need) part.className = 'lack';
            return part;
          }));
          r.button.disabled = !bench || costs.some(([, need], n) => owned[n] < need);
        }
      }
      if (panel.hidden) return;
      if (chosen !== null && !inv.slots[chosen]) chosen = null;
      cells.forEach((b, i) => paint(b, inv.slots[i], chosen === i));
      dropButton.disabled = chosen === null;
      giveButton.hidden = !friend;
      giveButton.disabled = chosen === null;
      const item = chosen === null ? null : inv.slots[chosen];
      const text = item ? `${label(item)}: нажми другую ячейку, чтобы переложить` : 'Выбери предмет';
      if (hint.textContent !== text) hint.textContent = text;
    },
  };
}
