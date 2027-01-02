// Крафт и ремонт: рецепты, проверка припасов, списание. Без Three.js.
import { addItem, amount, canAdd, ITEMS, takeOne } from '../items/inventory.js';
import { BUNKERS } from '../world/plan/bunkers.js';
import { BUILDINGS } from '../world/plan/buildings.js';

/** Что можно сделать на верстаке. */
export const RECIPES = [
  { id: 'medkit', out: 'medkit', cost: { cloth: 3, plastic: 1 } },
  { id: 'battery', out: 'battery', cost: { plastic: 2, metal: 1 } },
  { id: 'parts', out: 'parts', cost: { metal: 3, plastic: 1 } },
  { id: 'wood', out: 'wood', cost: { planks: 2 } },
  { id: 'club', out: 'club', cost: { planks: 2, cloth: 1 } },
  { id: 'axe', out: 'axe', cost: { metal: 3, planks: 2, parts: 1 } },
];

/** Ремонт на месте. */
export const REPAIRS = {
  lamp: { metal: 1, plastic: 1, parts: 1 },
  brace: { planks: 3, metal: 1 },
};

/** Двери дома, которые можно укрепить. */
export const BRACEABLE = ['front', 'back', 'garageSide'];

export const have = (inv, kind) => inv.slots.reduce((n, i) => n + (i?.kind === kind ? amount(i) : 0), 0);

/** Чего не хватает: [{ kind, need, have }] — пусто, если всё есть. */
export const missing = (inv, cost) => Object.entries(cost)
  .map(([kind, need]) => ({ kind, need, have: have(inv, kind) }))
  .filter((m) => m.have < m.need);

export const costText = (list) => list.map((m) => `${ITEMS[m.kind].name.toLowerCase()} ${m.need - m.have}`).join(', ');

function take(inv, cost) {
  for (const [kind, need] of Object.entries(cost)) {
    let left = need;
    for (let i = 0; i < inv.slots.length && left > 0; i++) {
      while (left > 0 && inv.slots[i]?.kind === kind) {
        takeOne(inv, i);
        left -= 1;
      }
    }
  }
}

/** Списать припасы. false — не хватает, инвентарь не тронут. */
export function spend(inv, cost) {
  if (missing(inv, cost).length) return false;
  take(inv, cost);
  return true;
}

/** 'ok' | 'missing' | 'full'. Припасы тратятся, только если вещь есть куда положить. */
export function craft(inv, id, create) {
  const recipe = RECIPES.find((r) => r.id === id);
  if (!recipe || missing(inv, recipe.cost).length) return 'missing';
  const trial = JSON.parse(JSON.stringify(inv));
  take(trial, recipe.cost);
  if (!canAdd(trial, { kind: recipe.out })) return 'full';
  take(inv, recipe.cost);
  addItem(inv, create(recipe.out));
  return 'ok';
}

// ——— Верстаки ———

const REACH = 1.3; // метров от края стола
const table = (x, y, z, w, d) => ({ min: { x: x - w / 2, y, z: z - d / 2 }, max: { x: x + w / 2, y: y + 0.93, z: z + d / 2 } });

/** Гараж, подвал и столы заброшенной мастерской. */
export const BENCHES = [
  table(10.6, 0.012, -16.4, 2.4, 0.7),
  table(-3.2, -3, -19.3, 1.9, 0.75),
  ...BUILDINGS.filter((b) => b.type === 'workshop')
    .flatMap((b) => b.furniture.filter((f) => f.tag === 'table').map((f) => f.coll)),
  ...BUNKERS.map((b) => b.bench).filter(Boolean),
];

export const benchNear = (pos) => BENCHES.some((b) => Math.abs(b.min.y - pos.y) < 1
  && Math.hypot(Math.max(b.min.x - pos.x, 0, pos.x - b.max.x), Math.max(b.min.z - pos.z, 0, pos.z - b.max.z)) < REACH);
