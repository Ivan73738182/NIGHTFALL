// Здоровье, выносливость и шум игрока. Простой объект: позже синхронизируется по LAN.
import { PLAYER } from '../config.js';

export const VITALS = {
  maxHealth: 100,
  hitDamage: 50,
  downTime: 120,
  reviveHealth: 20,
  safeAfterHit: 1.5,
  staminaDrain: 10,   // % в секунду бега
  staminaRecover: 16,
  staminaDelay: 1,    // пауза перед восстановлением
  staminaReturn: 20,  // после полного истощения бежать можно с этого уровня
};

export const NOISE = { quiet: 0, walk: 6, run: 14, jump: 10, door: 10, shot: 45, horn: 50 };

export const createVitals = () => ({
  health: VITALS.maxHealth, state: 'alive', downLeft: 0, safe: 0,
  stamina: 100, exhausted: false, rest: 0,
  noise: 0, noiseHold: 0, noisePeak: 0, wasAirborne: false,
});

export function damage(v, amount = VITALS.hitDamage) {
  if (v.state !== 'alive' || v.safe > 0) return false;
  v.health = Math.max(0, v.health - amount);
  v.safe = VITALS.safeAfterHit;
  if (v.health === 0) {
    v.state = 'downed';
    v.downLeft = VITALS.downTime;
  }
  return true;
}

export function revive(v) {
  if (v.state !== 'downed') return false;
  Object.assign(v, { state: 'alive', health: VITALS.reviveHealth, downLeft: 0, safe: VITALS.safeAfterHit });
  return true;
}

/** Разовое усилие (удар). false — сил не хватает, ничего не тратится. */
export function exert(v, cost) {
  if (v.stamina < cost) return false;
  v.stamina -= cost;
  v.rest = VITALS.staminaDelay;
  if (v.stamina === 0) v.exhausted = true;
  return true;
}

/** Короткий громкий звук: дверь, прыжок. */
export function makeNoise(v, radius, seconds = 1) {
  v.noisePeak = Math.max(v.noiseHold > 0 ? v.noisePeak : 0, radius);
  v.noiseHold = seconds;
}

/**
 * Один тик. Возвращает команду с учётом выносливости и падения.
 * player — состояние физики до шага.
 */
export function stepVitals(v, command, player, dt) {
  v.safe = Math.max(0, v.safe - dt);
  if (v.state !== 'alive') {
    if (v.state === 'downed' && (v.downLeft -= dt) <= 0) {
      v.downLeft = 0;
      v.state = 'dead';
    }
    v.noise = 0;
    return { ...command, moveX: 0, moveY: 0, run: false, jump: false, crouch: false };
  }

  const speed = Math.hypot(player.vel.x, player.vel.z);
  const moving = Math.hypot(command.moveX, command.moveY) > 0;
  const run = command.run && !v.exhausted && !player.crouching;
  if (run && moving && speed > 0.5) {
    v.stamina = Math.max(0, v.stamina - VITALS.staminaDrain * dt);
    v.rest = VITALS.staminaDelay;
    if (v.stamina === 0) v.exhausted = true;
  } else {
    v.rest = Math.max(0, v.rest - dt);
    if (v.rest === 0) v.stamina = Math.min(100, v.stamina + VITALS.staminaRecover * dt);
    if (v.stamina >= VITALS.staminaReturn) v.exhausted = false;
  }

  // Шум: шаги, бег, приземление.
  if (!player.onGround) v.wasAirborne = true;
  else if (v.wasAirborne) {
    v.wasAirborne = false;
    makeNoise(v, NOISE.jump, 0.8);
  }
  v.noiseHold = Math.max(0, v.noiseHold - dt);
  let steps = NOISE.quiet;
  if (!player.crouching && speed > 0.5) steps = speed > PLAYER.walkSpeed + 0.5 ? NOISE.run : NOISE.walk;
  v.noise = Math.max(steps, v.noiseHold > 0 ? v.noisePeak : 0);

  return { ...command, run };
}

export const noiseLabel = (radius) => (radius >= NOISE.jump ? 'Очень шумно' : radius > 0 ? 'Шумно' : 'Тихо');
