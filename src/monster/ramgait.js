// Позы Барана: по состоянию и фазе шага — повороты костей модели. Без Three.js.
// Оси модели: +z вперёд, y вверх. Поворот x > 0: нога уходит назад, голова — вниз.

const swing = (phase, offset) => Math.sin((phase + offset) * Math.PI * 2);
const lift = (phase, offset) => Math.max(0, Math.cos((phase + offset) * Math.PI * 2));

/** Длина одного цикла шага в метрах: от неё фаза, чтобы ноги не скользили. */
export const stride = (speed) => (speed > 3 ? 2.8 : 1.3);

function front(out, side, phase, offset, amount, bend) {
  const s = swing(phase, offset);
  const up = lift(phase, offset);
  out[`arm${side}`] = [-s * amount, 0, 0];
  out[`fore${side}`] = [-up * bend * 0.7, 0, 0];
  out[`hand${side}`] = [up * bend, 0, 0];
}

function rear(out, side, phase, offset, amount, bend) {
  const s = swing(phase, offset);
  const up = lift(phase, offset);
  out[`thigh${side}`] = [-s * amount, 0, 0];
  out[`shin${side}`] = [up * bend, 0, 0];
  out[`foot${side}`] = [-up * bend * 0.8, 0, 0];
}

/** { bones: { имя: [x, y, z] }, y — смещение таза по высоте }. t — время для дыхания. */
export function ramPose({ state, speed = 0, stagger = 0, time = 0 }, phase = 0, t = 0) {
  const b = {};
  let y = 0;
  const breath = Math.sin(t * 2.1);
  b.spine = [breath * 0.012, 0, 0];
  b.neck = [breath * 0.03, Math.sin(t * 0.7) * 0.12, 0];
  b.head = [0, Math.sin(t * 0.53) * 0.18, Math.sin(t * 0.9) * 0.07];

  if (speed > 3) {
    // Галоп: передние вместе, задние вместе, спина пружинит.
    front(b, 'L', phase, 0, 0.55, 0.9);
    front(b, 'R', phase, 0.12, 0.55, 0.9);
    rear(b, 'L', phase, 0.5, 0.6, 0.7);
    rear(b, 'R', phase, 0.62, 0.6, 0.7);
    b.spine = [swing(phase, 0.25) * 0.13, 0, 0];
    b.chest = [-swing(phase, 0.25) * 0.06, 0, 0];
    b.neck = [0.3, 0, 0];
    b.head = [state === 'charge' ? 0.42 : 0, 0, 0]; // на таран — лбом вперёд
    y = Math.abs(swing(phase, 0)) * 0.12 - 0.05;
  } else if (speed > 0.1) {
    front(b, 'L', phase, 0, 0.26, 0.55);
    rear(b, 'R', phase, 0.25, 0.3, 0.45);
    front(b, 'R', phase, 0.5, 0.26, 0.55);
    rear(b, 'L', phase, 0.75, 0.3, 0.45);
    b.chest = [0, swing(phase, 0) * 0.05, swing(phase, 0) * 0.03];
    y = Math.abs(swing(phase, 0)) * 0.035;
  } else if (state === 'alert') {
    // Перед рывком: пригнулся, опустил голову и роет землю передней лапой.
    const scrape = (time * 2.2) % 1;
    b.armR = [-0.55 + scrape * 0.9, 0, 0];
    b.foreR = [-(1 - scrape) * 0.55, 0, 0];
    b.handR = [(1 - scrape) * 0.8, 0, 0];
    b.spine = [0.1, 0, 0];
    b.neck = [0.34, 0, 0];
    b.head = [0.3, 0, Math.sin(time * 23) * 0.05];
    y = -0.09;
  } else if (state === 'stunned') {
    b.neck = [0.3, Math.sin(time * 9) * 0.3, 0];
    b.head = [0.25, Math.sin(time * 9 + 1) * 0.3, Math.sin(time * 11) * 0.25];
    y = -0.05;
  }
  if (stagger > 0) {
    const jerk = Math.min(1, stagger * 2.5);
    b.neck = [-0.35 * jerk, 0, 0];
    b.head = [-0.2 * jerk, 0, Math.sin(stagger * 38) * 0.2 * jerk];
  }
  return { bones: b, y };
}
