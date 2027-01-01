/** Середина участка. */
export const HOME_CENTRE = { x: 0, z: -14 };

export const MONSTER = {
  leash: 34,         // дальше этого от дома большой монстр не уходит
  radius: 0.5,
  height: 2.2,
  eye: 2.0,
  patrolSpeed: 1.1,
  investigateSpeed: 1.8,
  searchSpeed: 2.0,
  returnSpeed: 2.4,
  chaseSpeed: 4.8, // бег игрока — 5.4: убежать можно
  turnRate: 7,

  activeFrom: 21,  // часы активности
  activeTo: 6,

  viewDistance: 17,
  lightViewDistance: 30, // включённый фонарик виден издалека
  windowViewDistance: 9, // в доме без света
  litWindowDistance: 15, // в доме со светом
  viewAngle: Math.PI * 0.67, // 120°
  crouchViewDistance: 9,
  senseDistance: 3, // чувствует вплотную в любую сторону
  crouchSenseDistance: 1.4,
  hearRun: 14,
  hearWalk: 6,
  doorHear: 18,        // как далеко слышна дверь на открытом месте
  wallMuffle: 0.6,     // каждая преграда глушит звук
  floorMuffle: 0.5,    // звук из подвала
  noticeTime: 0.5, // сколько надо видеть издалека, чтобы начать погоню

  searchAfter: 2,   // не видит и не слышит — идёт искать
  loseTime: 5,      // столько — и бросает преследование
  searchTime: 10,   // осмотр после подозрительного звука
  lostTime: 2.5,
  observeTime: 5,
  observeMax: 18,

  provokeDistance: 9,   // после 06:00: ближе и идёшь на него — ярость
  provokeClose: 4,
  provokeTime: 1.2,

  attackRange: 1.7,
  attackHitRange: 2.1,
  attackHitAt: 0.62,
  attackTime: 1.4,
  recoverTime: 2.5,
  spawnGrace: 6,

  // Удар игрока: не ранит, только сбивает с шага, и не чаще чем раз в staggerPause.
  staggerTime: 0.8,
  staggerPause: 8,

  // Дом без света
  lureTime: 9,      // сидят в тёмном доме тихо — столько секунд, и он идёт внутрь
  raidSpeed: 2.6,
  raidChase: 3.6,   // в комнатах медленнее, чем на улице
  raidGiveUp: 45,   // столько никого не находит — уходит
  raidSniff: 11,    // как часто «чует», где человек
  raidPause: 30,    // передышка после выхода
  doorBreak: 1.8,   // столько ломится в закрытую дверь
  bracedFactor: 4,  // во столько раз дольше — в укреплённую
};

/** Куда он уходит утром и откуда приходит ночью. */
export const LAIR = { x: 22, z: -24 };

/** Окна первого этажа, к которым можно подойти: точка на стене и направление наружу. */
export const WINDOWS = [
  ...[-6, -3.4, 3.4, 6].map((x) => ({ x, z: -8, nx: 0, nz: 1 })),
  ...[-9.4, -13.8, -17.6].map((z) => ({ x: -8, z, nx: -1, nz: 0 })),
  ...[3, 6].map((x) => ({ x, z: -20, nx: 0, nz: -1 })),
];

/** Обход дома с гаражом. */
export const CIRCUIT = [
  { x: -9.8, z: -4.6 }, { x: -9.8, z: -21.4 }, { x: 0, z: -21.6 },
  { x: 15.2, z: -20 }, { x: 15.2, z: -5 }, { x: 0, z: -4.4 },
];

// Скорости, под которые сделаны клипы (м/с): чтобы ноги не скользили.
export const CLIP_SPEED = { Walk: 0.605, Run: 2.5 };
