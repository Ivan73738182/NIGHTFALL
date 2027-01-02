export const HOME = {
  hourSeconds: 60,     // один игровой час: сутки — 24 минуты
  startHour: 9,
  dawn: 6,
  dusk: 20,
  nightStart: 21,
  // Вечная ночь: изредка солнце не всходит целые сутки.
  darkHour: 4,     // когда это решается (небо ещё чёрное)
  darkChance: 0.2, // шанс за ночь
  darkGap: 3,      // не чаще, чем раз во столько ночей      // с этого часа HUD считает ночь
  startBattery: 40,
  activationTime: 5,
  chargeRate: 0.35,    // % в секунду при ясном небе
  lampDrain: 0.08,
  chargerDrain: 0.05,
  // У компьютера и камер свой аккумулятор.
  pcStart: 50,
  pcCharge: 0.25,    // % в секунду при ясном небе, вместе с домашним
  pcDrain: 0.3,      // пока смотрят камеры: полного заряда хватает на пять с лишним минут
  pcWake: 3,         // разряженный в ноль включается с этого заряда
  outageTime: 300,
  logBurn: 90,         // секунд горит одно полено
  twigBurn: 30,        // а вязанка веток — втрое меньше
  maxFuel: 360,
  maxCarry: 3,
  boxLogs: 3,
  wardRadius: 3,       // защитная зона горящего камина
  warmRadius: 4,       // где чувствуется тепло
  lowBattery: 15,      // % — предупреждение
  torchDrain: 0.45,
  torchCharge: 1,
};

export const WEATHER = {
  clear: { name: 'Ясно', sun: 1 },
  cloudy: { name: 'Облачно', sun: 0.5 },
  rain: { name: 'Дождь', sun: 0.25 },
  storm: { name: 'Гроза', sun: 0 },
};

// Где что стоит. y — пол этажа.
export const SPOTS = {
  panel: { x: 7.4, y: 0, z: -7.75 },
  battery: { x: -6.8, y: -3, z: -11.2 },
  fireplace: { x: -6.7, y: 0, z: -11.5 },
  woodbox: { x: -7.1, y: 0, z: -13.35 },
  woodpile: { x: -9.6, y: 0, z: -15.6 },
  charger: { x: 1.05, y: 0, z: -18.7 },
};
