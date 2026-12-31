// Что написать, если комнаты так и не нашлись.
export function searchHint(ips = []) {
  if (!ips.length) return 'Нет Wi-Fi. Подключись к той же сети, что и хост';
  const net = ips[0].split('.').slice(0, 3).join('.');
  return `Комнат не видно. Твой IP ${ips[0]}: у хоста он должен начинаться на ${net}. Можно ввести IP хоста вручную`;
}
