// Точки взаимодействия: что написать на кнопке и что сделать по нажатию.
import { HOME, SPOTS } from './config.js';

const percent = (v) => `${Math.floor(v)}%`;
const REACH = 1.7;

/** label(...) -> { text, run? } или null. Без run кнопка только сообщает. */
const POINTS = {
  panel(home) {
    const d = home.data;
    if (d.activating > 0) return { text: `Включение… ${Math.ceil(d.activating)} с` };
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
    if (inv.wood > 0 && d.fuel <= HOME.maxFuel - HOME.logBurn) {
      return {
        text: d.fuel > 0 ? 'Подбросить полено' : 'Разжечь камин',
        run: () => {
          inv.wood -= 1;
          d.fuel += HOME.logBurn;
        },
      };
    }
    if (d.fuel > 0) return { text: `Камин горит ещё ${Math.ceil(d.fuel)} с` };
    return { text: 'Для камина нужны дрова' };
  },
  woodbox(home, inv) {
    const d = home.data;
    if (inv.wood >= HOME.maxCarry) return { text: 'Больше дров не унести' };
    if (d.woodbox <= 0) return { text: 'Ящик пуст: дрова во дворе' };
    return {
      text: `Взять полено (в ящике ${d.woodbox})`,
      run: () => {
        d.woodbox -= 1;
        inv.wood += 1;
      },
    };
  },
  woodpile(home, inv) {
    if (inv.wood >= HOME.maxCarry) return { text: 'Больше дров не унести' };
    return { text: 'Взять полено', run: () => { inv.wood += 1; } };
  },
  charger(home, inv) {
    const torch = inv.torch;
    if (torch.docked) {
      const note = !home.powered() ? 'нет энергии' : torch.charge >= 100 ? 'заряжен' : 'заряжается';
      return {
        text: `Забрать фонарик · ${percent(torch.charge)}, ${note}`,
        run: () => { torch.docked = false; },
      };
    }
    return {
      text: 'Поставить фонарик на зарядку',
      run: () => {
        torch.docked = true;
        torch.on = false;
      },
    };
  },
};

/** Ближайшая точка перед игроком. */
export function findInteraction(home, inv, pos, yaw) {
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
      best = { id, score: bestScore, ...POINTS[id](home, inv) };
    }
  }
  return best;
}
