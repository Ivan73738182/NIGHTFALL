// Что хост и гость говорят друг другу. Без Three.js и без сокетов: transport передаётся снаружи.
// transport: { send(peer, text), disconnect(peer) }. Сообщение — одна строка JSON.
import { MAX_PLAYERS } from '../game/session.js';
import { isColor, joinRoster } from '../player/colors.js';
import { createDrivePredictor } from './drive.js';
import { createStreams } from './interp.js';

export const PROTOCOL = 17;
const STATE_EVERY = 1 / 20;
const MOVE_EVERY = 1 / 30;
const ACTIONS = new Set(['use', 'torch', 'select', 'move', 'drop', 'give', 'exit', 'craft', 'attack', 'reload', 'horn', 'stand', 'radio']);

const parse = (text) => {
  try {
    const m = JSON.parse(text);
    return m && typeof m === 'object' ? m : null;
  } catch {
    return null;
  }
};

const clock = () => performance.now() / 1000;

/** Положение игрока для плавной отрисовки. */
const poseOf = (body, look) => ({
  x: body.pos.x, y: body.pos.y, z: body.pos.z, yaw: look.yaw, pitch: look.pitch,
  speed: Math.hypot(body.vel.x, body.vel.z),
});

/** roster — { playerId: цвет }, переживает выход игрока и сохранение. */
export function createHost({ session, transport, roster, selfId, now = clock }) {
  const peers = new Map(); // номер соединения → id игрока
  const streams = createStreams(MOVE_EVERY);
  let pending = [];
  let wait = 0;
  let sentItems = null; // вещи шлём, только когда они изменились: их сотни
  let sim = now(); // часы мира: ровно на шаг за тик, в отличие от часов кадра

  const send = (peer, message) => transport.send(peer, JSON.stringify(message));

  function reject(peer, reason) {
    send(peer, { t: 'reject', reason });
    transport.disconnect(peer);
  }

  function hello(peer, m) {
    if (m.v !== PROTOCOL) return reject(peer, 'Разные версии игры. Установите одинаковую сборку');
    const id = typeof m.id === 'string' && /^[\w-]{6,40}$/.test(m.id) && m.id !== selfId ? m.id : null;
    if (!id || peers.has(peer)) return reject(peer, 'Не удалось войти');
    // Тот же телефон переподключился раньше, чем оборвалась старая связь.
    for (const [old, other] of peers) {
      if (other !== id) continue;
      peers.delete(old);
      transport.disconnect(old);
      session.removePlayer(id);
    }
    const online = session.online().map((p) => p.id);
    if (online.length >= MAX_PLAYERS) return reject(peer, 'В комнате уже четыре игрока');
    const color = joinRoster(roster, id, isColor(m.color) ? m.color : undefined, online);
    roster[id] = color;
    const player = session.addPlayer(id, color);
    player.remote = true;
    peers.set(peer, id);
    streams.drop(id);
    sentItems = null; // следующий снимок — снова со всеми вещами
    send(peer, { t: 'welcome', color, snap: session.snapshot() });
    session.emit('say', { text: 'Игрок присоединился' });
  }

  function leave(peer) {
    const id = peers.get(peer);
    if (!id) return;
    peers.delete(peer);
    streams.drop(id);
    session.removePlayer(id);
    session.emit('say', { text: 'Игрок вышел' });
  }

  return {
    peers,
    message(peer, text) {
      const m = parse(text);
      if (!m) return;
      if (m.t === 'hello') return hello(peer, m);
      const id = peers.get(peer);
      if (!id) return;
      if (m.t === 'move') {
        session.setRemote(id, m);
        const p = session.players.get(id);
        if (p && m.e === p.epoch) streams.push(id, m.ts, now(), poseOf(p.body, p.look));
      } else if (m.t === 'act' && ACTIONS.has(m.a?.type)) {
        session.act(id, m.a);
        const p = session.players.get(id);
        if (p && Number.isInteger(m.n)) p.ack = m.n;
        wait = 0; // ответ уходит гостю в ближайший тик
      }
      else if (m.t === 'bye') {
        leave(peer);
        transport.disconnect(peer);
      }
    },
    closed: leave,
    /** Плавное положение гостя для отрисовки. */
    pose: (id) => streams.read(id, now()),
    /** События мира из session.drain(): уйдут гостям со следующим снимком. */
    publish(events) {
      if (peers.size) pending.push(...events);
    },
    tick(dt) {
      sim += dt;
      if (Math.abs(now() - sim) > 0.25) sim = now();
      if (!peers.size) {
        pending = [];
        return;
      }
      if ((wait -= dt) > 1e-9) return;
      wait = Math.max(0, wait + STATE_EVERY);
      const ts = sim;
      const snap = session.snapshot();
      const items = JSON.stringify(snap.items);
      if (items === sentItems) delete snap.items;
      else sentItems = items;
      for (const [peer, id] of peers) {
        send(peer, { t: 'state', ts, snap, events: pending.filter((e) => !e.to || e.to === id) });
      }
      pending = [];
    },
    /** Комната закрывается. */
    close() {
      for (const peer of peers.keys()) send(peer, { t: 'reject', reason: 'Хост закрыл комнату' });
      peers.clear();
    },
  };
}

/** on: { welcome(color), events(list), rejected(reason) } */
export function createClient({ session, transport, id, color, on, now = clock }) {
  const streams = createStreams(STATE_EVERY);
  const driver = createDrivePredictor(session.car);
  let ready = false;
  let wait = 0;
  let seq = 0;
  let unconfirmed = []; // действия, которые хост ещё не подтвердил
  let sim = now();
  const send = (message) => transport.send('host', JSON.stringify(message));
  const driving = () => session.car.state.seats[0] === id;

  function record(ts) {
    const at = now();
    const { monster, ram, car } = session;
    streams.push('monster', ts, at, { ...monster.pos, yaw: monster.yaw });
    streams.push('ram', ts, at, { ...ram.pos, yaw: ram.yaw });
    const { x, y, z, yaw } = car.state;
    if (!driving()) streams.push('car', ts, at, { x, y, z, yaw });
    for (const p of session.players.values()) {
      if (p.id !== id) streams.push(p.id, ts, at, poseOf(p.body, p.look));
    }
  }

  function state(m) {
    const keepCar = driving() && m.snap.car.seats[0] === id;
    session.mirror(m.snap, id, { keepCar });
    if (keepCar) {
      driver.reconcile(m.snap.car);
      streams.drop('car');
    } else driver.reset();
    record(m.ts);
    // Неподтверждённое накладываем поверх снимка, иначе фонарик «мигал бы» назад.
    const ack = session.players.get(id)?.ack ?? 0;
    unconfirmed = unconfirmed.filter((u) => u.n > ack);
    // Удар и перезарядку повторно не накладываем: силы и паузу за них уже посчитали.
    for (const u of unconfirmed) if (u.a.type !== 'attack' && u.a.type !== 'reload') session.predict(id, u.a);
    on.events(m.events);
  }

  return {
    ready: () => ready,
    driving,
    start: () => send({ t: 'hello', v: PROTOCOL, id, color }),
    message(text) {
      const m = parse(text);
      if (!m) return;
      if (m.t === 'welcome') {
        session.players.clear();
        session.mirror(m.snap, id);
        ready = true;
        on.welcome(m.color);
      } else if (m.t === 'state' && ready) state(m);
      else if (m.t === 'reject') {
        ready = false;
        on.rejected(m.reason);
      }
    },
    /** Плавное положение чужого объекта: 'monster', 'car' или id игрока. */
    pose: (name) => streams.read(name, now()),
    /** Тик машины у водителя-гостя. drive — { throttle: -1…1, steer: -1…1 }. */
    drive(dt, input) {
      const p = session.players.get(id);
      if (!ready || !p || !driving()) return;
      const beasts = [session.monster, session.ram].filter((b) => b.state !== 'away')
        .map((b) => ({ x: b.pos.x, z: b.pos.z, r: 0.5 }));
      driver.step(dt, p.vitals.state === 'alive' ? input : { throttle: 0, steer: 0 }, beasts);
    },
    /** Отправить своё положение хосту. drive — команды руля. */
    tick(dt, drive) {
      sim += dt;
      if (Math.abs(now() - sim) > 0.25) sim = now();
      const p = session.players.get(id);
      if (!ready || !p) return;
      if ((wait -= dt) > 1e-9) return;
      wait = Math.max(0, wait + MOVE_EVERY);
      const { body, look, epoch } = p;
      send({
        t: 'move', ts: sim, e: epoch, pos: body.pos, vel: body.vel, c: body.crouching, g: body.onGround,
        yaw: look.yaw, pitch: look.pitch, drive, cam: p.pan,
      });
    },
    act(action) {
      if (!ready) return;
      seq += 1;
      send({ t: 'act', n: seq, a: action });
      unconfirmed.push({ n: seq, a: action });
      session.predict(id, action);
    },
    close() {
      if (ready) send({ t: 'bye' });
      ready = false;
    },
  };
}
