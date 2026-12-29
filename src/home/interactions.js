// Точки взаимодействия: что написать на кнопке и что сделать по нажатию.
import { addItem, indexOfKind, isFull, removeItem, takeOne } from '../items/inventory.js';
import { HOME, SPOTS } from './config.js';

const percent = (v) => `${Math.floor(v)}%`;
const REACH = 1.7;
const FULL = { text: 'Инвентарь полон' };
const CHARGER_SLOTS = 4;

/** label(...) -> { text, run? } или null. Без run кнопка только сообщает. */
const POINTS = {
  panel(home, inv) {
    const d = home.data;
    if (d.activating > 0) return { text: `Включение… ${Math.ceil(d.activating)} с` };
    const spare = indexOfKind(inv, 'parts');
    if (d.outage > 0 && spare >= 0) {
      return {
        text: 'Починить щиток (запчасти)',
        run: () => {
          takeOne(inv, spare);
          d.outage = 0;
        },
      };
    }
    const block = home.panelBlock();
    if (block) return { text: block };
    if (d.panels) return { text: 'Панели работают' };
    return { text: 'Включить солнечные панели', run: () => home.startPanels() };
  },
  battery(home) {
    const d = home.data;
    const note = d.outage > 0 ? `авария ${Math.ceil(d.outage / 60)} мин` : d.panels && home.sunlight() > 0 ? 'заряжается' : 'без зарядки';
    return { text: `Аккумулятор ${percent(d.battery)} · ${note}` };
  },
  fireplace(home, inv) {
    const d = home.data;
    const log = indexOfKind(inv, 'wood');
    if (log >= 0 && d.fuel <= HOME.maxFuel - HOME.logBurn) {
      return {
        text: d.fuel > 0 ? 'Подбросить полено' : 'Разжечь камин',
        run: () => {
          removeItem(inv, log);
          d.fuel += HOME.logBurn;
        },
      };
    }
    const twig = indexOfKind(inv, 'branch');
    if (twig >= 0 && d.fuel <= HOME.maxFuel - HOME.twigBurn) {
      return {
        text: d.fuel > 0 ? 'Подбросить веток' : 'Разжечь камин ветками',
        run: () => {
          takeOne(inv, twig);
          d.fuel += HOME.twigBurn;
        },
      };
    }
    if (d.fuel > 0) return { text: `Камин горит ещё ${Math.ceil(d.fuel)} с` };
    return { text: 'Для камина нужны дрова' };
  },
  woodbox(home, inv, make) {
    const d = home.data;
    if (d.woodbox <= 0) return { text: 'Ящик пуст: дрова во дворе' };
    if (isFull(inv)) return FULL;
    return {
      text: `Взять полено (в ящике ${d.woodbox})`,
      run: () => {
        if (d.woodbox > 0 && addItem(inv, make('wood'))) d.woodbox -= 1;
      },
    };
  },
  woodpile(home, inv, make) {
    if (isFull(inv)) return FULL;
    return { text: 'Взять полено', run: () => { addItem(inv, make('wood')); } };
  },
  charger(home, inv) {
    const docked = home.data.docked;
    const mine = indexOfKind(inv, 'torch');
    const inHand = mine >= 0 && mine === inv.held;
    // С фонариком в руке — ставим на зарядку, с пустыми руками — забираем.
    if (mine >= 0 && docked.length < CHARGER_SLOTS && (inHand || !docked.length)) {
      return {
        text: 'Поставить фонарик на зарядку',
        run: () => { docked.push(removeItem(inv, mine)); },
      };
    }
    if (!docked.length) return { text: 'Зарядная станция пуста' };
    const best = docked.reduce((a, b) => (b.charge > a.charge ? b : a));
    const note = !home.powered() ? 'нет энергии' : best.charge >= 100 ? 'заряжен' : 'заряжается';
    if (isFull(inv)) return FULL;
    return {
      text: `Забрать фонарик · ${percent(best.charge)}, ${note}`,
      run: () => {
        const at = docked.indexOf(best);
        if (at >= 0 && addItem(inv, best)) docked.splice(at, 1);
      },
    };
  },
};

/** Ближайшая точка перед игроком. */
export function findInteraction(home, inv, pos, yaw, make) {
  let best = null;
  let bestScore = Infinity;
  for (const [id, spot] of Object.entries(SPOTS)) {
    if (Math.abs(pos.y - spot.y) > 1.2) continue;
    const dx = spot.x - pos.x;
    const dz = spot.z - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > REACH) continue;
    const facing = dist ? (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / dist : 1;
    if (facing < 0.35 && dist > 0.7) continue;
    if (dist - facing < bestScore) {
      bestScore = dist - facing;
      best = { id, score: bestScore, ...POINTS[id](home, inv, make) };
    }
  }
  return best;
}
