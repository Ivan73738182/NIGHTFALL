import test from 'node:test';
import assert from 'node:assert/strict';
import { isFree } from '../src/player/collision.js';
import { createVitals, damage, stepVitals, VITALS } from '../src/player/vitals.js';
import { createHome } from '../src/home/state.js';
import {
  addItem, count, heldItem, moveItem, removeItem, selectSlot, SIZE, toggleTorch,
} from '../src/items/inventory.js';
import { createItemWorld, giveItem, reviveAlly } from '../src/items/world.js';
import { createWorld } from '../src/world/collision.js';

const player = (items, x = 0) => ({ pos: { x, y: 0, z: 0 }, vitals: createVitals(), inventory: items.loadout() });
const flat = () => 0;

test('старт: фонарик в руке 100%, аптечка, 9 ячеек', () => {
  const inv = createItemWorld().loadout();
  assert.equal(inv.slots.length, SIZE);
  assert.equal(heldItem(inv).kind, 'torch');
  assert.equal(heldItem(inv).charge, 100);
  assert.equal(count(inv, 'medkit'), 1);
});

test('полный инвентарь не принимает предметы', () => {
  const items = createItemWorld();
  const inv = items.loadout();
  while (addItem(inv, items.create('wood')));
  assert.equal(count(inv, 'wood'), 6);
  const other = items.loadout();
  const { item } = items.drop(other, 1, { x: 0, y: 0, z: 0 }, 0, [], flat);
  assert.equal(items.pickup(item.id, inv), 'full');
  assert.equal(items.state.dropped.length, 1);
});

test('двое подбирают один предмет — достаётся только первому', () => {
  const items = createItemWorld();
  const [a, b, c] = [items.loadout(), items.loadout(), items.loadout()];
  const { item } = items.drop(a, 1, { x: 0, y: 0, z: 0 }, 0, [], flat);
  assert.equal(items.pickup(item.id, b), 'ok');
  assert.equal(items.pickup(item.id, c), 'gone');
  assert.deepEqual([a, b, c].map((i) => count(i, 'medkit')), [0, 2, 1]);
});

test('фонарик: светит только в руке и тратит заряд', () => {
  const items = createItemWorld();
  const inv = items.loadout();
  const torch = inv.slots[0];
  assert.equal(toggleTorch(inv), null);
  assert.ok(torch.on);
  const home = createHome();
  for (let i = 0; i < 600; i++) home.update(1 / 60, [torch]);
  assert.ok(torch.charge < 96);
  selectSlot(inv, 1);
  assert.ok(!torch.on);
  moveItem(inv, 0, 5);
  assert.equal(toggleTorch(inv), 'Фонарик лежит в рюкзаке');
  removeItem(inv, 5);
  assert.equal(toggleTorch(inv), 'Фонарика нет');
});

test('перекладывание между быстрыми слотами и рюкзаком', () => {
  const inv = createItemWorld().loadout();
  moveItem(inv, 0, 7);
  assert.equal(heldItem(inv), null);
  assert.equal(inv.slots[7].kind, 'torch');
  moveItem(inv, 7, 1);
  assert.equal(inv.slots[1].kind, 'torch');
  assert.equal(inv.slots[7].kind, 'medkit');
  selectSlot(inv, 1);
  assert.equal(heldItem(inv).kind, 'torch');
  selectSlot(inv, 1);
  assert.equal(heldItem(inv), null);
});

test('аптечка поднимает союзника с 20 HP и расходуется', () => {
  const items = createItemWorld();
  const helper = player(items);
  const ally = player(items, 1);
  assert.ok(!reviveAlly(helper, ally), 'здорового не поднимают');
  damage(ally.vitals);
  ally.vitals.safe = 0;
  damage(ally.vitals);
  ally.pos.x = 6;
  assert.ok(!reviveAlly(helper, ally), 'далеко');
  ally.pos.x = 1;
  assert.ok(reviveAlly(helper, ally));
  assert.equal(ally.vitals.health, VITALS.reviveHealth);
  assert.equal(count(helper.inventory, 'medkit'), 0);
});

test('после смерти аптечка не помогает', () => {
  const items = createItemWorld();
  const helper = player(items);
  const ally = player(items, 1);
  damage(ally.vitals, 100);
  const body = { vel: { x: 0, y: 0, z: 0 }, onGround: true, crouching: false };
  stepVitals(ally.vitals, { moveX: 0, moveY: 0 }, body, VITALS.downTime + 1);
  assert.ok(!reviveAlly(helper, ally));
  assert.equal(count(helper.inventory, 'medkit'), 1);
});

test('передача предмета только рядом', () => {
  const items = createItemWorld();
  const a = player(items);
  const b = player(items, 5);
  assert.ok(!giveItem(a, b, 1));
  b.pos.x = 1;
  assert.ok(giveItem(a, b, 1));
  assert.equal(count(b.inventory, 'medkit'), 2);
  assert.equal(count(a.inventory, 'medkit'), 0);
});

test('выброшенное ложится на пол дома, не за стену, и его видно для подбора', () => {
  const world = createWorld();
  const items = createItemWorld();
  for (let i = 0; i < 16; i++) {
    const inv = items.loadout();
    const pos = { ...world.spawn };
    const yaw = (i * Math.PI) / 8;
    const { item, pos: spot } = items.drop(inv, 1, pos, yaw, world.boxes, world.groundAt);
    assert.ok(spot.y >= -0.01 && spot.y < 1.1, `высота ${spot.y}`);
    assert.ok(isFree({ ...spot, y: spot.y + 0.01 }, 0.1, 0.1, world.boxes));
    assert.ok(items.target(pos, yaw, world.boxes), `направление ${i}`);
    items.pickup(item.id, items.loadout());
  }
  // Стена между игроком и предметом: подобрать нельзя.
  const wall = [{ min: { x: -2, y: 0, z: -0.7 }, max: { x: 2, y: 3, z: -0.5 } }];
  items.state.dropped.push({ item: items.create('wood'), pos: { x: 0, y: 0, z: -1.2 } });
  assert.equal(items.target({ x: 0, y: 0, z: 0 }, 0, wall), null);
});
