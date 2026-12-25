// Все настройки ощущения управления в одном месте. Единицы: метры и секунды.
export const PLAYER = {
  halfWidth: 0.3,
  standHeight: 1.8,
  crouchHeight: 1.1,
  standEye: 1.62,
  crouchEye: 0.95,
  walkSpeed: 3.0,
  runSpeed: 5.4,
  crouchSpeed: 1.5,
  accel: 22,
  decel: 26,
  airAccel: 6,
  gravity: 18,
  jumpSpeed: 5.8,
  maxFallSpeed: 20,
  stepHeight: 0.35,
};

export const LOOK = { sensitivity: 0.0045, smoothing: 28, maxPitch: 1.45 };

export const TICK = 1 / 60;
