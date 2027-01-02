// Состояние дома: время, погода, энергия, камин, фонарик. Без Three.js.
// home.data — обычный объект: в LAN его будет считать хост и рассылать остальным.
import { createRandom } from '../world/plan/random.js';
import { HOME, SPOTS, WEATHER } from './config.js';

/** luck — бросок для редких событий: в тестах его подменяют. */
export function createHome(seed = 2024, luck = Math.random) {
  const rnd = createRandom(seed);
  const fresh = () => ({
    night: 1,
    dark: false,  // вечная ночь: солнце не взойдёт до следующего утра
    darkNight: 0, // в какую ночь она была в последний раз
    time: HOME.startHour, weather: 'clear', weatherLeft: 150,
    battery: HOME.startBattery, panels: false, activating: 0,
    outage: 0, strikeIn: null,
    fuel: 0, woodbox: HOME.boxLogs,
    docked: [], // фонарики на зарядной станции
    pcBattery: HOME.pcStart, // свой аккумулятор компьютера и камер
    pcDead: false,
    pan: null,    // как повёрнута камера, за которой смотрят: { index, angle }
    clock: 0,     // общие часы для поворота камер: у всех телефонов одинаковые
    fixedLamps: {}, // починенные уличные фонари
    braced: {},     // укреплённые двери
    sunBack: false, // после вечной ночи: объявить, что солнце вернулось
    flow: 0,    // % в секунду: плюс — заряжается, минус — расходуется
  });
  const data = fresh();
  let thunderIn = 6;

  const isDay = () => !data.dark && data.time >= HOME.dawn && data.time < HOME.dusk;
  const powered = () => data.battery > 0 && data.outage <= 0;
  const sunlight = () => (isDay() ? WEATHER[data.weather].sun : 0);

  function setWeather(kind, duration = 100) {
    data.weather = kind;
    data.weatherLeft = duration;
    // В грозу может выбить электричество (не каждый раз).
    data.strikeIn = kind === 'storm' && rnd() < 0.7 ? rnd(8, duration * 0.8) : null;
  }

  function nextWeather() {
    const roll = rnd();
    const kind = roll < 0.4 ? 'clear' : roll < 0.65 ? 'cloudy' : roll < 0.85 ? 'rain' : 'storm';
    setWeather(kind, rnd(90, 170));
  }

  function blackout() {
    data.outage = HOME.outageTime;
    data.activating = 0;
    data.strikeIn = null;
  }

  /** Почему сейчас нельзя включить панели (null — можно). */
  function panelBlock() {
    if (!isDay()) return 'Недостаточно солнечного света';
    if (data.weather === 'storm') return 'В непогоду панели не работают';
    if (data.outage > 0) return 'Нет связи с сетью: авария';
    return null;
  }

  /** carried — фонарики в руках и карманах игроков. Возвращает список событий. */
  /** watching — кто-то смотрит камеры с компьютера. */
  function update(dt, carried = [], watching = false) {
    const events = [];
    const before = data.time;
    data.clock += dt;
    data.time = (data.time + dt / HOME.hourSeconds) % 24;
    // Пока небо ещё чёрное, решается, будет ли рассвет.
    if (before < HOME.darkHour && data.time >= HOME.darkHour) {
      if (data.dark) {
        data.dark = false;
        data.sunBack = true;
      } else if (data.night - data.darkNight >= HOME.darkGap && luck() < HOME.darkChance) {
        data.dark = true;
        data.darkNight = data.night;
      }
    }
    // Утром начинается следующий цикл.
    if (before < HOME.dawn && data.time >= HOME.dawn) {
      if (data.dark) events.push('noDawn');
      else {
        data.night += 1;
        events.push('morning');
        if (data.sunBack) events.push('sunBack');
        data.sunBack = false;
      }
    }
    if ((data.weatherLeft -= dt) <= 0) nextWeather();
    if (data.strikeIn !== null && (data.strikeIn -= dt) <= 0) {
      blackout();
      events.push('outage');
    }
    if (data.outage > 0) {
      data.outage = Math.max(0, data.outage - dt);
      if (data.outage === 0) events.push('restored');
    }
    if (data.weather === 'storm' && (thunderIn -= dt) <= 0) {
      thunderIn = rnd(7, 18);
      events.push('thunder');
    }

    if (data.activating > 0) {
      if (panelBlock()) {
        data.activating = 0;
        events.push('panelsFailed');
      } else if ((data.activating -= dt) <= 1e-9) {
        data.activating = 0;
        data.panels = true;
        events.push('panelsOn');
      }
    }

    let flow = 0;
    if (data.panels && data.outage <= 0) flow += HOME.chargeRate * sunlight();
    if (powered()) flow -= HOME.lampDrain;
    for (const torch of data.docked) {
      if (powered() && torch.charge < 100) {
        torch.charge = Math.min(100, torch.charge + HOME.torchCharge * dt);
        flow -= HOME.chargerDrain;
      }
    }
    for (const torch of carried) {
      if (!torch.on) continue;
      torch.charge = Math.max(0, torch.charge - HOME.torchDrain * dt);
      if (torch.charge === 0) torch.on = false;
    }
    // Компьютер: заряжается от тех же панелей, тратится только пока смотрят камеры. Камин ни при чём.
    const feed = data.panels && data.outage <= 0 ? HOME.pcCharge * sunlight() : 0;
    const used = watching && !data.pcDead ? HOME.pcDrain : 0;
    data.pcBattery = Math.max(0, Math.min(100, data.pcBattery + (feed - used) * dt));
    if (data.pcBattery === 0) data.pcDead = true;
    else if (data.pcBattery >= HOME.pcWake) data.pcDead = false;

    const charge = data.battery;
    data.battery = Math.max(0, Math.min(100, charge + flow * dt));
    data.flow = (data.battery - charge) / dt;
    if (charge > HOME.lowBattery && data.battery <= HOME.lowBattery) events.push('lowBattery');
    if (charge > 0 && data.battery === 0) events.push('batteryEmpty');
    const fuel = data.fuel;
    data.fuel = Math.max(0, fuel - dt);
    if (fuel > 0 && data.fuel === 0) events.push('fireOut');
    return events;
  }

  return {
    data, update, isDay,
    /** Час для неба: во время вечной ночи — полночь. */
    skyHour: () => (data.dark ? 0 : data.time),
    /** Час для монстров: во время вечной ночи они не уходят. */
    hunterHour: () => (data.dark ? 23 : data.time),
    reset() {
      delete data.found;
      Object.assign(data, fresh());
    },
    isNight: () => data.dark || data.time >= HOME.nightStart || data.time < HOME.dawn, powered, sunlight, panelBlock, setWeather, blackout,
    burning: () => data.fuel > 0,
    /** Есть ли ток у компьютера и камер. */
    camerasOn: () => !data.pcDead && data.pcBattery > 0,
    /** 0…1 — насколько игрок согрет камином (только на первом этаже). */
    warmth(pos) {
      if (data.fuel <= 0 || Math.abs(pos.y - SPOTS.fireplace.y) > 1.2) return 0;
      const d = Math.hypot(pos.x - SPOTS.fireplace.x, pos.z - SPOTS.fireplace.z);
      return Math.max(0, Math.min(1, (HOME.warmRadius - d) / 2));
    },
    /** Зоны, куда монстр не может ступить. */
    wards: () => (data.fuel > 0 ? [{ ...SPOTS.fireplace, radius: HOME.wardRadius }] : []),
    startPanels() {
      if (data.panels || data.activating > 0 || panelBlock()) return false;
      data.activating = HOME.activationTime;
      return true;
    },
  };
}
