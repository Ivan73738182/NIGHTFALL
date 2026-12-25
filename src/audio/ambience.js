// Звуки синтезируются на лету через WebAudio: ни одного файла в APK.
import { inSafeZone } from '../monster/nav.js';

export function createAmbience() {
  let ctx = null;
  let master;
  let wind;
  let cricketIn = 2;
  let owlIn = 12;
  let creakIn = 5;

  function start() {
    if (ctx) {
      ctx.resume();
      return;
    }
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      last = (last + (Math.random() * 2 - 1) * 0.03) / 1.02;
      data[i] = last * 3;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    wind = ctx.createGain();
    wind.gain.value = 0.3;
    noise.connect(filter).connect(wind).connect(master);
    noise.start();

    // Порывы.
    const gust = ctx.createOscillator();
    const depth = ctx.createGain();
    gust.frequency.value = 0.09;
    depth.gain.value = 220;
    gust.connect(depth).connect(filter.frequency);
    gust.start();
  }

  function tone({ type = 'sine', from, to = from, at = 0, length, volume, filter }) {
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.linearRampToValueAtTime(to, t + length);
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume, t + length * 0.2);
    gain.gain.linearRampToValueAtTime(0, t + length);
    let node = osc;
    if (filter) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = filter;
      band.Q.value = 6;
      node = osc.connect(band);
    }
    node.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + length);
    osc.onended = () => gain.disconnect();
  }

  // Android разрешает звук только после касания.
  window.addEventListener('pointerdown', start);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx?.suspend();
    else ctx?.resume();
  });

  return {
    /** Щелчок ручки, скрип петель и хлопок при закрытии. */
    door(opening) {
      if (!ctx) return;
      tone({ type: 'square', from: 900, to: 300, length: 0.05, volume: 0.05 });
      tone({ type: 'sawtooth', from: opening ? 110 : 190, to: opening ? 210 : 90, at: 0.05, length: 0.5, volume: 0.12, filter: 800 });
      if (!opening) tone({ from: 130, to: 45, at: 0.52, length: 0.14, volume: 0.35 });
    },
    update(dt, pos) {
      if (!ctx || ctx.state !== 'running') return;
      const indoors = inSafeZone(pos.x, pos.z);
      wind.gain.setTargetAtTime(indoors ? 0.12 : 0.32, ctx.currentTime, 0.4);

      if ((cricketIn -= dt) <= 0) {
        cricketIn = 1.5 + Math.random() * 3;
        if (!indoors) for (let i = 0; i < 4; i++) tone({ from: 4300, at: i * 0.07, length: 0.05, volume: 0.018 });
      }
      if ((owlIn -= dt) <= 0) {
        owlIn = 18 + Math.random() * 25;
        tone({ from: 420, to: 370, length: 0.45, volume: 0.07 });
        tone({ from: 400, to: 330, at: 0.65, length: 0.8, volume: 0.07 });
      }
      if ((creakIn -= dt) <= 0) {
        creakIn = 5 + Math.random() * 9;
        const distance = Math.hypot(pos.x, pos.z + 14);
        if (distance < 16) {
          const base = 70 + Math.random() * 60;
          tone({ type: 'sawtooth', from: base, to: base * 1.5, length: 0.9, volume: indoors ? 0.14 : 0.05, filter: 700 });
        }
      }
    },
  };
}
