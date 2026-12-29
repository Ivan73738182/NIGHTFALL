// Звуки синтезируются на лету через WebAudio: ни одного файла в APK.
import { inSafeZone } from '../monster/nav.js';
import { shelterAt } from '../world/plan/sites.js';

export function createAmbience() {
  let ctx = null;
  let master;
  let wind;
  let cricketIn = 2;
  let owlIn = 12;
  let creakIn = 5;
  let crackleIn = 0;
  let rain;
  let rainFilter;
  let noiseBuffer;
  let hushed = 0;
  let sfx;      // двери, гром, стуки, огонь
  let ambient;  // ветер, дождь, ночные птицы, музыка меню
  let drone;
  const volume = { sfx: 0.8, music: 0.7 };

  function applyVolume() {
    if (!ctx) return;
    sfx.gain.value = volume.sfx * 1.25;
    ambient.gain.value = volume.music * 1.4;
  }

  /** Низкий тревожный гул для меню. */
  function createDrone() {
    drone = ctx.createGain();
    drone.gain.value = 0;
    drone.connect(ambient);
    for (const [frequency, level] of [[55, 0.5], [55.6, 0.5], [82.4, 0.25], [164.8, 0.06]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = frequency;
      gain.gain.value = level;
      osc.connect(gain).connect(drone);
      osc.start();
    }
  }

  function start() {
    if (ctx) {
      ctx.resume();
      return;
    }
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.7;
    master.connect(ctx.destination);
    sfx = ctx.createGain();
    ambient = ctx.createGain();
    sfx.connect(master);
    ambient.connect(master);
    applyVolume();
    createDrone();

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
    noise.connect(filter).connect(wind).connect(ambient);
    noise.start();

    // Порывы.
    const gust = ctx.createOscillator();
    const depth = ctx.createGain();
    gust.frequency.value = 0.09;
    depth.gain.value = 220;
    gust.connect(depth).connect(filter.frequency);
    gust.start();

    // Дождь: отдельный шум, в доме приглушается фильтром.
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const white = noiseBuffer.getChannelData(0);
    for (let i = 0; i < white.length; i++) white[i] = Math.random() * 2 - 1;
    const hiss = ctx.createBufferSource();
    hiss.buffer = noiseBuffer;
    hiss.loop = true;
    rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rain = ctx.createGain();
    rain.gain.value = 0;
    hiss.connect(rainFilter).connect(rain).connect(ambient);
    hiss.start();
  }

  function tone({ type = 'sine', from, to = from, at = 0, length, volume, filter, out = sfx }) {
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
    node.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + length);
    osc.onended = () => gain.disconnect();
  }

  /** Короткий кусок шума: треск дров и раскаты грома. */
  function burst({ at = 0, length, volume, frequency, type = 'lowpass' }) {
    const t = ctx.currentTime + at;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    source.connect(filter).connect(gain).connect(sfx);
    source.start(t);
    source.stop(t + length);
    source.onended = () => gain.disconnect();
  }

  // Android разрешает звук только после касания.
  window.addEventListener('pointerdown', start);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx?.suspend();
    else ctx?.resume();
  });

  let indoors = false;

  /** Удар кулаком по дереву. */
  function thump(at, volume, frequency = 130) {
    tone({ from: frequency, to: frequency * 0.45, at, length: 0.16, volume });
    burst({ at, length: 0.09, volume: volume * 0.7, frequency: 700 });
  }

  return {
    /** Значения 0…1 из настроек. */
    setVolumes(effects, music) {
      volume.sfx = effects;
      volume.music = music;
      applyVolume();
    },
    /** Звуки главного меню: ветер, гул, сверчки и сова. */
    menu(dt) {
      if (!ctx || ctx.state !== 'running') return;
      drone.gain.setTargetAtTime(0.11, ctx.currentTime, 1.5);
      wind.gain.setTargetAtTime(0.26, ctx.currentTime, 0.8);
      rain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
      if ((cricketIn -= dt) <= 0) {
        cricketIn = 2 + Math.random() * 3;
        for (let i = 0; i < 4; i++) tone({ from: 4300, at: i * 0.07, length: 0.05, volume: 0.015, out: ambient });
      }
      if ((owlIn -= dt) <= 0) {
        owlIn = 14 + Math.random() * 15;
        tone({ from: 420, to: 370, length: 0.45, volume: 0.06, out: ambient });
        tone({ from: 400, to: 330, at: 0.65, length: 0.8, volume: 0.06, out: ambient });
      }
    },
    /** Странные звуки из точки at; чем дальше, тем тише. */
    scare(type, at, listener) {
      if (type === 'hush') hushed = 6;
      if (!ctx || ctx.state !== 'running' || !at) return;
      const distance = Math.hypot(at.x - listener.x, at.y - listener.y, at.z - listener.z);
      const volume = Math.max(0.12, Math.min(0.9, 4 / (distance + 2)));
      if (type === 'knock') for (const t of [0, 0.55, 1.1]) thump(t, volume);
      if (type === 'basement') for (const t of [0, 0.8, 1.15]) thump(t, volume * 0.8, 70);
      if (type === 'steps') {
        for (let i = 0; i < 6; i++) thump(i * 0.62, volume * (i % 2 ? 0.45 : 0.6), 90);
        tone({ type: 'sawtooth', from: 80, to: 120, at: 1.4, length: 0.8, volume: volume * 0.15, filter: 600 });
      }
    },
    thunder() {
      if (!ctx || ctx.state !== 'running') return;
      const cutoff = indoors ? 220 : 600;
      burst({ at: 0.6, length: 2.8, volume: indoors ? 0.5 : 0.9, frequency: cutoff });
      burst({ at: 1.3, length: 2.2, volume: 0.4, frequency: cutoff / 2 });
    },
    /** Щелчок ручки, скрип петель и хлопок при закрытии. */
    door(opening) {
      if (!ctx) return;
      tone({ type: 'square', from: 900, to: 300, length: 0.05, volume: 0.05 });
      tone({ type: 'sawtooth', from: opening ? 110 : 190, to: opening ? 210 : 90, at: 0.05, length: 0.5, volume: 0.12, filter: 800 });
      if (!opening) tone({ from: 130, to: 45, at: 0.52, length: 0.14, volume: 0.35 });
    },
    update(dt, pos, home) {
      if (!ctx || ctx.state !== 'running') return;
      drone.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
      indoors = inSafeZone(pos.x, pos.z) || shelterAt(pos.x, pos.z);
      const { weather, fuel } = home.data;
      const wet = weather === 'storm' ? 0.22 : weather === 'rain' ? 0.12 : 0;
      const underground = pos.y < 0;
      rain.gain.setTargetAtTime(wet * (underground ? 0.2 : indoors ? 0.45 : 1), ctx.currentTime, 0.5);
      rainFilter.frequency.setTargetAtTime(indoors ? 700 : 6000, ctx.currentTime, 0.3);
      const fireAway = Math.hypot(pos.x + 7.3, pos.y - 1.6, pos.z + 11.5);
      if (fuel > 0 && fireAway < 9 && (crackleIn -= dt) <= 0) {
        crackleIn = 0.04 + Math.random() * 0.22;
        const near = 1 - fireAway / 9;
        burst({ length: 0.03 + Math.random() * 0.05, volume: 0.25 * near * Math.random(), frequency: 1800, type: 'highpass' });
        burst({ length: 0.3, volume: 0.12 * near, frequency: 260 });
      }
      hushed = Math.max(0, hushed - dt);
      wind.gain.setTargetAtTime(hushed > 0 ? 0 : indoors ? 0.12 : 0.32, ctx.currentTime, hushed > 0 ? 0.15 : 0.4);

      if (hushed <= 0 && (cricketIn -= dt) <= 0) {
        cricketIn = 1.5 + Math.random() * 3;
        if (!indoors && !home.isDay() && !wet) for (let i = 0; i < 4; i++) tone({ from: 4300, at: i * 0.07, length: 0.05, volume: 0.018, out: ambient });
      }
      if (hushed <= 0 && !home.isDay() && (owlIn -= dt) <= 0) {
        owlIn = 18 + Math.random() * 25;
        tone({ from: 420, to: 370, length: 0.45, volume: 0.07, out: ambient });
        tone({ from: 400, to: 330, at: 0.65, length: 0.8, volume: 0.07, out: ambient });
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
