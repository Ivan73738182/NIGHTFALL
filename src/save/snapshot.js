// Снимок всего мира и его восстановление. Только данные, без Three.js.
import { createVitals } from '../player/vitals.js';
import { SAVE_VERSION } from './slots.js';

const clone = (v) => JSON.parse(JSON.stringify(v));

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
  car.restore(data.car);
  Object.assign(director.data, data.director);
  Object.assign(player.pos, data.player.pos);
  Object.assign(player.vel, { x: 0, y: 0, z: 0 });
  player.crouching = data.player.crouching;
  look.yaw = data.player.yaw;
  look.pitch = data.player.pitch;
  monster.restore(data.monster); // после часов и тихой ночи
  return {
    inventory: data.inventory,
    vitals: { ...createVitals(), ...data.vitals },
    crouching: data.player.crouching,
  };
}
