// Что хост и гость говорят друг другу. Без Three.js и без сокетов: transport передаётся снаружи.
// transport: { send(peer, text), disconnect(peer) }. Сообщение — одна строка JSON.
import { MAX_PLAYERS } from '../game/session.js';
import { isColor, joinRoster } from '../player/colors.js';

export const PROTOCOL = 1;
const STATE_EVERY = 1 / 15;
const MOVE_EVERY = 1 / 20;
const ACTIONS = new Set(['use', 'torch', 'select', 'move', 'drop', 'give', 'exit']);

const parse = (text) => {
  try {
    const m = JSON.parse(text);
    return m && typeof m === 'object' ? m : null;
  } catch {
    return null;
  }
};

/** roster — { playerId: цвет }, переживает выход игрока и сохранение. */
export function createHost({ session, transport, roster, selfId }) {
  const peers = new Map(); // номер соединения → id игрока
  let pending = [];
  let wait = 0;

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
    send(peer, { t: 'welcome', color, snap: session.snapshot() });
    session.emit('say', { text: 'Игрок присоединился' });
  }

  function leave(peer) {
    const id = peers.get(peer);
    if (!id) return;
    peers.delete(peer);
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
      if (m.t === 'move') session.setRemote(id, m);
      else if (m.t === 'act' && ACTIONS.has(m.a?.type)) session.act(id, m.a);
      else if (m.t === 'bye') {
        leave(peer);
        transport.disconnect(peer);
      }
    },
    closed: leave,
    /** События мира из session.drain(): уйдут гостям со следующим снимком. */
    publish(events) {
      if (peers.size) pending.push(...events);
    },
    tick(dt) {
      if (!peers.size) {
        pending = [];
        return;
      }
      if ((wait -= dt) > 0) return;
      wait = STATE_EVERY;
      const snap = session.snapshot();
      for (const [peer, id] of peers) {
        send(peer, { t: 'state', snap, events: pending.filter((e) => !e.to || e.to === id) });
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
export function createClient({ session, transport, id, color, on }) {
  let ready = false;
  let wait = 0;
  const send = (message) => transport.send('host', JSON.stringify(message));

  return {
    ready: () => ready,
    start: () => send({ t: 'hello', v: PROTOCOL, id, color }),
    message(text) {
      const m = parse(text);
      if (!m) return;
      if (m.t === 'welcome') {
        session.players.clear();
        session.mirror(m.snap, id);
        ready = true;
        on.welcome(m.color);
      } else if (m.t === 'state' && ready) {
        session.mirror(m.snap, id);
        on.events(m.events);
      } else if (m.t === 'reject') {
        ready = false;
        on.rejected(m.reason);
      }
    },
    /** drive — { throttle, steer }, если игрок за рулём. */
    tick(dt, drive) {
      const p = session.players.get(id);
      if (!ready || !p || (wait -= dt) > 0) return;
      wait = MOVE_EVERY;
      const { body, look, epoch } = p;
      send({
        t: 'move', e: epoch, pos: body.pos, vel: body.vel, c: body.crouching, g: body.onGround,
        yaw: look.yaw, pitch: look.pitch, drive,
      });
    },
    act(action) {
      if (ready) send({ t: 'act', a: action });
    },
    close() {
      if (ready) send({ t: 'bye' });
      ready = false;
    },
  };
}
