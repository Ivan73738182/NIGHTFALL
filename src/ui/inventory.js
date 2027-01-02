// Быстрые слоты внизу экрана и окно рюкзака. Только отображает и сообщает о нажатиях.
import { have, RECIPES } from '../craft/recipes.js';
import { iconUrl } from '../items/icons.js';
import { amount, ITEMS, label, QUICK, SIZE } from '../items/inventory.js';
import { weaponOf, wear } from '../items/weapons.js';

const svg = (d) => `<svg viewBox="0 0 24 24"><path d="${d}"/></svg>`;
const BAG = svg('M6 8h12l1 12H5zM9 8a3 3 0 016 0M8 13h8');
// Предмет в рюкзаке выглядит так же, как в руке.
const art = (kind) => `<img class="art" alt="" src="${iconUrl(kind)}">`;

function paint(button, item, selected) {
  const key = `${item?.kind ?? ''}:${item ? amount(item) : 0}:${item ? Math.ceil(item.charge ?? item.dur ?? item.ammo ?? 0) : ''}:${selected}`;
  if (button.dataset.key === key) return;
  button.dataset.key = key;
  button.className = `slot ${item?.kind ?? ''}${selected ? ' selected' : ''}`;
  button.innerHTML = item ? art(item.kind) : '';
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
    row.innerHTML = `<span class="slot ${recipe.out}">${art(recipe.out)}</span>`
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
  bag.innerHTML = BAG;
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
