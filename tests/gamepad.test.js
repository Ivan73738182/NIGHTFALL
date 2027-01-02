import test from 'node:test';
import assert from 'node:assert/strict';
import { androidButton, DEFAULT_MAP, normalizeMap, rebind, stick, withAxisButtons } from '../src/input/gamepad.js';
import { createPadDrive } from '../src/input/paddrive.js';
import { normalize } from '../src/settings.js';

test('коды Android: известные кнопки названы, незнакомые тоже можно назначить', () => {
  assert.equal(androidButton(96), 'A');
  assert.equal(androidButton(105), 'R2');
  assert.equal(androidButton(188), 'KEY_188');
  assert.equal(normalizeMap({ jump: 'KEY_188' }).jump, 'KEY_188');
});

test('курки и крестовина, приходящие осями, становятся кнопками', () => {
  const { buttons } = withAxisButtons({ buttons: new Set(), axes: { HAT_X: -1, HAT_Y: 1, GAS: 0.9, LTRIGGER: 0.8 } });
  assert.deepEqual([...buttons].sort(), ['DOWN', 'L2', 'LEFT', 'R2']);
});

test('мёртвая зона: дрожание стика не двигает', () => {
  assert.deepEqual(stick(0.1, 0.05, 0.18), { x: 0, y: 0 });
  assert.ok(Math.abs(Math.hypot(...Object.values(stick(1, 1, 0.18))) - 1) < 1e-9);
});

test('переназначение меняет кнопки местами', () => {
  const map = rebind(DEFAULT_MAP, 'jump', 'X');
  assert.equal(map.jump, 'X');
  assert.equal(map.use, 'A');
});

test('настройки VR: выбор сохраняется, значения в пределах, чужое отброшено', () => {
  const s = normalize({ controls: 'vr', ipd: 500, vrScale: 0, deadZone: 9, vrQuality: 'toString', padMap: { jump: '<b>' } });
  assert.equal(s.controls, 'vr');
  assert.deepEqual([s.ipd, s.vrScale, s.deadZone, s.vrQuality, s.padMap.jump], [75, 0.6, 0.4, 'medium', 'A']);
  assert.equal(normalize({ music: 0.2 }).ambient, 0.2);
});

function rig() {
  const log = [];
  const drive = createPadDrive({
    game: {
      move: (x, y) => log.push(['move', x, y]), turn: (a, b) => log.push(['turn', a, b]), run: (v) => log.push(['run', v]),
      aim: (v) => log.push(['aim', v]), press: (a) => log.push(['press', a]), dpad: (d) => log.push(['dpad', d]),
    },
    menu: { dir: (d) => log.push(['dir', d]), accept: () => log.push(['accept']), back: () => log.push(['back']), pause: () => log.push(['mpause']) },
  });
  const feed = (buttons = [], axes = {}, where = 'game') => {
    log.length = 0;
    drive.update(0.1, { buttons: new Set(buttons), axes }, where, { map: DEFAULT_MAP, hasZ: true });
    return log;
  };
  return { drive, feed };
}

test('стики и кнопки превращаются в действия, кнопка срабатывает один раз', () => {
  const { feed } = rig();
  feed();
  const out = feed(['A', 'L1', 'L2'], { X: 0, Y: -1, Z: 1 });
  assert.deepEqual(out.find((e) => e[0] === 'move'), ['move', 0, 1]);
  assert.ok(out.find((e) => e[0] === 'turn')[1] < 0, 'вправо — это минус по yaw');
  assert.deepEqual(out.filter((e) => e[0] === 'press'), [['press', 'jump']]);
  assert.ok(out.some((e) => e[0] === 'run' && e[1]) && out.some((e) => e[0] === 'aim' && e[1]));
  assert.equal(feed(['A']).filter((e) => e[0] === 'press').length, 0);
});

test('кнопка, зажатая при смене экрана или переподключении, не нажимается снова', () => {
  const { drive, feed } = rig();
  feed();
  feed(['START']);
  assert.equal(feed(['START'], {}, 'menu').some((e) => e[0] === 'mpause'), false);
  feed([], {}, 'menu');
  assert.ok(feed(['A'], {}, 'menu').some((e) => e[0] === 'accept'));
  drive.reset();
  assert.equal(feed(['A']).filter((e) => e[0] === 'press').length, 0);
});

test('крестовина: в игре и в меню', () => {
  const { feed } = rig();
  feed();
  assert.ok(feed(['LEFT']).some((e) => e[0] === 'dpad' && e[1] === 'left'));
  feed([], {}, 'menu');
  assert.deepEqual(feed(['DOWN'], {}, 'menu'), [['move', 0, 0], ['run', false], ['aim', false], ['dir', 'down']].slice(-1));
});
