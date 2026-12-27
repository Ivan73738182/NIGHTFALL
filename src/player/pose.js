// Позы персонажа из кубиков. Чистые числа: по сети достаточно передать состояние игрока.
// Углы в радианах, положительный — конечность идёт вперёд.

const LEG = 0.46; // длина ноги в долях роста
const FOOT = 0.075; // половина ступни: наклонённая нога касается пола краем
const reach = (a) => LEG * Math.cos(a) + FOOT * Math.abs(Math.sin(a));
/** Насколько опустить таз, чтобы опорная нога стояла на полу. */
const grounded = (pose) => ({ ...pose, drop: LEG - Math.max(reach(pose.legL), reach(pose.legR)) });

/**
 * state: { speed, crouching, seated, downed }, phase — пройденная «фаза шага».
 * drop — насколько опустить таз (в долях роста), lean — наклон корпуса вперёд,
 * lie — 0 стоит, 1 лежит на спине.
 */
export function poseFor(state, phase = 0, time = 0) {
  const pose = basePose(state, phase, time);
  // Рука с предметом поднята вперёд и почти не машет.
  if (state.holding && !pose.lie) pose.armR = 0.55 + pose.armR * 0.15;
  return pose;
}

function basePose({ speed = 0, crouching = false, seated = false, downed = false }, phase, time) {
  const breath = Math.sin(time * 1.8) * 0.03;
  const pose = { drop: 0, lean: 0, head: 0, armL: breath, armR: -breath, legL: 0, legR: 0, lie: 0 };
  if (downed) return { ...pose, lie: 1, armL: 0.25, armR: -0.2, legL: 0.12, legR: -0.08 };
  if (seated) return { ...pose, drop: 0.2, legL: 1.45, legR: 1.45, armL: 0.9 + breath, armR: 0.9 - breath };

  const moving = Math.min(1, speed / 1.2);
  const running = Math.max(0, Math.min(1, (speed - 3.2) / 2));
  const swing = Math.sin(phase) * (0.55 + running * 0.35) * moving;
  Object.assign(pose, {
    legL: swing,
    legR: -swing,
    armL: -swing * 0.9 + breath,
    armR: swing * 0.9 - breath,
    lean: running * 0.22,
    head: -running * 0.12,
  });
  if (!crouching) return grounded(pose);
  return grounded({
    ...pose,
    lean: 0.6,
    head: -0.45,
    legL: 1.2 + swing * 0.25,
    legR: -1.05 - swing * 0.25,
  });
}

/** Фаза шага растёт с пройденным расстоянием, чтобы ноги не «скользили». */
export const stepPhase = (phase, speed, dt) => phase + speed * dt * 3.1;

/** Плавный переход между позами: k = 0 — первая, 1 — вторая. */
export function mixPose(a, b, k) {
  const out = {};
  for (const key of Object.keys(a)) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}
