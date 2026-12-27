// Четыре цвета игроков и кто каким играет. Без Three.js: таблицу можно слать по сети и сохранять.
export const PLAYER_COLORS = [
  { id: 'white', name: 'Белый', hex: '#eef3ff' },
  { id: 'blue', name: 'Голубой', hex: '#2fc4ff' },
  { id: 'violet', name: 'Фиолетовый', hex: '#a450ff' },
  { id: 'red', name: 'Красный', hex: '#ff2f3d' },
];

export const isColor = (i) => Number.isInteger(i) && i >= 0 && i < PLAYER_COLORS.length;

/**
 * Игрок входит в комнату. roster: { playerId: номер цвета }.
 * Вернувшийся получает свой прежний цвет, новый — желаемый или первый свободный.
 * Возвращает номер цвета или null, если мест нет.
 */
export function joinRoster(roster, playerId, preferred) {
  if (isColor(roster[playerId])) return roster[playerId];
  const taken = new Set(Object.values(roster));
  const color = isColor(preferred) && !taken.has(preferred)
    ? preferred
    : PLAYER_COLORS.findIndex((_, i) => !taken.has(i));
  if (color < 0) return null;
  roster[playerId] = color;
  return color;
}
