// Снимок всего мира и его восстановление. Только данные, без Three.js.
import { addItem } from '../items/inventory.js';
import { createVitals } from '../player/vitals.js';
import { SAVE_VERSION } from './slots.js';

const clone = (v) => JSON.parse(JSON.stringify(v));

/** Старое сохранение: карта появилась позже, кладём в свободную ячейку. */
function giveMap(items, inventory) {
  if (!inventory.slots.some((i) => i?.kind === 'map')) addItem(inventory, items.create('map'));
}

/**
 * game: { home, world, items, car, monster, director, player, look, inventory, vitals }.
 */
export function capture(game, now = Date.now()) {
  const { home, world, items, car, monster, director, player, look, inventory, vitals } = game;
  return clone({
    version: SAVE_VERSION,
    info: {
      savedAt: now,
      night: home.data.night,
      time: home.data.time,
      health: vitals.health,
      state: vitals.state,
      battery: Math.floor(home.data.battery),
    },
    world: {
      maps: 1, // у игроков уже есть карта
      home: home.data,
      doors: world.doors.state(),
      items: items.state,
      car: car.state,
      monster: { pos: monster.pos, yaw: monster.yaw, state: monster.state, enraged: monster.enraged },
      director: director.data,
      player: {
        pos: player.pos, crouching: player.crouching, yaw: look.yaw, pitch: look.pitch,
      },
      inventory,
      vitals,
    },
  });
}

/**
 * Восстанавливает мир поверх только что начатой игры.
 * Возвращает { inventory, vitals, crouching } — их хранит вызывающий код.
 */
export function apply(game, save) {
  const { home, world, items, car, monster, director, player, look } = game;
  const data = clone(save.world);
  Object.assign(home.data, data.home);
  world.doors.restore(data.doors);
  items.state.nextId = data.items.nextId;
  items.state.dropped.splice(0, items.state.dropped.length, ...data.items.dropped);
  // В старых сохранениях припасов нет: остаётся только что разложенное.
  if (data.items.stash) {
    items.state.stash = data.items.stash;
    items.state.searched = data.items.searched;
  }
  car.restore(data.car);
  Object.assign(director.data, data.director);
  Object.assign(player.pos, data.player.pos);
  Object.assign(player.vel, { x: 0, y: 0, z: 0 });
  player.crouching = data.player.crouching;
  look.yaw = data.player.yaw;
  look.pitch = data.player.pitch;
  monster.restore(data.monster); // после часов и тихой ночи
  game.ram?.reset(); // Барана не сохраняем: придёт заново
  if (!data.maps) giveMap(items, data.inventory);
  return {
    inventory: data.inventory,
    vitals: { ...createVitals(), ...data.vitals },
    crouching: data.player.crouching,
  };
}

/** Игрок сессии в виде, который понимают capture/apply. */
export const playerGame = (session, p) => ({
  home: session.home, world: session.world, items: session.items, car: session.car,
  monster: session.monster, ram: session.ram, director: session.director,
  player: p.body, look: p.look, inventory: p.inventory, vitals: p.vitals,
});

const personal = (p) => ({
  pos: p.body.pos, crouching: p.body.crouching, yaw: p.look.yaw, pitch: p.look.pitch,
  inventory: p.inventory, vitals: p.vitals,
});

/** Комната LAN: мир, хост и все, кто в ней бывал (roster — их цвета). */
export function captureRoom(session, roster, hostId = 'me', now = Date.now()) {
  const save = capture(playerGame(session, session.players.get(hostId)), now);
  save.world.roster = clone(roster);
  save.world.others = clone(Object.fromEntries(
    [...session.players.values()].filter((p) => p.id !== hostId).map((p) => [p.id, personal(p)])));
  return save;
}

/** Поверх чистой сессии, где есть только хост. Гости вернутся со своими вещами. */
export function applyRoom(session, save, hostId = 'me') {
  const host = session.players.get(hostId);
  const loaded = apply(playerGame(session, host), save);
  host.inventory = loaded.inventory;
  host.vitals = loaded.vitals;
  // Гости ещё не подключились: их места в машине свободны.
  const seats = session.car.state.seats;
  seats.forEach((id, i) => { if (id !== null && id !== hostId) seats[i] = null; });
  const roster = clone(save.world.roster ?? {});
  for (const [id, data] of Object.entries(clone(save.world.others ?? {}))) {
    const p = session.addPlayer(id, roster[id] ?? 1);
    Object.assign(p.body.pos, data.pos);
    p.body.crouching = data.crouching;
    Object.assign(p.look, { yaw: data.yaw, pitch: data.pitch });
    p.inventory = data.inventory;
    if (!save.world.maps) giveMap(session.items, p.inventory);
    p.vitals = { ...p.vitals, ...data.vitals };
    p.online = false;
  }
  return roster;
}
