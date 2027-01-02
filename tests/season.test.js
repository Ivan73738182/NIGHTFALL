import assert from 'node:assert/strict';
import test from 'node:test';
import { createDirector } from '../src/events/director.js';
import { HOME } from '../src/home/config.js';
import { createHome } from '../src/home/state.js';
import { normalize } from '../src/settings.js';
import { buildModel, KINDS } from '../src/world/flora/models.js';
import { mapTint, calendarSeason, plantColor, plantHidden, resolveSeason, SEASON_IDS, setSeason } from '../src/world/season.js';
import { mapPixels, MAP_SIZE } from '../src/world/plan/mapdata.js';

const HOUR = HOME.hourSeconds;

/** Крутит часы до нужного часа и собирает события. */
function runTo(home, hour) {
  const events = [];
  for (let i = 0; i < 24 * HOUR + 5; i++) {
    const before = home.data.time;
    events.push(...home.update(1));
    const now = home.data.time;
    if (before < hour && now >= hour) return events;
  }
  throw new Error('час не наступил');
}

test('вечная ночь: тёмный день без рассвета, а потом солнце возвращается', () => {
  let roll = 0;
  const home = createHome(1, () => roll);
  runTo(home, HOME.darkHour);
  assert.equal(home.data.dark, false, 'в первые ночи её не бывает');
  runTo(home, HOME.dawn);
  assert.equal(home.data.night, 2);
  runTo(home, HOME.dawn);

  runTo(home, HOME.darkHour);
  assert.equal(home.data.dark, true);
  const dawn = runTo(home, HOME.dawn);
  assert.ok(dawn.includes('noDawn') && !dawn.includes('morning'));
  assert.equal(home.data.night, 3, 'ночь всё та же');
  runTo(home, 12);
  assert.equal(home.isDay(), false);
  assert.equal(home.isNight(), true);
  assert.equal(home.sunlight(), 0);
  assert.equal(home.skyHour(), 0);
  assert.equal(home.hunterHour(), 23);
  assert.ok(home.panelBlock());

  runTo(home, HOME.darkHour);
  assert.equal(home.data.dark, false);
  const back = runTo(home, HOME.dawn);
  assert.ok(back.includes('morning') && back.includes('sunBack'));
  assert.equal(home.data.night, 4);

  // Не чаще, чем раз в несколько ночей.
  runTo(home, HOME.darkHour);
  assert.equal(home.data.dark, false);
});

test('вечная ночь: без удачного броска её нет, а новая игра начинается со светом', () => {
  const home = createHome(1, () => 0.99);
  for (let i = 0; i < 6; i++) assert.ok(!runTo(home, HOME.dawn).includes('noDawn'));
  home.data.dark = true;
  home.reset();
  assert.equal(home.data.dark, false);
});

test('вечная ночь не бывает «тихой»: монстры не отдыхают', () => {
  const director = createDirector(1);
  const ctx = {
    night: 5, dark: true, pos: { x: 0, y: 0, z: 0 }, yaw: 0, indoors: true, powered: true, monster: null,
    isFreeAt: () => false, canSee: () => false, viewers: [], inHome: () => true, nearTree: () => false,
  };
  for (let i = 0; i < 30; i++) {
    director.update(0.1, { ...ctx, hour: 4 });
    director.update(0.1, { ...ctx, hour: 23 });
    assert.equal(director.data.quietNight, false);
  }
});

test('сезон по календарю и по выбору игрока', () => {
  const at = (month) => calendarSeason(new Date(2027, month - 1, 2));
  assert.deepEqual([12, 1, 2].map(at), ['winter', 'winter', 'winter']);
  assert.deepEqual([3, 5, 6, 8, 9, 11].map(at), ['spring', 'spring', 'summer', 'summer', 'autumn', 'autumn']);
  const january = new Date(2027, 0, 2);
  assert.equal(resolveSeason({ seasonMode: 'calendar', season: 'summer' }, january), 'winter');
  assert.equal(resolveSeason({ seasonMode: 'custom', season: 'autumn' }, january), 'autumn');
  assert.equal(normalize({}).seasonMode, 'calendar');
  assert.equal(normalize({ seasonMode: 'custom', season: 'spring' }).season, 'spring');
  assert.equal(normalize({ seasonMode: 'x', season: 'x' }).season, 'summer');
});

test('лето — прежний вид, остальные сезоны перекрашивают растения', () => {
  const green = [0.3, 0.45, 0.25];
  assert.equal(plantColor('summer', 'oak', 'crown', green, 1), green);
  const snowTop = plantColor('winter', 'spruceTall', 'crown', green, 1);
  const snowUnder = plantColor('winter', 'spruceTall', 'crown', green, -1);
  assert.ok(snowTop[2] > 0.7 && snowUnder[2] < 0.45, 'снег лежит сверху');
  const autumn = plantColor('autumn', 'birch', 'leaves', green);
  assert.ok(autumn[0] > autumn[2] * 2, 'осенью берёза жёлтая');
  assert.equal(plantHidden('winter', 'oak', 'leaves'), true);
  assert.equal(plantHidden('winter', 'spruceTall', 'crown'), false);
  assert.equal(plantHidden('autumn', 'oak', 'leaves'), false);
  for (const id of SEASON_IDS) {
    for (const kind of KINDS) {
      for (const [layer, part] of Object.entries(buildModel(kind))) {
        if (!part.index.length) continue;
        const out = plantColor(id, kind, layer, part.color.slice(0, 3), part.normal[1]);
        assert.ok(out.length === 3 && out.every(Number.isFinite), `${id} ${kind} ${layer}`);
      }
    }
  }
});

test('карта мира тоже меняется по сезону', () => {
  assert.deepEqual(mapTint([10, 20, 30], 'summer'), [10, 20, 30]);
  const brightness = (pixels) => {
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) sum += pixels[i] + pixels[i + 1] + pixels[i + 2];
    return sum / (MAP_SIZE * MAP_SIZE * 3);
  };
  setSeason('summer');
  const summer = brightness(mapPixels());
  setSeason('winter');
  const winter = brightness(mapPixels());
  setSeason('summer');
  assert.ok(winter > summer + 60, `${summer} -> ${winter}`);
});
