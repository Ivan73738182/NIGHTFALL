// Плавность по сети. Чужие объекты рисуются чуть в прошлом, между двумя пришедшими
// положениями: тогда задержки и неровный приход пакетов не видны. Без Three.js.

const ANGLES = new Set(['yaw', 'pitch']);
const MAX_AHEAD = 0.1; // секунд можно продолжать движение, если пакет опоздал
const MAX_DELAY = 0.25;
const JUMP = 3; // метров: это перенос, а не шаг

const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** interval — как часто отправитель шлёт положения, секунды. */
export function createStream(interval) {
  const samples = [];
  let offset = null; // на сколько наши часы впереди часов отправителя (с учётом пути)
  let jitter = 0;

  const delay = () => Math.min(MAX_DELAY, interval * 1.3 + jitter * 3);
  let play = null; // какой момент отправителя сейчас на экране
  let seen = 0;

  // Часы показа идут ровно и лишь мягко подстраиваются под сеть: без скачков назад.
  function playhead(now) {
    const target = now - offset - delay();
    if (play === null || Math.abs(target - play) > 0.5) play = target;
    else {
      const step = Math.max(0, now - seen);
      const drift = target - (play + step);
      play += step + Math.max(-step * 0.15, Math.min(step * 0.15, drift * Math.min(1, step * 3)));
    }
    seen = now;
    return play;
  }

  return {
    delay,
    /** ts — часы отправителя, now — наши, data — объект из чисел. */
    push(ts, now, data) {
      if (!Number.isFinite(ts)) return;
      const d = now - ts;
      if (offset === null || Math.abs(d - offset) > 1) {
        offset = d;
        play = null;
        samples.length = 0;
      } else {
        jitter += (Math.abs(d - offset) - jitter) * 0.05;
        offset += (d - offset) * (d < offset ? 0.1 : 0.03);
      }
      const last = samples.at(-1);
      if (last) {
        if (ts <= last.ts) return;
        if (Math.hypot(data.x - last.data.x, data.z - last.data.z) > JUMP) samples.length = 0;
      }
      samples.push({ ts, data: { ...data } });
      if (samples.length > 30) samples.shift();
    },
    /** Положение, которое надо нарисовать в момент now. null — ничего не приходило. */
    read(now) {
      if (!samples.length) return null;
      const t = playhead(now);
      let i = samples.length - 1;
      while (i > 0 && samples[i - 1].ts > t) i -= 1;
      const b = samples[i];
      const a = samples[i - 1];
      if (!a || t <= a.ts) return { ...(a ?? b).data };
      const k = Math.min((t - a.ts) / (b.ts - a.ts), 1 + MAX_AHEAD / (b.ts - a.ts));
      const out = {};
      for (const key of Object.keys(b.data)) {
        const from = a.data[key];
        const to = b.data[key];
        out[key] = ANGLES.has(key) ? from + turn(from, to) * k : from + (to - from) * k;
      }
      return out;
    },
  };
}

/** Набор потоков по именам: 'monster', 'car', id игрока. */
export function createStreams(interval) {
  const streams = new Map();
  return {
    push(name, ts, now, data) {
      if (!streams.has(name)) streams.set(name, createStream(interval));
      streams.get(name).push(ts, now, data);
    },
    read: (name, now) => streams.get(name)?.read(now) ?? null,
    drop: (name) => streams.delete(name),
    clear: () => streams.clear(),
  };
}
