// Превращает состояние геймпада в действия игры или меню. Без DOM.
import { createEdges, stick } from './gamepad.js';

const LOOK_YAW = 2.6;    // радиан в секунду при стике до упора
const LOOK_PITCH = 1.8;
const REPEAT_FIRST = 0.45;
const REPEAT = 0.16;

/**
 * game: { move(x, y), turn(yaw, pitch), run(on), aim(on), press(действие), dpad(сторона) }
 * menu: { dir(сторона), accept(), back(), pause() }
 */
export function createPadDrive({ game, menu }) {
  const edges = createEdges();
  let held = null; // направление, повторяющееся в меню
  let wait = 0;
  let blocked = new Set(); // нажатое при смене экрана не считается, пока не отпустят
  let mode = null;

  const rest = () => {
    game.move(0, 0);
    game.run(false);
    game.aim(false);
  };

  return {
    /** Забыть всё (геймпад отключили). */
    reset() {
      edges(new Set());
      blocked = new Set();
      held = null;
      mode = null; // то, что зажато сейчас, не считается новым нажатием
      rest();
    },
    /** where — 'game' или 'menu'. settings: { map, dead, speed, hasZ }. */
    update(dt, state, where, settings) {
      const { map, dead = 0.18, speed = 1 } = settings;
      const { pressed } = edges(state.buttons);
      if (where !== mode) {
        mode = where;
        blocked = new Set(state.buttons);
        held = null;
        rest();
      }
      for (const b of blocked) if (!state.buttons.has(b)) blocked.delete(b);
      const down = (action) => state.buttons.has(map[action]) && !blocked.has(map[action]);
      const hit = pressed.filter((b) => !blocked.has(b));
      // Правый стик у части геймпадов приходит осями RX/RY.
      const axis = (name) => {
        const code = map[name];
        if (!settings.hasZ && (code === 'Z' || code === 'RZ')) return state.axes[code === 'Z' ? 'RX' : 'RY'] ?? 0;
        return state.axes[code] ?? 0;
      };
      const move = stick(axis('moveX'), axis('moveY'), dead);

      if (where === 'menu') {
        const side = state.buttons.has('UP') || move.y < -0.6 ? 'up'
          : state.buttons.has('DOWN') || move.y > 0.6 ? 'down'
            : state.buttons.has('LEFT') || move.x < -0.6 ? 'left'
              : state.buttons.has('RIGHT') || move.x > 0.6 ? 'right' : null;
        if (side !== held) {
          held = side;
          wait = REPEAT_FIRST;
          if (side) menu.dir(side);
        } else if (side && (wait -= dt) <= 0) {
          wait = REPEAT;
          menu.dir(side);
        }
        for (const b of hit) {
          // Одна кнопка — одно действие: после неё экран мог смениться.
          if (b === map.pause) return menu.pause();
          if (b === 'A') return menu.accept();
          if (b === 'B' || b === map.menu) return menu.back();
        }
        return undefined;
      }

      game.move(move.x, -move.y);
      const aiming = down('aim');
      game.aim(aiming);
      game.run(down('run'));
      const look = stick(axis('lookX'), axis('lookY'), dead);
      const slow = aiming ? 0.5 : 1;
      // Квадратичная кривая: малое отклонение — точное наведение.
      const power = Math.hypot(look.x, look.y);
      game.turn(-look.x * power * LOOK_YAW * speed * slow * dt, -look.y * power * LOOK_PITCH * speed * slow * dt);
      for (const b of hit) {
        const action = Object.keys(map).find((k) => map[k] === b && !['run', 'aim'].includes(k));
        if (action === 'pause' || action === 'menu') return game.press(action);
        if (action) game.press(action);
        else if (['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(b)) game.dpad(b.toLowerCase());
      }
      return undefined;
    },
  };
}
