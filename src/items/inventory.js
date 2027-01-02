// Инвентарь игрока: 3 быстрых слота и 6 в рюкзаке. Без Three.js.
// Обычный объект { slots, held } — в LAN им владеет хост.

export const QUICK = 3;
export const SIZE = 9;

export const ITEMS = {
  torch: { name: 'Фонарик' },
  map: { name: 'Карта' },
  medkit: { name: 'Аптечка' },
  wood: { name: 'Полено' },
  fuel: { name: 'Канистра бензина' },
  // Припасы складываются стопками: stack — сколько помещается в одну ячейку.
  branch: { name: 'Ветки', stack: 5 },
  planks: { name: 'Доски', stack: 5 },
  metal: { name: 'Металл', stack: 5 },
  plastic: { name: 'Пластик', stack: 5 },
  cloth: { name: 'Ткань', stack: 5 },
  parts: { name: 'Запчасти', stack: 5 },
  battery: { name: 'Батарейки', stack: 4 },
  // Оружие не складывается: у каждого своя прочность (items/weapons.js).
  club: { name: 'Дубина' },
  pipe: { name: 'Труба' },
  axe: { name: 'Топор' },
  pistol: { name: 'Пистолет' },
  ammo: { name: 'Патроны', stack: 12 },
};

/** Сколько штук в ячейке. */
export const amount = (item) => item.n ?? 1;
export const label = (item) => `${ITEMS[item.kind].name}${amount(item) > 1 ? ` ×${amount(item)}` : ''}`;

/** Поместится ли предмет целиком (стопки добираются до полных). */
export function canAdd(inv, item) {
  if (freeSlot(inv) >= 0) return true;
  const { stack } = ITEMS[item.kind];
  if (!stack) return false;
  const room = inv.slots.reduce((sum, i) => sum + (i?.kind === item.kind ? stack - amount(i) : 0), 0);
  return room >= amount(item);
}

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

/** Добирает стопки, остаток кладёт в первый свободный слот (быстрые идут первыми). */
export function addItem(inv, item) {
  if (!canAdd(inv, item)) return false;
  const { stack } = ITEMS[item.kind];
  if (stack) {
    let left = amount(item);
    for (const other of inv.slots) {
      if (other?.kind !== item.kind) continue;
      const moved = Math.min(left, stack - amount(other));
      if (moved > 0) other.n = amount(other) + moved;
      left -= moved;
    }
    if (!left) return true;
    item.n = left;
  }
  inv.slots[freeSlot(inv)] = item;
  return true;
}

/** Потратить одну штуку из ячейки. */
export function takeOne(inv, index) {
  const item = inv.slots[index];
  if (!item) return false;
  if (amount(item) > 1) item.n -= 1;
  else removeItem(inv, index);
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
