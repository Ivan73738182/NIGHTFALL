// Раскладка геймпада и разбор его состояния. Без браузера и без Android.
// Состояние: { buttons: Set<имя кнопки>, axes: { X, Y, Z, RZ, … } }.

/** Что можно назначить на кнопку: имя действия → подпись в настройках. */
export const ACTIONS = {
  jump: 'Прыжок', crouch: 'Присесть', use: 'Взаимодействие', torch: 'Фонарик',
  run: 'Бег', aim: 'Прицел', extra: 'Доп. действие (перезарядка, сигнал)', attack: 'Удар и выстрел',
  pause: 'Пауза', menu: 'Рюкзак',
};
export const AXES = { moveX: 'Ходьба влево-вправо', moveY: 'Ходьба вперёд-назад', lookX: 'Обзор влево-вправо', lookY: 'Обзор вверх-вниз' };

export const DEFAULT_MAP = {
  jump: 'A', crouch: 'B', use: 'X', torch: 'Y', run: 'L1', aim: 'L2', extra: 'R1', attack: 'R2',
  pause: 'START', menu: 'SELECT',
  moveX: 'X', moveY: 'Y', lookX: 'Z', lookY: 'RZ',
};

/** Коды кнопок Android (KeyEvent). Незнакомые остаются под своим номером: их тоже можно назначить. */
const ANDROID = {
  19: 'UP', 20: 'DOWN', 21: 'LEFT', 22: 'RIGHT', 23: 'A', 4: 'B',
  96: 'A', 97: 'B', 99: 'X', 100: 'Y', 102: 'L1', 103: 'R1', 104: 'L2', 105: 'R2',
  106: 'L3', 107: 'R3', 108: 'START', 109: 'SELECT', 110: 'MODE',
};
export const androidButton = (code) => ANDROID[code] ?? `KEY_${code}`;

/** Порядок кнопок «стандартной» раскладки браузера (для проверки на компьютере). */
const BROWSER = ['A', 'B', 'X', 'Y', 'L1', 'R1', 'L2', 'R2', 'SELECT', 'START', 'L3', 'R3', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
const BROWSER_AXES = ['X', 'Y', 'Z', 'RZ'];

export function fromBrowser(pad) {
  const buttons = new Set();
  pad.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.5) buttons.add(BROWSER[i] ?? `KEY_${i}`); });
  const axes = Object.fromEntries(pad.axes.slice(0, 4).map((v, i) => [BROWSER_AXES[i], v]));
  return { buttons, axes };
}

/** Крестовина и курки у многих геймпадов приходят осями — превращаем в кнопки. */
export function withAxisButtons({ buttons, axes }) {
  const all = new Set(buttons);
  if (axes.HAT_X < -0.5) all.add('LEFT');
  if (axes.HAT_X > 0.5) all.add('RIGHT');
  if (axes.HAT_Y < -0.5) all.add('UP');
  if (axes.HAT_Y > 0.5) all.add('DOWN');
  if (Math.max(axes.LTRIGGER ?? 0, axes.BRAKE ?? 0) > 0.5) all.add('L2');
  if (Math.max(axes.RTRIGGER ?? 0, axes.GAS ?? 0) > 0.5) all.add('R2');
  return { buttons: all, axes };
}

/** Стик с мёртвой зоной: направление сохраняется, ход начинается с нуля. */
export function stick(x = 0, y = 0, dead = 0.18) {
  const length = Math.hypot(x, y);
  if (!(length > dead)) return { x: 0, y: 0 };
  const power = Math.min(1, (length - dead) / (1 - dead));
  return { x: (x / length) * power, y: (y / length) * power };
}

/** Приводит сохранённую раскладку к допустимой: у кнопки только одно действие. */
export function normalizeMap(raw = {}) {
  const map = { ...DEFAULT_MAP };
  for (const key of Object.keys(DEFAULT_MAP)) {
    if (typeof raw?.[key] === 'string' && /^[A-Z0-9_]{1,12}$/.test(raw[key])) map[key] = raw[key];
  }
  return map;
}

/** Назначить code на действие. Кто занимал эту кнопку, получает прежнюю (обмен). */
export function rebind(map, action, code) {
  const next = { ...map };
  const group = action in AXES ? AXES : ACTIONS;
  for (const other of Object.keys(group)) if (next[other] === code) next[other] = map[action];
  next[action] = code;
  return next;
}

/** Что нажали и отпустили с прошлого раза. */
export function createEdges() {
  let before = new Set();
  return (buttons) => {
    const pressed = [...buttons].filter((b) => !before.has(b));
    const released = [...before].filter((b) => !buttons.has(b));
    before = new Set(buttons);
    return { pressed, released };
  };
}
