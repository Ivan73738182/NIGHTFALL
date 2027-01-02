// Звуки синтезируются на лету через WebAudio: ни одного файла в APK.
import { seasonId, snowy } from '../world/season.js';
import { inSafeZone } from '../monster/nav.js';
import { inBunker } from '../world/plan/bunkers.js';
import { shelterAt } from '../world/plan/sites.js';
import { createSoundscape, place } from './soundscape.js';
import { createCreatures } from './creatures.js';
import { acoustics } from './spatial.js';

/** between(a, b) — стены и двери между точками: за ними звук глуше. */
export function createAmbience(between = () => []) {
  let ctx = null;
  let master;
  let wind;
  let cricketIn = 2;
  let owlIn = 12;
  let crackleIn = 0;
  let rain;
  let rainFilter;
  let noiseBuffer;
  let hushed = 0;
  let sfx;      // двери, выстрелы, стуки, огонь, машина
  let ambient;  // ветер, дождь, гром, ночные птицы
  let beasts;   // шаги и голоса монстров
  let music;    // музыка меню
  let drone;
  let beds = null;    // вода, листва и свист ветра: громкость и сторона
  let voices = 0;     // разовых звуков природы играет сейчас
  const scape = createSoundscape();
  let motor = null;   // мотор, шины и дождь по крыше — создаются один раз
  let gear = 0;
  let last = null;    // что было с машиной в прошлый кадр
  const creatures = createCreatures();
  const volume = { master: 0.8, ambient: 0.7, monsters: 0.9, effects: 0.8, music: 0.7 };
  let spatial = true; // HRTF: слева, справа, спереди, сзади
  let ear = { x: 0, y: 1.6, z: 0 };
  let ahead = { x: 0, y: 0, z: -1 };

  function applyVolume() {
    if (!ctx) return;
    master.gain.value = volume.master * 0.875;
    sfx.gain.value = volume.effects * 1.25;
    ambient.gain.value = volume.ambient * 1.4;
    beasts.gain.value = volume.monsters * 1.25;
    music.gain.value = volume.music * 1.4;
  }

  /** Уши там же, где глаза, и смотрят туда же. */
  function hear(pos, right) {
    ear = { x: pos.x, y: pos.y, z: pos.z };
    ahead = { x: right.z, y: 0, z: -right.x };
    const l = ctx.listener;
    if (l.positionX) {
      const t = ctx.currentTime;
      for (const [param, value] of [[l.positionX, ear.x], [l.positionY, ear.y], [l.positionZ, ear.z],
        [l.forwardX, ahead.x], [l.forwardY, 0], [l.forwardZ, ahead.z], [l.upX, 0], [l.upY, 1], [l.upZ, 0]]) {
        param.setTargetAtTime(value, t, 0.03);
      }
    } else { // старые WebView
      l.setPosition?.(ear.x, ear.y, ear.z);
      l.setOrientation?.(ahead.x, 0, ahead.z, 0, 1, 0);
    }
  }

  function movePanner(panner, spot) {
    const y = spot.y ?? ear.y;
    if (panner.positionX) {
      panner.positionX.value = spot.x;
      panner.positionY.value = y;
      panner.positionZ.value = spot.z;
    } else panner.setPosition(spot.x, y, spot.z);
  }

  /** Только направление: громкость по расстоянию и стенам считаем сами. */
  function panner(spot) {
    const node = ctx.createPanner();
    node.panningModel = 'HRTF';
    node.rolloffFactor = 0;
    movePanner(node, spot);
    return node;
  }

  /**
   * Вход для звука из точки мира. Возвращает узел, в который играть; через life секунд
   * он сам отключается. Стены и закрытые двери делают звук тише и глуше.
   */
  function at(spot, listener, right, level, bus = ambient, life = 3) {
    const sound = acoustics(listener, spot, between(spot, listener));
    const volumeNode = ctx.createGain();
    volumeNode.gain.value = sound.gain * level;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = sound.cutoff;
    let side;
    if (spatial) side = panner(spot);
    else {
      side = ctx.createStereoPanner();
      side.pan.value = place(listener, right, spot).pan;
    }
    volumeNode.connect(low).connect(side).connect(bus);
    voices += 1;
    setTimeout(() => {
      volumeNode.disconnect();
      low.disconnect();
      side.disconnect();
      voices -= 1;
    }, life * 1000);
    return volumeNode;
  }

  /** Вправо от того, куда смотрят уши. */
  const rightSide = () => ({ x: -ahead.z, z: ahead.x });

  /** Низкий тревожный гул для меню. */
  function createDrone() {
    drone = ctx.createGain();
    drone.gain.value = 0;
    drone.connect(music);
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
    // Ограничитель: выстрел поверх грозы не должен хрипеть.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -10;
    limit.knee.value = 8;
    limit.ratio.value = 12;
    limit.attack.value = 0.004;
    limit.release.value = 0.2;
    master.connect(limit).connect(ctx.destination);
    sfx = ctx.createGain();
    ambient = ctx.createGain();
    beasts = ctx.createGain();
    music = ctx.createGain();
    for (const bus of [sfx, ambient, beasts, music]) bus.connect(master);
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

    // Вода, листва и ветер на открытом месте: тот же шум, но другой тембр.
    const bed = (type, frequency, q, wobble, depth) => {
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      const band = ctx.createBiquadFilter();
      band.type = type;
      band.frequency.value = frequency;
      band.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = ctx.createStereoPanner();
      source.connect(band).connect(gain).connect(pan).connect(ambient);
      source.start(0, Math.random() * 1.5);
      const lfo = ctx.createOscillator();
      const swing = ctx.createGain();
      lfo.frequency.value = wobble;
      swing.gain.value = depth;
      lfo.connect(swing).connect(band.frequency);
      lfo.start();
      return { band, gain, pan };
    };
    beds = {
      water: bed('bandpass', 900, 0.8, 3.1, 260),
      leaves: bed('highpass', 3200, 0.5, 0.23, 900),
      whistle: bed('bandpass', 620, 6, 0.13, 190),
    };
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
  function burst({ at = 0, length, volume, frequency, type = 'lowpass', out = sfx }) {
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
    source.connect(filter).connect(gain).connect(out);
    source.start(t);
    source.stop(t + length);
    source.onended = () => gain.disconnect();
  }

  /** Как звучит каждый голос природы. */
  const VOICES = {
    chirp(out) {
      const base = 2600 + Math.random() * 900;
      for (let i = 0; i < 3; i++) tone({ from: base, to: base * 1.35, at: i * 0.16, length: 0.09, volume: 0.09, out });
    },
    trill(out) {
      const base = 3300 + Math.random() * 700;
      for (let i = 0; i < 9; i++) tone({ from: base * (i % 2 ? 1.12 : 1), at: i * 0.055, length: 0.045, volume: 0.06, out });
    },
    whistle(out) {
      const base = 1700 + Math.random() * 500;
      tone({ from: base, to: base * 1.25, length: 0.3, volume: 0.08, out });
      tone({ from: base * 1.1, to: base * 0.85, at: 0.42, length: 0.45, volume: 0.08, out });
    },
    owl(out) {
      tone({ from: 420, to: 370, length: 0.45, volume: 0.14, out });
      tone({ from: 400, to: 330, at: 0.65, length: 0.8, volume: 0.14, out });
    },
    nightbird(out) {
      for (let i = 0; i < 5; i++) tone({ type: 'triangle', from: 950, to: 720, at: i * 0.22, length: 0.14, volume: 0.07, out });
    },
    cricket(out) {
      for (let i = 0; i < 4; i++) tone({ from: 4300, at: i * 0.07, length: 0.05, volume: 0.035, out });
    },
    grasshopper(out) {
      for (let i = 0; i < 12; i++) burst({ at: i * 0.028, length: 0.014, volume: 0.07, frequency: 6500, type: 'highpass', out });
    },
    treeCreak(out) {
      const base = 140 + Math.random() * 90;
      tone({ type: 'sawtooth', from: base, to: base * 0.7, length: 0.7, volume: 0.35, filter: 900, out });
      tone({ type: 'sawtooth', from: base * 0.75, to: base, at: 0.8, length: 0.5, volume: 0.22, filter: 750, out });
    },
    houseCreak(out) {
      const base = 70 + Math.random() * 60;
      tone({ type: 'sawtooth', from: base, to: base * 1.5, length: 0.9, volume: 0.4, filter: 700, out });
    },
    houseTick(out) {
      for (const [when, v] of [[0, 0.2], [0.34, 0.12]]) burst({ at: when, length: 0.07, volume: v, frequency: 900, out });
    },
    snap(out) {
      burst({ length: 0.07, volume: 0.6, frequency: 1600, type: 'highpass', out });
      burst({ at: 0.09, length: 0.05, volume: 0.3, frequency: 2200, type: 'highpass', out });
    },
    woodpecker(out) {
      for (let i = 0; i < 11; i++) burst({ at: i * 0.055, length: 0.03, volume: 0.5 * (1 - i / 16), frequency: 1100, out });
    },
  };

  /** Шаги и голоса живых существ. */
  const BODIES = {
    heavy(out) { // тяжёлый шаг с волочением
      tone({ from: 85, to: 38, length: 0.18, volume: 0.9, out });
      burst({ length: 0.12, volume: 0.6, frequency: 420, out });
      burst({ at: 0.14, length: 0.22, volume: 0.2, frequency: 1500, type: 'bandpass', out });
    },
    hoof(out) {
      burst({ length: 0.05, volume: 0.8, frequency: 900, out });
      burst({ at: 0.09, length: 0.05, volume: 0.55, frequency: 700, out });
    },
    growl(out) {
      const base = 62 + Math.random() * 18;
      tone({ type: 'sawtooth', from: base, to: base * 1.4, length: 0.9, volume: 0.6, filter: 320, out });
      tone({ type: 'sawtooth', from: base * 1.52, to: base * 1.1, at: 0.12, length: 1, volume: 0.4, filter: 620, out });
      burst({ at: 0.1, length: 0.9, volume: 0.18, frequency: 500, type: 'bandpass', out });
    },
    breath(out) {
      burst({ length: 0.7, volume: 0.22, frequency: 700, type: 'bandpass', out });
      tone({ type: 'sawtooth', from: 58, to: 50, at: 0.2, length: 0.6, volume: 0.2, filter: 250, out });
    },
    snort(out) {
      burst({ length: 0.16, volume: 0.7, frequency: 900, type: 'bandpass', out });
      burst({ at: 0.24, length: 0.3, volume: 0.45, frequency: 600, type: 'bandpass', out });
    },
    foot(out) {
      burst({ length: 0.06, volume: 0.42, frequency: 520, out });
      burst({ at: 0.02, length: 0.09, volume: 0.12, frequency: 2400, type: 'bandpass', out });
    },
  };

  // Android разрешает звук только после касания (или кнопки геймпада, см. wake).
  window.addEventListener('pointerdown', start);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) ctx?.suspend();
    else ctx?.resume();
  });

  let indoors = false;

  /** Ответ монстра: сбит — рык с болью и злостью, нет — короткое ворчание. */
  function answer(react, near) {
    if (react === 'stagger') {
      tone({ type: 'sawtooth', from: 210, to: 65, at: 0.18, length: 0.7, volume: 0.4 * near, filter: 520, out: beasts });
      tone({ type: 'sawtooth', from: 150, to: 48, at: 0.24, length: 0.8, volume: 0.25 * near, filter: 300, out: beasts });
    } else tone({ type: 'sawtooth', from: 75, to: 60, at: 0.18, length: 0.3, volume: 0.22 * near, filter: 280, out: beasts });
  }

  /** Постоянные голоса машины: пока тихо, ничего не стоят на слух. */
  function createMotor() {
    const out = ctx.createGain();
    out.gain.value = 0;
    const pan = ctx.createStereoPanner();
    const flat = ctx.createGain();
    const round = ctx.createGain();
    const place3d = panner(ear);
    out.connect(flat).connect(pan).connect(sfx);
    out.connect(round).connect(place3d).connect(sfx);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 500;
    low.connect(out);
    // Два расстроенных тона дают «тарахтение».
    const oscs = [['sawtooth', 1, 0.5], ['square', 0.5, 0.35]].map(([type, ratio, level]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = 40 * ratio;
      gain.gain.value = level;
      osc.connect(gain).connect(low);
      osc.start();
      return { osc, ratio };
    });
    const noisy = (type, frequency) => {
      const source = ctx.createBufferSource();
      source.buffer = noiseBuffer;
      source.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(sfx);
      source.start();
      return { filter, gain };
    };
    return { out, pan, flat, round, place3d, low, oscs, tyres: noisy('lowpass', 700), roof: noisy('bandpass', 2600) };
  }

  /** Удар кулаком по дереву. */
  function thump(at, volume, frequency = 130, out = sfx) {
    tone({ from: frequency, to: frequency * 0.45, at, length: 0.16, volume, out });
    burst({ at, length: 0.09, volume: volume * 0.7, frequency: 700, out });
  }

  return {
    /** Значения 0…1 из настроек: master, ambient, monsters, effects, music. */
    setVolumes(values) {
      for (const key of Object.keys(volume)) if (Number.isFinite(values[key])) volume[key] = values[key];
      applyVolume();
    },
    /** Объёмный звук (HRTF) или обычное стерео. */
    setSpatial(on) {
      spatial = on;
    },
    /** Кнопка геймпада вместо касания. */
    wake() {
      if (!ctx || ctx.state === 'suspended') start();
    },
    /**
     * Шаги и рычание. world: { monster, ram, players } — см. creatures.js.
     * Вызывать после update: он ставит уши на место.
     */
    creatures(dt, world) {
      if (!ctx || ctx.state !== 'running') return;
      for (const e of creatures.update(dt, { ear, ...world })) {
        const beast = e.kind !== 'foot';
        if (e.self) {
          // Свои шаги звучат под ногами, без стороны.
          const own = ctx.createGain();
          own.gain.value = e.level * 0.4;
          own.connect(sfx);
          BODIES.foot(own);
          setTimeout(() => own.disconnect(), 600);
        } else if (voices < 14) BODIES[e.kind](at(e.pos, ear, rightSide(), e.level * 1.6, beast ? beasts : sfx, 2));
      }
    },
    /** Звуки главного меню: ветер, гул, сверчки и сова. */
    menu(dt) {
      if (!ctx || ctx.state !== 'running') return;
      drone.gain.setTargetAtTime(0.11, ctx.currentTime, 1.5);
      for (const b of Object.values(beds)) b.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3);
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
    /** Странные звуки из точки at: слышно, с какой стороны; чем дальше, тем тише. */
    scare(type, at, listener, right = { x: 1, z: 0 }) {
      if (type === 'hush') hushed = 6;
      if (!ctx || ctx.state !== 'running' || !at) return;
      const distance = Math.hypot(at.x - listener.x, at.y - listener.y, at.z - listener.z);
      const volume = Math.max(0.12, Math.min(0.9, 4 / (distance + 2)));
      const side = place(listener, right, at).pan;
      const spot = at;
      /** Свой выход на каждый удар: из подвала глухо, шаги переходят с места на место. */
      const from = (shift, muffled) => {
        let pan;
        if (spatial) {
          pan = panner({ x: spot.x + right.x * shift * 4, y: spot.y, z: spot.z + right.z * shift * 4 });
        } else {
          pan = ctx.createStereoPanner();
          pan.pan.value = Math.max(-1, Math.min(1, side + shift));
        }
        const low = ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = muffled;
        low.connect(pan).connect(beasts);
        setTimeout(() => pan.disconnect(), 6000);
        return low;
      };
      if (type === 'knock') {
        const out = from(0, 3000);
        for (const t of [0, 0.55, 1.1]) thump(t, volume, 130, out);
      }
      if (type === 'basement') {
        const out = from(0, 320);
        for (const t of [0, 0.8, 1.15]) thump(t, Math.min(0.9, volume * 1.3), 70, out);
      }
      if (type === 'steps') {
        // Кто-то проходит над головой: тяжело, неровно и в одну сторону.
        const way = Math.random() < 0.5 ? 1 : -1;
        let t = 0;
        for (let i = 0; i < 7; i++) {
          thump(t, volume * (i % 2 ? 0.45 : 0.6), 80 + Math.random() * 20, from(way * (i - 3) * 0.22, 700));
          t += 0.56 + Math.random() * 0.14;
        }
        tone({ type: 'sawtooth', from: 80, to: 120, at: t, length: 0.8, volume: volume * 0.2, filter: 600, out: beasts });
      }
    },
    thunder() {
      scape.duck();
      if (!ctx || ctx.state !== 'running') return;
      const cutoff = indoors ? 220 : 600;
      // Гром приходит с какой-то стороны неба.
      const angle = Math.random() * Math.PI * 2;
      const sky = { x: ear.x + Math.sin(angle) * 60, y: ear.y + 30, z: ear.z + Math.cos(angle) * 60 };
      let out = ambient;
      if (spatial) {
        out = panner(sky);
        out.connect(ambient);
        const node = out;
        setTimeout(() => node.disconnect(), 5000);
      }
      burst({ at: 0.6, length: 2.8, volume: indoors ? 0.5 : 0.9, frequency: cutoff, out });
      burst({ at: 1.3, length: 2.2, volume: 0.4, frequency: cutoff / 2, out });
    },
    /** Взмах, а если попал — удар по телу или по дереву. */
    swing(hit, spot, listener, own, react) {
      if (!ctx || ctx.state !== 'running') return;
      const distance = Math.hypot(spot.x - listener.x, spot.y - listener.y, spot.z - listener.z);
      const near = own ? 1 : Math.min(1, 4 / (distance + 2));
      const out = own ? sfx : at(spot, listener, rightSide(), 1.4, sfx);
      // Свой взмах уже прозвучал по нажатию.
      if (!own) burst({ length: 0.18, volume: 0.25, frequency: 1400, type: 'bandpass', out });
      if (hit === 'wall') thump(0.12, 0.6, 160, out);
      if (hit === 'monster') {
        thump(0.12, 0.8, 80, out);
        answer(react, near);
      }
    },
    /** Свист своего оружия — сразу, не дожидаясь хоста. */
    whoosh() {
      if (!ctx || ctx.state !== 'running') return;
      burst({ length: 0.18, volume: 0.3, frequency: 1400, type: 'bandpass' });
    },
    /** Выстрел: хлопок и эхо по лесу. */
    shot(hit, spot, listener, own, react) {
      if (!ctx || ctx.state !== 'running') return;
      scape.duck();
      const distance = Math.hypot(spot.x - listener.x, spot.y - listener.y, spot.z - listener.z);
      const near = own ? 1 : Math.max(0.1, Math.min(1, 8 / (distance + 4)));
      // Чужой выстрел слышно далеко, и понятно, откуда.
      const out = own ? sfx : at(spot, listener, rightSide(), Math.min(2.4, 1.2 + distance / 20), sfx);
      burst({ length: 0.22, volume: 1, frequency: own ? 3200 : 1200, out });
      tone({ from: 160, to: 40, length: 0.18, volume: 0.8, out });
      burst({ at: 0.25, length: 0.9, volume: 0.18, frequency: 600, out });
      if (hit === 'monster') answer(react, near);
    },
    /** Магазин вышел, вошёл, затвор. */
    reload(spot, listener, own) {
      if (!ctx || ctx.state !== 'running') return;
      const near = own ? 1 : Math.min(1, 3 / (Math.hypot(spot.x - listener.x, spot.z - listener.z) + 1));
      const out = own ? sfx : at(spot, listener, rightSide(), 1.4, sfx);
      for (const [when, frequency] of [[0.15, 1500], [0.85, 2200], [1.3, 3000]]) {
        burst({ at: when, length: 0.05, volume: own ? 0.45 * near : 0.45, frequency, type: 'bandpass', out });
      }
    },
    /** Щелчок пустого пистолета. */
    empty() {
      if (!ctx || ctx.state !== 'running') return;
      burst({ length: 0.03, volume: 0.35, frequency: 2600, type: 'bandpass' });
    },
    /**
     * Звуки машины по её состоянию — сеть для них ничего не присылает.
     * view: { right, inside, wet, surface }.
     */
    car(dt, state, listener, view) {
      if (!ctx || ctx.state !== 'running') return;
      motor ??= createMotor();
      const now = ctx.currentTime;
      const { gain, pan, distance } = place(listener, view.right, { x: state.x, y: state.y + 1, z: state.z });
      const near = view.inside ? 1 : distance > 45 ? 0 : gain;
      const riders = state.seats.filter((s) => s !== null).length;
      const running = state.seats[0] !== null && state.fuel > 0;
      const speed = Math.abs(state.speed);

      // Четыре «передачи»: обороты растут и падают при переключении.
      const step = 3.2;
      const next = Math.min(3, Math.floor(speed / step));
      if (next !== gear) {
        if (running && near > 0.3 && next > gear) burst({ length: 0.08, volume: 0.12 * near, frequency: 300 });
        gear = next;
      }
      const revs = 36 + (speed - gear * step) * 11 + gear * 7 + (speed > 0.2 ? 8 : 0);
      for (const o of motor.oscs) o.osc.frequency.setTargetAtTime(revs * o.ratio, now, 0.08);
      motor.low.frequency.setTargetAtTime(view.inside ? 260 + speed * 30 : 420 + speed * 60, now, 0.1);
      motor.out.gain.setTargetAtTime(running ? (0.09 + Math.min(speed, 10) * 0.011) * near : 0, now, running ? 0.12 : 0.3);
      motor.pan.pan.setTargetAtTime(view.inside ? 0 : pan, now, 0.1);
      const round = spatial && !view.inside;
      motor.flat.gain.value = round ? 0 : 1;
      motor.round.gain.value = round ? 1 : 0;
      movePanner(motor.place3d, { x: state.x, y: state.y + 1, z: state.z });

      // Шины: по гравию и грязи шуршат сильнее и глуше; в заносе визжат.
      const rough = view.surface === 'ground' ? 1.7 : view.surface === 'mud' ? 1.5 : 1;
      const skid = Math.min(1, Math.abs(state.slip ?? 0) / 2);
      motor.tyres.gain.gain.setTargetAtTime((Math.min(speed, 12) * 0.012 * rough + skid * 0.18) * near, now, 0.1);
      motor.tyres.filter.frequency.setTargetAtTime(skid > 0.2 ? 2400 : view.surface === 'mud' ? 420 : 500 + speed * 70, now, 0.1);
      // Дождь барабанит по крыше только изнутри.
      motor.roof.gain.gain.setTargetAtTime(view.inside && view.wet ? 0.14 : 0, now, 0.3);

      if (last && near > 0.05) {
        // Двери.
        if (riders !== last.riders) {
          thump(0, 0.35 * near, 110);
          burst({ at: 0.02, length: 0.05, volume: 0.2 * near, frequency: 1800, type: 'bandpass' });
        }
        // Стартер, когда садятся за руль.
        if (running && !last.running) {
          for (let i = 0; i < 5; i++) tone({ type: 'sawtooth', from: 70, to: 95, at: 0.12 + i * 0.11, length: 0.09, volume: 0.2 * near, filter: 700 });
          tone({ type: 'sawtooth', from: 60, to: 110, at: 0.68, length: 0.4, volume: 0.22 * near, filter: 500 });
        }
        // Врезались: скорость пропала разом.
        if (last.speed > 2.5 && speed === 0) {
          thump(0, 0.9 * near, 70);
          burst({ length: 0.3, volume: 0.5 * near, frequency: 2000 });
        }
      }
      last = { riders, running, speed };
    },
    /** Меню и пауза: машина замолкает и забывает, что было. */
    carStop() {
      last = null;
      if (!motor) return;
      for (const g of [motor.out, motor.tyres.gain, motor.roof.gain]) g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    /** Сигнал: два тона, слышно далеко. */
    /** Баран: хриплое блеяние перед рывком, топот, удар. */
    ram(kind, spot, listener, right) {
      if (!ctx || ctx.state !== 'running' || voices > 10) return;
      const out = at(spot, listener, right, 1.6, beasts);
      if (kind === 'alert') {
        // Дрожащее «бе-е-е»: короткие куски друг за другом.
        for (let i = 0; i < 8; i++) {
          const base = 190 - i * 9 + (i % 2) * 24;
          tone({ type: 'sawtooth', from: base, to: base * 0.9, at: i * 0.09, length: 0.11, volume: 0.5, filter: 780, out });
        }
        for (const when of [0.85, 1.15]) burst({ at: when, length: 0.16, volume: 0.5, frequency: 1400, out });
      } else if (kind === 'charge') {
        for (let i = 0; i < 12; i++) burst({ at: i * 0.11 + (i % 2) * 0.03, length: 0.09, volume: 0.9, frequency: 260, out });
      } else {
        burst({ length: 0.35, volume: 1, frequency: 180, out });
        tone({ type: 'sawtooth', from: 120, to: 50, length: 0.5, volume: 0.45, filter: 400, out });
      }
    },
    /** Рация: два коротких писка и щелчок эфира. */
    radio(msg) {
      if (!ctx || ctx.state !== 'running') return;
      burst({ length: 0.07, volume: 0.18, frequency: 2600, type: 'highpass' });
      const high = msg === 'help' ? 1175 : 988;
      for (const [at, from] of [[0.07, high], [0.19, msg === 'run' ? high * 1.25 : high * 0.75]]) {
        tone({ type: 'square', from, at, length: 0.09, volume: 0.07, filter: 2400 });
      }
    },
    horn(spot, listener) {
      if (!ctx || ctx.state !== 'running') return;
      const out = at(spot, listener, rightSide(), 2, sfx, 1);
      for (const frequency of [392, 494]) {
        tone({ type: 'square', from: frequency, length: 0.55, volume: 0.13, filter: frequency * 2, out });
      }
    },
    /** Три удара молотком. */
    craft() {
      if (!ctx || ctx.state !== 'running') return;
      for (const t of [0, 0.22, 0.44]) thump(t, 0.4, 220);
    },
    /** Щелчок ручки, скрип петель и хлопок при закрытии. */
    door(opening, spot) {
      if (!ctx || ctx.state !== 'running') return;
      // Сама дверь, за которой стоит звук, не должна глушить его: точка чуть в сторону слушателя.
      let out = sfx;
      if (spot) {
        const dx = ear.x - spot.x;
        const dz = ear.z - spot.z;
        const d = Math.hypot(dx, dz) || 1;
        out = at({ x: spot.x + (dx / d) * 0.3, y: spot.y, z: spot.z + (dz / d) * 0.3 }, ear, rightSide(), 1.5, sfx, 1);
      }
      tone({ type: 'square', from: 900, to: 300, length: 0.05, volume: 0.05, out });
      tone({ type: 'sawtooth', from: opening ? 110 : 190, to: opening ? 210 : 90, at: 0.05, length: 0.5, volume: 0.12, filter: 800, out });
      if (!opening) tone({ from: 130, to: 45, at: 0.52, length: 0.14, volume: 0.35, out });
    },
    /** right — направление «вправо» от камеры: по нему раскладываем звуки по ушам. */
    update(dt, pos, home, right = { x: 1, z: 0 }) {
      if (!ctx || ctx.state !== 'running') return;
      drone.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
      hear(pos, right);
      indoors = inBunker(pos.x) || inSafeZone(pos.x, pos.z) || shelterAt(pos.x, pos.z);
      const { weather, fuel, time } = home.data;
      // Снег падает беззвучно.
      const wet = snowy() ? 0 : weather === 'storm' ? 0.22 : weather === 'rain' ? 0.12 : 0;
      // Ниже нуля бывает и на улице (у реки): подвал есть только в доме.
      const underground = pos.y < -1 && inSafeZone(pos.x, pos.z);
      rain.gain.setTargetAtTime(wet * (underground ? 0.2 : indoors ? 0.45 : 1), ctx.currentTime, 0.5);
      rainFilter.frequency.setTargetAtTime(indoors ? 700 : 6000, ctx.currentTime, 0.3);
      const fireAway = Math.hypot(pos.x + 7.3, pos.y - 1.6, pos.z + 11.5);
      if (fuel > 0 && fireAway < 9 && (crackleIn -= dt) <= 0) {
        crackleIn = 0.04 + Math.random() * 0.22;
        const near = 1 - fireAway / 9;
        const out = at({ x: -7.3, y: 1, z: -11.5 }, pos, right, 1, sfx, 1);
        const level = near * Math.min(2.5, (fireAway + 4) / 7); // at() уже ослабил по расстоянию
        burst({ length: 0.03 + Math.random() * 0.05, volume: 0.25 * level * Math.random(), frequency: 1800, type: 'highpass', out });
        burst({ length: 0.3, volume: 0.12 * level, frequency: 260, out });
      }
      hushed = Math.max(0, hushed - dt);
      const sound = scape.update(dt, {
        pos, weather, hour: time, isDay: home.isDay(), indoors, underground, hushed: hushed > 0, season: seasonId(),
      });
      const now = ctx.currentTime;
      const fade = hushed > 0 ? 0.15 : 0.5;
      const water = sound.beds.water;
      beds.water.gain.gain.setTargetAtTime(water.level * 0.55, now, 0.4);
      beds.water.pan.pan.setTargetAtTime(place(pos, right, water).pan, now, 0.2);
      beds.water.band.frequency.setTargetAtTime(water.flowing ? 1100 : 500, now, 0.5);
      beds.leaves.gain.gain.setTargetAtTime(sound.beds.leaves * 0.13, now, fade);
      beds.whistle.gain.gain.setTargetAtTime(sound.beds.whistle * 0.16, now, fade);
      wind.gain.setTargetAtTime(sound.beds.wind * 0.34, now, fade);
      for (const e of sound.events) {
        // На слабом телефоне не копим голоса.
        if (voices < 6) VOICES[e.kind](at(e, pos, right, e.level));
      }
    },
  };
}
