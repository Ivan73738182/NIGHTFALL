// Позы персонажа. Чистые числа: по сети достаточно передать состояние игрока.
// Углы в радианах, положительный — конечность идёт вперёд. Колено и локоть — насколько согнуты.

export const LEG = 0.46; // длина ноги в долях роста
export const THIGH = 0.23; // от таза до колена
const SHIN = LEG - THIGH;
const FOOT = 0.075; // половина ступни: наклонённая нога касается пола краем

/** На сколько нога достаёт вниз при угле бедра и сгибе колена. */
const reach = (hip, knee) => THIGH * Math.cos(hip) + SHIN * Math.cos(hip - knee) + FOOT * Math.abs(Math.sin(footTilt(hip, knee)));
/** Ступня старается лежать на полу ровно, но щиколотка гнётся не бесконечно. */
const ankleOf = (hip, knee) => Math.max(-0.6, Math.min(1.1, knee - hip));
const footTilt = (hip, knee) => hip - knee + ankleOf(hip, knee);
/** Насколько опустить таз, чтобы опорная нога стояла на полу. */
const grounded = (pose) => ({
  ...pose,
  drop: LEG - Math.max(reach(pose.legL, pose.kneeL), reach(pose.legR, pose.kneeR)),
  ankleL: ankleOf(pose.legL, pose.kneeL),
  ankleR: ankleOf(pose.legR, pose.kneeR),
});

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const runningOf = (speed) => clamp01((speed - 3.2) / 2);

/**
 * state: { speed, crouching, seated, downed, holding }, phase — пройденная «фаза шага».
 * drop — насколько опустить таз (в долях роста), lean — наклон корпуса вперёд,
 * lie — 0 стоит, 1 лежит на спине.
 */
export function poseFor(state, phase = 0, time = 0) {
  const pose = basePose(state, phase, time);
  // Рука с предметом поднята вперёд, прямая и почти не машет.
  if (state.holding && !pose.lie) {
    pose.armR = 0.55 + pose.armR * 0.15;
    pose.elbowR = 0;
  }
  return pose;
}

function basePose({ speed = 0, crouching = false, seated = false, downed = false }, phase, time) {
  const breath = Math.sin(time * 1.8) * 0.03;
  const pose = {
    drop: 0, lean: 0, head: 0, twist: 0, armL: breath, armR: -breath, elbowL: 0.14, elbowR: 0.14,
    legL: 0, legR: 0, kneeL: 0, kneeR: 0, ankleL: 0, ankleR: 0, lie: 0,
  };
  if (downed) {
    return { ...pose, lie: 1, armL: 0.25, armR: -0.2, legL: 0.12, legR: -0.08, kneeL: 0.3, kneeR: 0.1, elbowL: 0.3, elbowR: 0.2 };
  }
  if (seated) {
    return {
      ...pose, drop: 0.2, legL: 1.45, legR: 1.45, kneeL: 1.2, kneeR: 1.2,
      armL: 0.7 + breath, armR: 0.7 - breath, elbowL: 0.45, elbowR: 0.45,
    };
  }

  const moving = Math.min(1, speed / 1.2);
  const running = runningOf(speed);
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const stride = (0.5 + running * 0.32) * moving;
  // Нога, идущая вперёд, поджимает голень; опорная почти прямая и чуть пружинит.
  const lift = (forward) => moving * (Math.max(0, forward) ** 1.5 * (0.95 + running * 0.95) + 0.1 + running * 0.28);
  Object.assign(pose, {
    legL: s * stride + running * 0.12,
    legR: -s * stride + running * 0.12,
    kneeL: lift(c),
    kneeR: lift(-c),
    armL: -s * stride * (0.85 + running * 0.35) + breath,
    armR: s * stride * (0.85 + running * 0.35) - breath,
    elbowL: 0.14 + moving * 0.2 + running * (1.15 - s * 0.25),
    elbowR: 0.14 + moving * 0.2 + running * (1.15 + s * 0.25),
    lean: running * 0.26,
    head: -running * 0.18,
    twist: s * moving * (0.05 + running * 0.09),
  });
  if (!crouching) return grounded(pose);
  // Присед: бёдра вперёд, колени согнуты, ступни под корпусом.
  const squat = grounded({
    ...pose,
    lean: 0.5,
    head: -0.4,
    twist: pose.twist * 0.5,
    legL: 1.25 + s * 0.3 * moving,
    legR: 1.0 - s * 0.3 * moving,
    kneeL: 2.0 + Math.max(0, c) * 0.3 * moving,
    kneeR: 1.95 + Math.max(0, -c) * 0.3 * moving,
    armL: 0.45 - s * 0.2 * moving + breath,
    armR: 0.45 + s * 0.2 * moving - breath,
    elbowL: 0.75,
    elbowR: 0.75,
  });
  // Согнутая ступня чуть толще по высоте: без поправки она уходит в пол.
  return { ...squat, drop: squat.drop - 0.026 };
}

/** Фаза шага растёт с пройденным расстоянием; на бегу шаг длиннее, ноги не «частят». */
export const stepPhase = (phase, speed, dt) => phase + speed * dt * (3.1 - runningOf(speed) * 0.9);

/** Плавный переход между позами: k = 0 — первая, 1 — вторая. */
export function mixPose(a, b, k) {
  const out = {};
  for (const key of Object.keys(a)) out[key] = a[key] + (b[key] - a[key]) * k;
  return out;
}
