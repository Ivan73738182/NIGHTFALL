// Инвентарь игрока: 3 быстрых слота и 6 в рюкзаке. Без Three.js.
// Обычный объект { slots, held } — в LAN им владеет хост.

export const QUICK = 3;
export const SIZE = 9;

export const ITEMS = {
  torch: { name: 'Фонарик' },
  medkit: { name: 'Аптечка' },
  wood: { name: 'Полено' },
  fuel: { name: 'Канистра бензина' },
};

export const createInventory = () => ({ slots: Array(SIZE).fill(null), held: null });

/** Предмет в руке (или null). */
export const heldItem = (inv) => (inv.held === null ? null : inv.slots[inv.held]);
export const freeSlot = (inv) => inv.slots.indexOf(null);
export const isFull = (inv) => freeSlot(inv) < 0;
export const count = (inv, kind) => inv.slots.filter((i) => i?.kind === kind).length;

/** Номер слота с предметом этого вида; сначала смотрим в руку. */
export function indexOfKind(inv, kind) {
  if (heldItem(inv)?.kind === kind) return inv.held;
  return inv.slots.findIndex((i) => i?.kind === kind);
}

/** Кладёт в первый свободный слот (быстрые идут первыми). */
export function addItem(inv, item) {
  const index = freeSlot(inv);
  if (index < 0) return false;
  inv.slots[index] = item;
  return true;
}

export function removeItem(inv, index) {
  const item = inv.slots[index] ?? null;
  if (!item) return null;
  inv.slots[index] = null;
  if (inv.held === index) inv.held = null;
  if (item.kind === 'torch') item.on = false;
  return item;
}

/** Нажатие на быстрый слот: взять в руку, повторное нажатие — убрать. */
export function selectSlot(inv, index) {
  if (index < 0 || index >= QUICK) return;
  inv.held = inv.held === index || !inv.slots[index] ? null : index;
  douse(inv);
}

/** Переложить или поменять местами два слота. */
export function moveItem(inv, from, to) {
  if (from === to || !inv.slots[from] || to < 0 || to >= SIZE) return;
  [inv.slots[from], inv.slots[to]] = [inv.slots[to], inv.slots[from]];
  if (inv.held !== null && !inv.slots[inv.held]) inv.held = null;
  douse(inv);
}

/** Светит только фонарик в руке. */
export function douse(inv) {
  inv.slots.forEach((item, i) => {
    if (item?.kind === 'torch' && i !== inv.held) item.on = false;
  });
}

/** Кнопка фонарика. Возвращает null или причину, почему не вышло. */
export function toggleTorch(inv) {
  let item = heldItem(inv);
  if (item?.kind !== 'torch') {
    const index = inv.slots.findIndex((i, n) => n < QUICK && i?.kind === 'torch');
    if (index < 0) return count(inv, 'torch') ? 'Фонарик лежит в рюкзаке' : 'Фонарика нет';
    inv.held = index;
    douse(inv);
    item = inv.slots[index];
  }
  if (!item.on && item.charge <= 0) return 'Фонарик разряжен';
  item.on = !item.on;
  return null;
}
