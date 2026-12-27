// Четыре цвета игроков и кто каким играет. Без Three.js: таблицу можно слать по сети и сохранять.
export const PLAYER_COLORS = [
  { id: 'white', name: 'Белый', hex: '#eef3ff' },
  { id: 'blue', name: 'Голубой', hex: '#2fc4ff' },
  { id: 'violet', name: 'Фиолетовый', hex: '#a450ff' },
  { id: 'red', name: 'Красный', hex: '#ff2f3d' },
];

export const isColor = (i) => Number.isInteger(i) && i >= 0 && i < PLAYER_COLORS.length;

/**
 * Игрок входит в комнату. roster: { playerId: номер цвета }, online — кто сейчас в игре.
 * Вернувшийся получает прежний цвет, если его не заняли; новый — желаемый или первый свободный.
 * Возвращает номер цвета или null, если мест нет.
 */
export function joinRoster(roster, playerId, preferred, online = Object.keys(roster)) {
  const taken = new Set(online.filter((id) => id !== playerId).map((id) => roster[id]));
  const free = (i) => isColor(i) && !taken.has(i);
  const color = [roster[playerId], preferred, ...PLAYER_COLORS.keys()].find(free);
  if (color === undefined) return null;
  roster[playerId] = color;
  return color;
}
