export const MONSTER = {
  radius: 0.5,
  height: 2.2,
  eye: 2.0,
  patrolSpeed: 1.1,
  searchSpeed: 2.0,
  chaseSpeed: 4.8, // бег игрока — 5.4: убежать можно
  turnRate: 7,

  viewDistance: 17,
  viewAngle: Math.PI * 0.67, // 120°
  crouchViewDistance: 9,
  senseDistance: 3, // чувствует вплотную в любую сторону
  crouchSenseDistance: 1.4,
  hearRun: 14,
  hearWalk: 6,
  noticeTime: 0.5, // сколько надо видеть издалека, чтобы начать погоню
  loseTime: 2, // столько ещё «знает», где игрок, потеряв из виду
  searchTime: 10,

  attackRange: 1.7,
  attackHitRange: 2.1,
  attackHitAt: 0.62,
  attackTime: 1.4,
  recoverTime: 2.5,
  spawnGrace: 6,
};

// Скорости, под которые сделаны клипы (м/с): чтобы ноги не скользили.
export const CLIP_SPEED = { Walk: 0.605, Run: 2.5 };
