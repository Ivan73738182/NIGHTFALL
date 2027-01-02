// Игровой мир на одного–четырёх игроков. Без Three.js и без сети.
// Одиночная игра и хост выполняют step() и act(); гость только повторяет снимки хоста
// и сам двигает своего персонажа (stepLocal).
import { createCar, SEATS, toWorld } from '../car/car.js';
import { benchNear, BRACEABLE, costText, craft, missing, RECIPES, REPAIRS, spend } from '../craft/recipes.js';
import { createDirector } from '../events/director.js';
import { lookPoint, RADIO, RADIO_PAUSE } from './radio.js';
import { findInteraction } from '../home/interactions.js';
import { DESK, nearDesk } from '../world/plan/cameras.js';
import { createHome } from '../home/state.js';
import { heldItem, ITEMS, label, moveItem, removeItem, selectSlot, takeOne, toggleTorch } from '../items/inventory.js';
import { containerAt, restockLoot, scatterLoot } from '../items/loot.js';
import { createItemWorld, giveItem, HAND_REACH, reviveAlly } from '../items/world.js';
import { CARE, interrupted, progress, startCare } from './care.js';
import { armedWith, GUN, gunOf } from '../items/weapons.js';
import { shotHit, strikeHit } from './melee.js';
import { createMonster } from '../monster/brain.js';
import { createNav, inSafeZone } from '../monster/nav.js';
import { hatchNear, inBunker, ladderNear } from '../world/plan/bunkers.js';
import { createRam } from '../monster/ram.js';
import { RAM } from '../monster/ramconfig.js';
import { lineOfSight } from '../monster/senses.js';
import { BODY, separate } from '../player/bodies.js';
import { createPlayer, playerHeight, stepPlayer } from '../player/physics.js';
import { pushOut } from '../world/unstuck.js';
import { PLAYER } from '../config.js';
import { createVitals, damage, exert, makeNoise, NOISE, stepVitals, VITALS } from '../player/vitals.js';
import { createWorld } from '../world/collision.js';
import { trunksIn } from '../world/flora/plan.js';
import { STREET_LAMPS } from '../world/plan/lamps.js';

export const MAX_PLAYERS = 4;
const HEAL = 50; // здоровья за одну аптечку
const BATTERY = 50; // % заряда фонарика
export const CANISTERS = [{ x: 9.25, y: 0.02, z: -14.4 }, { x: 9.25, y: 0.02, z: -15.1 }];
const IDLE = { moveX: 0, moveY: 0, yaw: 0, run: false, crouch: false, jump: false };
const copy = (v) => JSON.parse(JSON.stringify(v));

export function createSession() {
  const world = createWorld();
  const home = createHome();
  world.wards = home.wards;
  world.wet = () => home.data.weather === 'rain' || home.data.weather === 'storm';
  world.hour = () => home.hunterHour();
  world.lamps = home.powered;
  world.dark = () => !home.powered(); // без электричества дом не убежище
  const director = createDirector();
  const car = createCar(world);
  world.carBody = car.bodyPoints;
  world.quietNight = () => director.data.quietNight;
  const items = createItemWorld();
  const monster = createMonster(world);
  const nav = createNav(world.boxes, world.groundAt, world.waterAt, world.trunks);
  const ram = createRam(world, nav);
  const ramWarned = new Set();
  /** Кого машина не проезжает насквозь. */
  const beasts = () => [monster, ram].filter((b) => b.state !== 'away')
    .map((b) => ({ x: b.pos.x, z: b.pos.z, r: 0.5 }));
  // Вместе со стволами по соседству: в общем списке их нет.
  const nearby = (pos) => world.around?.(pos) ?? world.boxes;
  const players = new Map();
  const warned = new Set(); // кому уже объяснили, что его не убить
  let outbox = []; // события для экранов и звука: { type, to?, ... }
  let witness = 0; // чьими глазами director выбирает следующее событие

  const emit = (type, data = {}) => outbox.push({ type, ...data });
  const say = (text, to) => emit('say', { text, to });
  const online = () => [...players.values()].filter((p) => p.online);
  const seatOf = (p) => car.seatOf(p.id);
  const actors = () => online().filter((p) => seatOf(p) < 0 && p.vitals.state !== 'dead').map((p) => p.body);

  function newPlayer(id, color) {
    return {
      id,
      color,
      online: true,
      remote: false,
      body: createPlayer(world.spawn),
      look: { yaw: Math.PI / 2, pitch: 0 }, // в начале смотрим на камин
      vitals: createVitals(),
      inventory: items.loadout(),
      drive: { throttle: 0, steer: 0 },
      epoch: 0, // растёт при каждом переносе игрока, чтобы отбросить старые пакеты гостя
      ack: 0, // номер последнего выполненного действия гостя
      swing: 0, // счётчик ударов: по нему другие телефоны играют замах
      attackWait: 0,
      radioWait: 0, // пауза между сигналами по рации
      desk: false, // сидит за компьютером
      pan: null,   // поворот камеры, за которой смотрит
      care: null,  // идёт перевязка (game/care.js)
    };
  }

  /** Новый или вернувшийся игрок: вещи и здоровье сохраняются за его id. */
  function addPlayer(id, color) {
    let p = players.get(id);
    if (p) {
      p.online = true;
      p.color = color;
      p.epoch += 1;
      p.ack = 0;
      p.desk = false;
      p.care = null;
    } else {
      p = newPlayer(id, color);
      players.set(id, p);
    }
    return p;
  }

  function removePlayer(id) {
    const p = players.get(id);
    if (!p) return;
    if (seatOf(p) >= 0) leaveCar(p, true);
    if (p.desk) leaveDesk(p);
    p.online = false;
    p.drive = { throttle: 0, steer: 0 };
  }

  const teleport = (p) => {
    p.epoch += 1;
    emit('teleport', { to: p.id, pos: { ...p.body.pos }, yaw: p.look.yaw, pitch: p.look.pitch, seat: seatOf(p), epoch: p.epoch });
  };

  const deskTaken = () => online().some((o) => o.desk);

  function sitAtDesk(p) {
    if (deskTaken()) return;
    p.desk = true;
    p.inventory.held = null;
    for (const item of p.inventory.slots) if (item?.kind === 'torch') item.on = false;
    Object.assign(p.body.pos, DESK.seat);
    Object.assign(p.body.vel, { x: 0, y: 0, z: 0 });
    p.body.crouching = false;
    p.look.yaw = DESK.yaw;
    p.look.pitch = -0.1;
    teleport(p);
  }

  function leaveDesk(p) {
    p.desk = false;
    Object.assign(p.body.pos, DESK.stand);
    p.look.yaw = DESK.yaw;
    p.look.pitch = 0;
    teleport(p);
  }

  function sit(p, seat) {
    if (!car.enter(seat, p.id)) return;
    p.look.yaw = 0; // в машине взгляд считается от её носа
    p.look.pitch = -0.2;
    p.inventory.held = null;
    for (const item of p.inventory.slots) if (item?.kind === 'torch') item.on = false;
    Object.assign(p.body.vel, { x: 0, y: 0, z: 0 });
    p.body.crouching = false;
    Object.assign(p.body.pos, toWorld(car.state, SEATS[seat].x, SEATS[seat].z));
    teleport(p);
  }

  function leaveCar(p, force = false) {
    const yaw = car.state.yaw + p.look.yaw;
    const spot = car.exit(p.id, force)
      ?? (force ? (car.state.seats[seatOf(p)] = null, { ...p.body.pos }) : null);
    if (!spot) return false;
    Object.assign(p.body.pos, spot);
    p.body.crouching = false;
    p.look.yaw = yaw;
    p.drive = { throttle: 0, steer: 0 };
    teleport(p);
    return true;
  }

  const near = (a, b) => Math.abs(a.body.pos.y - b.body.pos.y) < 1.2
    && Math.hypot(a.body.pos.x - b.body.pos.x, a.body.pos.z - b.body.pos.z) <= HAND_REACH;
  const view = (p) => ({ pos: p.body.pos, vitals: p.vitals, inventory: p.inventory });

  /** Кому можно передать вещь: ближайший живой игрок рядом. */
  function giveTarget(id) {
    const p = players.get(id);
    if (!p || p.vitals.state !== 'alive' || seatOf(p) >= 0) return null;
    return online().find((o) => o !== p && o.vitals.state === 'alive' && seatOf(o) < 0 && near(p, o)) ?? null;
  }

  /** Что сделает кнопка действия: { key, text, run? } или null. */
  function prompt(id) {
    const p = players.get(id);
    if (!p || p.vitals.state !== 'alive' || seatOf(p) >= 0 || p.desk) return null;
    const { pos } = p.body;
    const inv = p.inventory;
    const { yaw } = p.look;

    if (p.care) {
      const verb = p.care.kind === 'revive' ? 'Поднимаю союзника' : 'Перевязываюсь';
      return { key: 'care', text: `${verb}… ${Math.floor(progress(p.care) * 100)}%`, progress: progress(p.care) };
    }

    const fallen = online().find((o) => o !== p && o.vitals.state === 'downed' && near(p, o));
    if (fallen) {
      if (!inv.slots.some((i) => i?.kind === 'medkit')) return { key: 'revive', text: 'Нужна аптечка, чтобы поднять' };
      return {
        key: `revive:${fallen.id}`,
        text: 'Поднять союзника',
        run: () => {
          p.care = startCare('revive', p, fallen.id);
          say('Тебя поднимают…', fallen.id);
        },
      };
    }

    const entry = items.target(pos, yaw, nearby(pos));
    if (entry) {
      const { item } = entry;
      return {
        key: `item:${item.id}`,
        text: `Подобрать: ${label(item)}`,
        run: () => {
          if (items.pickup(item.id, inv) === 'full') say('Инвентарь полон', p.id);
        },
      };
    }

    if (Math.hypot(pos.x - car.state.x, pos.z - car.state.z) < 2.9 && heldItem(inv)?.kind === 'fuel') {
      if (car.state.fuel > 99) return { key: 'tank', text: 'Бак полон' };
      return { key: 'refuel', text: `Заправить · бак ${Math.floor(car.state.fuel)}%`, run: () => car.refuel(inv) };
    }
    const seat = car.nearestSeat(pos);
    if (seat >= 0) return { key: `seat:${seat}`, text: SEATS[seat].name, run: () => sit(p, seat) };

    if (nearDesk(pos)) {
      if (deskTaken()) return { key: 'desk', text: 'Компьютер занят' };
      return { key: 'desk', text: 'Сесть за компьютер', run: () => sitAtDesk(p) };
    }

    const point = findInteraction(home, inv, pos, yaw, items.create);
    if (point) return { key: `home:${point.id}`, text: point.text, run: point.run };

    const stock = containerAt(items.state.searched, pos, yaw, nearby(pos));
    if (stock) {
      return {
        key: `loot:${stock.id}`,
        text: `Обыскать ${stock.name}`,
        run: () => {
          const found = items.search(stock.id, inv);
          if (found.full) say('Инвентарь полон', p.id);
          else say(found.empty ? 'Здесь пусто' : `Найдено: ${ITEMS[found.kind].name}`, p.id);
        },
      };
    }

    const secret = secretNear(p);
    if (secret) return secret;

    const lamp = brokenLampNear(p);
    if (lamp) return lamp;

    const door = world.doors.target(pos, yaw);
    if (!door) return selfUse(p) ?? (benchNear(pos) ? { key: 'bench', text: 'Верстак', run: () => {} } : null);
    const { id: doorId, kind, axis, at, fixed, y } = door.def;
    // С досками в руке у закрытой двери дома — укрепить.
    if (heldItem(inv)?.kind === 'planks' && !door.open && BRACEABLE.includes(doorId) && !home.data.braced[doorId]) {
      const lack = missing(inv, REPAIRS.brace);
      if (lack.length) return { key: 'brace', text: `Укрепить дверь: не хватает ${costText(lack)}` };
      return {
        key: `brace:${doorId}`,
        text: 'Укрепить дверь (доски 3, металл 1)',
        run: () => {
          if (!spend(inv, REPAIRS.brace)) return;
          home.data.braced[doorId] = 1;
          emit('craft');
          makeNoise(p.vitals, NOISE.door);
          say('Дверь укреплена', p.id);
        },
      };
    }
    return {
      key: `door:${doorId}`,
      text: `${door.open ? 'Закрыть' : 'Открыть'} ${kind === 'slide' ? 'ворота' : 'дверь'}`,
      run: () => {
        if (!world.doors.toggle(doorId, actors())) return;
        emit('door', { open: world.doors.state()[doorId], at: doorSpot(door.def) });
        makeNoise(p.vitals, NOISE.door);
        p.doorNoise = 1;
        monster.hear(axis === 'x' ? { x: at, y, z: fixed } : { x: fixed, y, z: at });
      },
    };
  }

  /** Где стоит дверь: оттуда и слышно. */
  function doorSpot({ axis, at, fixed, y }) {
    return axis === 'x' ? { x: at, y: y + 1, z: fixed } : { x: fixed, y: y + 1, z: at };
  }

  /** Тайный люк сверху или лестница внизу. */
  function secretNear(p) {
    const { pos } = p.body;
    const below = inBunker(pos.x);
    const place = below ? ladderNear(pos) : hatchNear(pos);
    if (!place) return null;
    return {
      key: `${below ? 'up' : 'hatch'}:${place.id}`,
      text: below ? 'Подняться наверх' : 'Открыть тайный люк',
      run: () => {
        home.data.found ??= {};
        if (!below && !home.data.found[place.id]) {
          home.data.found[place.id] = 1;
          say(`Найдено: ${place.name}. Отмечено на карте`, p.id);
        }
        Object.assign(p.body.pos, below ? { x: place.hatch.x, y: place.hatch.y + 0.05, z: place.hatch.z } : place.entry);
        Object.assign(p.body.vel, { x: 0, y: 0, z: 0 });
        p.body.crouching = false;
        if (!below) p.look.yaw = Math.PI; // лицом в комнату
        p.look.pitch = 0;
        emit('craft'); // стук крышки
        teleport(p);
      },
    };
  }

  /** Разбитый фонарь под боком: починить или узнать, чего не хватает. */
  function brokenLampNear(p) {
    const { pos } = p.body;
    const index = STREET_LAMPS.findIndex((l, i) => l.broken && !home.data.fixedLamps[i]
      && Math.abs(l.ground - pos.y) < 1.2 && Math.hypot(l.postX - pos.x, l.postZ - pos.z) < 1.4);
    if (index < 0) return null;
    const lack = missing(p.inventory, REPAIRS.lamp);
    if (lack.length) return { key: 'lamp', text: `Фонарь разбит: не хватает ${costText(lack)}` };
    return {
      key: `lamp:${index}`,
      text: 'Починить фонарь',
      run: () => {
        if (!spend(p.inventory, REPAIRS.lamp)) return;
        home.data.fixedLamps[index] = 1;
        emit('craft');
        say('Фонарь снова исправен', p.id);
      },
    };
  }

  /** Что можно сделать с вещью в руке, когда рядом больше нечего нажать. */
  function selfUse(p) {
    const inv = p.inventory;
    const held = heldItem(inv);
    if (held?.kind === 'medkit' && p.vitals.health < VITALS.maxHealth) {
      return {
        key: 'heal',
        text: 'Перевязаться',
        run: () => {
          p.care = startCare('heal', p, p.id);
        },
      };
    }
    if (held?.kind === 'battery') {
      const torch = inv.slots.find((i) => i?.kind === 'torch' && i.charge <= 70);
      if (torch) {
        return {
          key: 'reload',
          text: 'Вставить батарейки в фонарик',
          run: () => {
            torch.charge = Math.min(100, torch.charge + BATTERY);
            takeOne(inv, inv.held);
          },
        };
      }
    }
    return null;
  }

  /** Можно ли сейчас ударить или выстрелить: в руке оружие, прошла пауза, есть силы. */
  function weaponReady(id) {
    const p = players.get(id);
    if (!p || p.vitals.state !== 'alive' || seatOf(p) >= 0 || p.attackWait > 0) return null;
    const weapon = armedWith(heldItem(p.inventory));
    return weapon && p.vitals.stamina >= weapon.stamina ? weapon : null;
  }

  const spare = (inv) => inv.slots.reduce((n, i) => n + (i?.kind === 'ammo' ? i.n ?? 1 : 0), 0);

  /** Сколько патронов можно сейчас вложить в пистолет из руки (0 — нечего или не надо). */
  function reloadable(inv) {
    const item = heldItem(inv);
    return gunOf(item) ? Math.min(GUN.mag - item.ammo, spare(inv)) : 0;
  }

  /** Патроны переходят сразу, а стрелять нельзя, пока идёт перезарядка. */
  function load(inv) {
    const item = heldItem(inv);
    let left = reloadable(inv);
    item.ammo += left;
    for (let i = 0; i < inv.slots.length && left > 0; i++) {
      while (left > 0 && inv.slots[i]?.kind === 'ammo') {
        takeOne(inv, i);
        left -= 1;
      }
    }
  }

  const chest = (p) => ({ x: p.body.pos.x, y: p.body.pos.y + 1.2, z: p.body.pos.z });

  function reload(p) {
    if (seatOf(p) >= 0 || p.attackWait > 0 || !reloadable(p.inventory)) return;
    load(p.inventory);
    p.attackWait = GUN.reload * (p.remote ? 0.75 : 1);
    emit('reload', { by: p.id, at: chest(p) });
  }

  /** Попали по монстру: вреда нет, но он это заметил. */
  function strikeMonster(p) {
    const calm = !monster.enraged;
    const react = monster.strike(p.body.pos);
    if (calm && monster.enraged) say('Не надо было идти за ним…');
    if (!warned.has(p.id)) {
      warned.add(p.id);
      say('Его это не берёт. Только сбивает с шага', p.id);
    }
    return react;
  }

  function strikeRam(p) {
    const react = ram.strike();
    if (!ramWarned.has(p.id)) {
      ramWarned.add(p.id);
      say('Барана не убить. Уходи с его пути', p.id);
    }
    return react;
  }

  /** Сигнал: только водитель. Друзей зовёт, но и монстр слышит. */
  function honk(p) {
    if (seatOf(p) !== 0 || p.attackWait > 0) return;
    p.attackWait = 1;
    const at = { x: car.state.x, y: car.state.y + 1, z: car.state.z };
    emit('horn', { at });
    makeNoise(p.vitals, NOISE.horn);
    monster.hear({ x: at.x, y: car.state.y, z: at.z }, NOISE.horn);
  }

  /** Сигнал по рации: все видят, кто зовёт и куда он смотрит. Лежачий тоже может позвать. */
  function radio(id, msg) {
    const p = players.get(id);
    if (!p?.online || p.vitals.state === 'dead' || !Object.hasOwn(RADIO, msg) || p.radioWait > 0) return;
    p.radioWait = RADIO_PAUSE;
    const seat = seatOf(p);
    const height = seat >= 0 ? 1.2 : p.vitals.state === 'downed' ? 0.35
      : p.body.crouching ? PLAYER.crouchEye : PLAYER.standEye;
    const eye = { x: p.body.pos.x, y: p.body.pos.y + height, z: p.body.pos.z };
    const between = (a, b) => world.between?.(a, b) ?? world.boxes;
    // «Ко мне» и «Помоги» показывают на самого зовущего, «Бежим» — на то, что он видит.
    const point = msg === 'run'
      ? lookPoint(eye, gaze(p), p.look.pitch, between, world.groundAt)
      : { x: p.body.pos.x, y: p.body.pos.y + 1.5, z: p.body.pos.z };
    emit('radio', { by: p.id, msg, color: p.color, point });
  }

  function shoot(p, item) {
    if (item.ammo <= 0) return;
    item.ammo -= 1;
    p.attackWait = GUN.cooldown * (p.remote ? 0.75 : 1);
    p.swing += 1;
    const aim = (beast) => shotHit(p.body, p.look.yaw, p.look.pitch, GUN.range, beast,
      (a, b) => world.between?.(a, b) ?? world.boxes, world.groundAt);
    let hit = aim(monster);
    const atRam = !hit && aim(ram) === 'monster';
    if (atRam) hit = 'monster';
    // Выстрел слышно далеко — и монстру тоже.
    makeNoise(p.vitals, NOISE.shot);
    let react = null;
    if (atRam) react = strikeRam(p);
    else if (hit) react = strikeMonster(p);
    else monster.hear({ ...p.body.pos }, NOISE.shot);
    emit('shot', { by: p.id, hit, react, at: chest(p) });
  }

  function attack(p) {
    const weapon = weaponReady(p.id);
    if (!weapon) return;
    const inv = p.inventory;
    const item = heldItem(inv);
    if (gunOf(item)) return shoot(p, item);
    exert(p.vitals, weapon.stamina);
    // Гостю пауза чуть короче: пакеты приходят неровно.
    p.attackWait = weapon.cooldown * (p.remote ? 0.75 : 1);
    p.swing += 1;
    const reach = (beast) => strikeHit(p.body, p.look.yaw, weapon.reach, beast, (a, b) => world.between?.(a, b) ?? world.boxes);
    let hit = reach(monster);
    const atRam = hit !== 'monster' && reach(ram) === 'monster';
    if (atRam) hit = 'monster';
    const react = atRam ? strikeRam(p) : hit === 'monster' ? strikeMonster(p) : null;
    emit('swing', { by: p.id, hit, react, at: chest(p) });
    if (!hit) return;
    makeNoise(p.vitals, NOISE.door);
    item.dur = (item.dur ?? weapon.dur) - 1;
    if (item.dur <= 0) {
      removeItem(inv, inv.held);
      say(`${ITEMS[item.kind].name}: сломалось`, p.id);
    }
  }

  /**
   * Действие игрока. { type: 'use', key } | 'torch' | 'select' | 'move' | 'drop' | 'give' | 'exit' | 'craft' | 'attack' | 'reload' | 'horn'
   */
  function act(id, action) {
    if (action.type === 'radio') return radio(id, action.msg);
    const p = players.get(id);
    if (!p?.online || p.vitals.state !== 'alive') return;
    const seat = seatOf(p);
    const inv = p.inventory;
    const index = Number.isInteger(action.index) ? action.index : -1;
    // За компьютером можно только встать.
    if (p.desk) {
      if (action.type === 'stand') leaveDesk(p);
      return;
    }
    switch (action.type) {
      case 'use': {
        const found = prompt(id);
        if (found?.run && found.key === action.key) found.run();
        break;
      }
      case 'torch': {
        // За рулём кнопка фонарика включает фары.
        if (seat >= 0) {
          if (seat === 0) car.state.lights = !car.state.lights;
          break;
        }
        const problem = toggleTorch(inv);
        if (problem) say(problem, id);
        break;
      }
      case 'select':
        if (seat < 0) selectSlot(inv, index);
        break;
      case 'move':
        if (Number.isInteger(action.to) && index >= 0) moveItem(inv, index, action.to);
        break;
      case 'drop':
        if (seat < 0 && index >= 0) items.drop(inv, index, p.body.pos, p.look.yaw, nearby(p.body.pos), world.groundAt);
        break;
      case 'craft': {
        if (seat >= 0 || !benchNear(p.body.pos)) {
          say('Крафтить можно только у верстака', id);
          break;
        }
        const recipe = RECIPES.find((r) => r.id === action.recipe);
        if (!recipe) break;
        const result = craft(inv, recipe.id, items.create);
        if (result === 'ok') {
          emit('craft');
          makeNoise(p.vitals, NOISE.door);
          say(`Готово: ${ITEMS[recipe.out].name}`, id);
        } else say(result === 'full' ? 'Инвентарь полон' : 'Не хватает припасов', id);
        break;
      }
      case 'give': {
        const other = giveTarget(id);
        const item = inv.slots[index];
        if (other && item && giveItem(view(p), view(other), index)) {
          say(`Тебе передали: ${ITEMS[item.kind].name}`, other.id);
          say(`Передано: ${ITEMS[item.kind].name}`, id);
        }
        break;
      }
      case 'attack':
        attack(p);
        break;
      case 'reload':
        reload(p);
        break;
      case 'horn':
        honk(p);
        break;
      case 'exit':
        if (seat >= 0 && !leaveCar(p)) say('Здесь не выйти', id);
        break;
      default:
    }
  }

  /**
   * Гость показывает своё действие сразу, не дожидаясь хоста: фонарик, фары, слот, дверь.
   * Решает всё равно хост — его следующий снимок это подтвердит или отменит.
   */
  function predict(id, action) {
    const p = players.get(id);
    if (!p || p.vitals.state !== 'alive') return;
    const seat = seatOf(p);
    if (action.type === 'reload') {
      if (seat >= 0 || !reloadable(p.inventory)) return;
      load(p.inventory);
      p.attackWait = GUN.reload;
    } else if (action.type === 'attack') {
      // Силы и паузу гость считает у себя, исход удара — у хоста.
      const weapon = weaponReady(id);
      if (!weapon) return;
      exert(p.vitals, weapon.stamina);
      p.attackWait = weapon.cooldown;
    } else if (action.type === 'torch') {
      if (seat === 0) car.state.lights = !car.state.lights;
      else if (seat < 0) toggleTorch(p.inventory);
    } else if (action.type === 'select') {
      if (seat < 0) selectSlot(p.inventory, action.index);
    } else if (action.type === 'use' && action.key?.startsWith('door:') && seat < 0) {
      world.doors.toggle(action.key.slice(5), actors());
    }
  }

  /** Перевязки идут своим временем; решает только хозяин мира. */
  function tickCare(dt) {
    for (const p of online()) {
      const { care } = p;
      if (!care) continue;
      const target = players.get(care.target);
      const ok = care.kind === 'heal'
        ? heldItem(p.inventory)?.kind === 'medkit' && seatOf(p) < 0 && !p.desk
        : Boolean(target?.online) && target.vitals.state === 'downed' && near(p, target)
          && p.inventory.slots.some((i) => i?.kind === 'medkit');
      const why = interrupted(p, ok);
      if (why) {
        p.care = null;
        say(why === 'moved' ? 'Перевязка прервана: ты отошёл' : 'Перевязка прервана', p.id);
        continue;
      }
      // Пока поднимают, время упавшего не уходит.
      if (care.kind === 'revive') target.vitals.downLeft = Math.min(VITALS.downTime, target.vitals.downLeft + dt);
      if ((care.left -= dt) > 0) continue;
      p.care = null;
      if (care.kind === 'heal') {
        p.vitals.health = Math.min(VITALS.maxHealth, p.vitals.health + HEAL);
        takeOne(p.inventory, p.inventory.held);
        say('Перевязка готова', p.id);
      } else if (reviveAlly(view(p), view(target))) {
        say(`Тебя подняли. Здоровье ${VITALS.reviveHealth}`, target.id);
        say('Союзник снова на ногах', p.id);
      }
    }
  }

  /** Кто стоит на пути: другие игроки на ногах и звери. */
  function bodiesNear(self) {
    const list = [];
    for (const o of players.values()) {
      if (o === self || !o.online || o.desk || o.vitals.state !== 'alive' || seatOf(o) >= 0) continue;
      list.push({ x: o.body.pos.x, y: o.body.pos.y, z: o.body.pos.z, min: BODY.player });
    }
    for (const [beast, min] of [[monster, BODY.monster], [ram, BODY.ram]]) {
      if (beast.state !== 'away') list.push({ x: beast.pos.x, y: beast.pos.y, z: beast.pos.z, min });
    }
    return list;
  }

  /** Движение, выносливость и шум своего персонажа. */
  function stepLocal(id, command, dt) {
    const p = players.get(id);
    if (!p) return;
    const seat = seatOf(p);
    p.attackWait = Math.max(0, p.attackWait - dt);
    const allowed = stepVitals(p.vitals, p.desk ? IDLE : command, p.body, dt);
    if (seat >= 0) {
      Object.assign(p.body.pos, toWorld(car.state, SEATS[seat].x, SEATS[seat].z));
      // Мотор слышно: стоящий — тише, едущий — далеко.
      p.vitals.noise = car.state.fuel > 0 && car.state.seats[0] !== null ? (car.state.speed ? 20 : 9) : 0;
    } else if (p.desk) {
      Object.assign(p.body.pos, DESK.seat);
    } else {
      // По пояс в воде идти тяжело.
      const wading = world.waterAt(p.body.pos.x, p.body.pos.z) > 0.45 && p.body.pos.y < -1.2;
      const slowed = wading
        ? { ...allowed, moveX: allowed.moveX * 0.55, moveY: allowed.moveY * 0.55, run: false, jump: false }
        : allowed;
      // Наехала машина или оказался внутри дерева — сначала выталкиваем.
      const around = nearby(p.body.pos);
      const pushed = pushOut(p.body.pos, PLAYER.halfWidth, playerHeight(p.body), around, world.groundAt);
      const solid = pushed ? nearby(p.body.pos) : around;
      stepPlayer(p.body, slowed, dt, solid, world.groundAt);
      if (p.vitals.state === 'alive') separate(p.body.pos, bodiesNear(p), PLAYER.halfWidth, playerHeight(p.body), solid);
    }
  }

  /** Гость прислал своё положение; здоровье и вещи остаются за хостом. */
  function setRemote(id, m) {
    const p = players.get(id);
    if (!p?.online || m.e !== p.epoch) return;
    const ok = (v) => Number.isFinite(v?.x) && Number.isFinite(v?.y) && Number.isFinite(v?.z);
    if (seatOf(p) < 0 && !p.desk && p.vitals.state === 'alive' && ok(m.pos) && ok(m.vel)) {
      Object.assign(p.body.pos, { x: m.pos.x, y: m.pos.y, z: m.pos.z });
      Object.assign(p.body.vel, { x: m.vel.x, y: m.vel.y, z: m.vel.z });
      p.body.crouching = Boolean(m.c);
      p.body.onGround = Boolean(m.g);
    }
    if (Number.isFinite(m.yaw) && Number.isFinite(m.pitch)) {
      p.look.yaw = m.yaw;
      p.look.pitch = m.pitch;
    }
    const cam = m.cam;
    p.pan = p.desk && Number.isInteger(cam?.index) && Number.isFinite(cam.angle)
      ? { index: cam.index, angle: cam.angle } : null;
    const axis = (v) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
    p.drive = { throttle: axis(m.drive?.throttle), steer: axis(m.drive?.steer) };
  }

  function targetOf(p) {
    const seat = seatOf(p);
    const speed = seat >= 0 ? car.state.speed : 0;
    return {
      id: p.id,
      pos: p.body.pos,
      vel: seat >= 0 ? { x: -Math.sin(car.state.yaw) * speed, y: 0, z: -Math.cos(car.state.yaw) * speed } : p.body.vel,
      crouching: seat < 0 && p.body.crouching,
      noise: p.vitals.noise,
      downed: p.vitals.state !== 'alive',
      light: seat >= 0 ? car.state.lights : Boolean(heldItem(p.inventory)?.on),
      shielded: seat >= 0 && Math.abs(speed) > 2, // на ходу не достать
    };
  }

  /** Куда смотрит игрок (в машине — вместе с ней). */
  const gaze = (p) => p.look.yaw + (seatOf(p) >= 0 ? car.state.yaw : 0);

  function directorContext() {
    const alive = online().filter((p) => p.vitals.state === 'alive' && !inBunker(p.body.pos.x));
    const p = alive[witness % Math.max(alive.length, 1)] ?? online()[0];
    if (!p || inBunker(p.body.pos.x)) return null;
    const { pos } = p.body;
    return {
      hour: home.hunterHour(),
      dark: home.data.dark,
      night: home.data.night,
      pos,
      yaw: gaze(p),
      torch: Boolean(heldItem(p.inventory)?.on),
      viewers: alive.map((o) => ({ pos: o.body.pos, yaw: gaze(o) })),
      inHome: inSafeZone,
      nearTree: (x, z) => trunksIn(x - 2.5, z - 2.5, x + 2.5, z + 2.5).length > 0,
      indoors: inSafeZone(pos.x, pos.z),
      powered: home.powered(),
      monster: monster.state === 'away' ? null : monster.pos,
      isFreeAt: nav.isFreeAt,
      canSee: (x, z) => {
        const eye = { x: pos.x, y: pos.y + 1.6, z: pos.z };
        const spot = { x, y: world.groundAt(x, z) + 1.8, z };
        return lineOfSight(eye, spot, world.between?.(eye, spot) ?? world.boxes);
      },
    };
  }

  /** Один тик мира. commands: { id: команда } — только для игроков на этом телефоне. */
  function step(dt, commands = {}) {
    const everyone = online();
    const torches = everyone.flatMap((p) => p.inventory.slots.filter((i) => i?.kind === 'torch'));
    // Упавшего сбрасывает со стула.
    for (const p of everyone) if (p.desk && p.vitals.state !== 'alive') leaveDesk(p);
    const watcher = everyone.find((p) => p.desk);
    home.data.pan = watcher?.pan ?? null;
    for (const type of home.update(dt, torches, Boolean(watcher))) {
      if (type === 'thunder') emit('thunder');
      else emit('home', { name: type });
      // Прожита ещё одна ночь: припасы в домах появляются снова.
      if (type === 'morning') restockLoot(items, Math.floor(Math.random() * 1e9));
      // Каждое утро в гараже появляется канистра, если запас кончился.
      const inGarage = (d) => d.item.kind === 'fuel' && Math.hypot(d.pos.x - CANISTERS[0].x, d.pos.z - CANISTERS[0].z) < 6;
      if (type === 'morning' && !items.state.dropped.some(inGarage)) {
        items.spawn('fuel', CANISTERS[0]);
      }
    }
    tickCare(dt);
    breakDoors();
    freeBeasts();
    world.doors.update(dt, [...actors(), ...car.bodyPoints()]);
    const driver = everyone.find((p) => seatOf(p) === 0);
    const input = !driver ? {} : driver.remote ? driver.drive
      : { throttle: commands[driver.id]?.moveY ?? 0, steer: commands[driver.id]?.moveX ?? 0 };
    car.update(dt, input, beasts());

    for (const p of everyone) {
      p.radioWait = Math.max(0, (p.radioWait ?? 0) - dt);
      if (!p.remote) stepLocal(p.id, commands[p.id] ?? IDLE, dt);
      else {
        // Гость: таймеры здоровья и шум считаем здесь.
        if (seatOf(p) >= 0) Object.assign(p.body.pos, toWorld(car.state, SEATS[seatOf(p)].x, SEATS[seatOf(p)].z));
        stepVitals(p.vitals, IDLE, p.body, dt);
        p.attackWait = Math.max(0, p.attackWait - dt);
        if (seatOf(p) >= 0) p.vitals.noise = car.state.fuel > 0 && driver ? (car.state.speed ? 20 : 9) : 0;
      }
    }

    // Кто под землёй, того звери не чуют.
    const targets = everyone.filter((p) => p.vitals.state !== 'dead' && !inBunker(p.body.pos.x)).map(targetOf);
    const action = monster.update(targets, dt);
    if (action === 'enraged') say('Не надо было идти за ним…');
    if (action === 'appeared') emit('appeared');
    if (action?.type === 'bang') {
      const d = action.def;
      const at = d.axis === 'x' ? { x: d.at, y: d.y + 1.2, z: d.fixed } : { x: d.fixed, y: d.y + 1.2, z: d.at };
      emit('scare', { kind: 'knock', at });
    }

    const ctx = directorContext();
    if (ctx) {
      for (const event of director.update(dt, ctx)) {
        if (event.type === 'prints') say('Возле дома чьи-то следы…');
        else {
          emit('scare', { kind: event.type, at: event.at });
          witness += 1;
        }
      }
    }

    const victim = action === 'hit' ? players.get(monster.focus) : null;
    // Разозлённый после рассвета валит с одного удара.
    if (victim) hurt(victim, monster.enraged ? VITALS.maxHealth : VITALS.hitDamage);

    const move = ram.update(targets, dt);
    if (move) {
      const kind = move.type ?? move;
      emit('ram', { kind, at: { ...ram.pos } });
      if (kind === 'hit') hurt(players.get(move.id), RAM.damage);
    }
  }

  /** Удар зверя. Упавший роняет фонарик и выпадает из машины. */
  function hurt(victim, amount) {
    if (!victim || !damage(victim.vitals, amount) || victim.vitals.state !== 'downed') return;
    victim.inventory.held = null;
    for (const item of victim.inventory.slots) if (item?.kind === 'torch') item.on = false;
    emit('down', { to: victim.id });
    if (seatOf(victim) >= 0) leaveCar(victim, true);
    for (const other of online()) {
      if (other !== victim) say('Союзник упал! У вас 2 минуты', other.id);
    }
  }

  function drain() {
    const out = outbox;
    outbox = [];
    return out;
  }

  /** Выломал дверь в тёмном доме. */
  world.braced = (id) => Boolean(home.data.braced[id]);
  world.openDoor = (id) => {
    if (!world.doors.set(id, true, actors())) return;
    delete home.data.braced[id]; // выломал вместе с досками
    const door = world.doors.list.find((d) => d.def.id === id);
    emit('door', { open: true, at: door && doorSpot(door.def) });
  };

  /** Монстр распахивает двери заброшенных домов: от него там не запереться. */
  function breakDoors() {
    if (monster.state === 'away') return;
    for (const door of world.doors.list) {
      const d = door.def;
      if (door.open || !d.outer || Math.abs(monster.pos.y - d.y) > 1) continue;
      const x = d.axis === 'x' ? d.at : d.fixed;
      const z = d.axis === 'x' ? d.fixed : d.at;
      // Сам монстр в проёме не мешает створке: в actors только игроки.
      if (Math.hypot(monster.pos.x - x, monster.pos.z - z) < 1.3 && world.doors.set(d.id, true, actors())) emit('door', { open: true, at: doorSpot(d) });
    }
  }

  /** Монстр или Баран внутри ствола, стены или кузова — выталкиваем. В доме монстр ходит своими путями. */
  function freeBeasts() {
    for (const beast of [monster, ram]) {
      if (beast.state === 'away' || beast.state === 'raid' || beast.state === 'leave') continue;
      const { pos } = beast;
      if (inSafeZone(pos.x, pos.z, 1)) continue;
      // Берём только «туловище»: пороги и ступеньки не в счёт.
      const body = { x: pos.x, y: pos.y + 0.4, z: pos.z };
      const around = nearby(body);
      if (pushOut(body, 0.25, 1, around, (x, z) => world.groundAt(x, z) + 0.4)) {
        Object.assign(pos, { x: body.x, z: body.z, y: world.groundAt(body.x, body.z) });
      }
    }
  }

  /** Всё, что видят остальные телефоны. */
  function snapshot() {
    return copy({
      home: home.data,
      doors: world.doors.state(),
      items: items.state,
      car: car.state,
      monster: {
        pos: monster.pos, yaw: monster.yaw, speed: monster.speed, state: monster.state,
        time: monster.time, enraged: monster.enraged, stagger: monster.stagger,
      },
      ram: {
        pos: ram.pos, yaw: ram.yaw, speed: ram.speed, state: ram.state, time: ram.time, stagger: ram.stagger,
      },
      director: director.data,
      players: online().map((p) => ({
        id: p.id,
        color: p.color,
        epoch: p.epoch,
        ack: p.ack,
        pos: p.body.pos,
        vel: p.body.vel,
        crouching: p.body.crouching,
        look: p.look,
        inventory: p.inventory,
        swing: p.swing,
        desk: p.desk,
        care: p.care,
        health: p.vitals.health,
        state: p.vitals.state,
        downLeft: p.vitals.downLeft,
        safe: p.vitals.safe,
      })),
    });
  }

  /** Гость повторяет мир хоста. selfId — свой персонаж: его движение не перетираем. */
  function mirror(snap, selfId, { keepCar = false } = {}) {
    Object.assign(home.data, snap.home);
    home.data.found = snap.home.found; // после перезапуска тайные места снова скрыты
    for (const door of world.doors.list) door.open = Boolean(snap.doors[door.def.id]);
    // Без items — вещи не менялись с прошлого снимка.
    if (snap.items) {
      items.state.nextId = snap.items.nextId;
      items.state.dropped.splice(0, items.state.dropped.length, ...snap.items.dropped);
      items.state.stash = snap.items.stash;
      items.state.searched = snap.items.searched;
    }
    // Водитель ведёт машину сам: от хоста берём всё, кроме её движения.
    const { x, y, z, yaw, speed, steer, roll, slip } = car.state;
    car.sync(keepCar ? { ...snap.car, x, y, z, yaw, speed, steer, roll, slip } : snap.car);
    Object.assign(monster.pos, snap.monster.pos);
    const { pos, ...rest } = snap.monster;
    Object.assign(monster, rest);
    const { pos: ramPos, ...ramRest } = snap.ram;
    Object.assign(ram.pos, ramPos);
    Object.assign(ram, ramRest);
    Object.assign(director.data, snap.director);
    const present = new Set(snap.players.map((p) => p.id));
    for (const id of players.keys()) if (!present.has(id)) players.delete(id);
    for (const s of snap.players) {
      let p = players.get(s.id);
      const fresh = !p;
      if (fresh) {
        p = { ...newPlayerShell(s.id, s.color) };
        players.set(s.id, p);
      }
      p.color = s.color;
      p.ack = s.ack;
      p.swing = s.swing;
      p.desk = s.desk;
      p.care = s.care ?? null;
      p.inventory = s.inventory;
      Object.assign(p.vitals, { health: s.health, state: s.state, downLeft: s.downLeft, safe: s.safe });
      // Своё положение берём у хоста только после переноса (машина, перезапуск).
      if (s.id !== selfId || fresh || s.epoch !== p.epoch) {
        Object.assign(p.body.pos, s.pos);
        Object.assign(p.body.vel, s.vel);
        p.body.crouching = s.crouching;
        Object.assign(p.look, s.look);
        p.epoch = s.epoch;
      }
    }
  }

  /** Персонаж у гостя: вещи придут от хоста, своих номеров не заводим. */
  function newPlayerShell(id, color) {
    return {
      id, color, online: true, remote: true, body: createPlayer(world.spawn),
      look: { yaw: 0, pitch: 0 }, vitals: createVitals(), inventory: { slots: [], held: null },
      drive: { throttle: 0, steer: 0 }, epoch: 0, ack: 0, swing: 0, attackWait: 0, desk: false, care: null,
    };
  }

  /** Начать ночь заново для всех, кто в комнате. */
  function restart(seed = Math.floor(Math.random() * 1e9)) {
    warned.clear();
    world.doors.restore({});
    home.reset();
    director.reset();
    monster.reset();
    ram.reset();
    ramWarned.clear();
    items.reset();
    CANISTERS.forEach((spot) => items.spawn('fuel', spot));
    scatterLoot(items, seed);
    car.reset();
    for (const p of [...players.values()]) {
      if (!p.online) {
        players.delete(p.id);
        continue;
      }
      Object.assign(p.body, createPlayer(world.spawn));
      p.look.yaw = Math.PI / 2;
      p.look.pitch = 0;
      p.vitals = createVitals();
      p.inventory = items.loadout();
      p.desk = false;
      p.care = null;
      p.epoch += 1;
      emit('teleport', { to: p.id, pos: { ...p.body.pos }, yaw: p.look.yaw, pitch: 0, seat: -1, epoch: p.epoch });
    }
    emit('restart');
  }

  /** Чистый мир без игроков. */
  function clear() {
    players.clear();
    restart();
    outbox = [];
  }

  return {
    weaponReady, reloadable, spare,
    world, home, car, monster, ram, director, items, players,
    addPlayer, removePlayer, prompt, act, giveTarget, step, stepLocal, setRemote,
    snapshot, mirror, predict, drain, restart, clear, online, emit,
  };
}
