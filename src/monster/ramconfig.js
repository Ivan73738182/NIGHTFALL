// Баран: бродит ночью по лесу, замирает, роет копытом и несётся по прямой. Неуязвим.
import { HOME_CENTRE } from './config.js';

export const RAM = {
  radius: 0.6,
  height: 2.0,
  roamSpeed: 1.5,
  fleeSpeed: 4.5,
  chargeSpeed: 9,    // быстрее бега игрока (5.4): спасает только шаг в сторону
  turnRate: 5,
  noticeRange: 20,
  telegraph: 1.4,    // столько стоит перед рывком — время отойти
  chargeMax: 2.4,
  overrun: 6,        // пролетает дальше того места, где видел цель
  hitRadius: 1.15,
  damage: 35,
  recoverTime: 2,
  stunTime: 3.5,     // врезался в дерево или стену
  fleeTime: 1.4,     // после удара чуть отбегает для нового разгона
  cooldown: 3,      // перезарядка между нападениями
  appearAfter: 40,   // секунд после начала ночи
  homeRadius: 40,    // ближе к дому не подходит: у дома ходит большой монстр
  spawnFrom: 55,     // появляется вдали от людей
  spawnTo: 75,
  spawnClear: 45,
  staggerTime: 0.8,
  staggerPause: 8,
};

export { HOME_CENTRE };
