import test from 'node:test';
import assert from 'node:assert/strict';
import { QUALITY } from '../src/quality.js';
import { createWorld } from '../src/world/collision.js';
import { visiblePlants } from '../src/world/flora/view.js';

test('на низком качестве растений в разы меньше и плоская мелочь не рисуется', () => {
  const count = (q, x, z) => {
    const shown = visiblePlants({ eye: { x, z }, dir: null, cone: 0, ...QUALITY[q] });
    return { n: [...shown.values()].reduce((a, l) => a + l.length, 0), kinds: [...shown.keys()].map((k) => k.split('|')[0]) };
  };
  for (const [x, z] of [[30, 60], [-150, -120], [150, 55]]) {
    const low = count('low', x, z);
    assert.ok(low.n * 3 < count('medium', x, z).n);
    assert.ok(!low.kinds.some((k) => ['litter', 'moss', 'twigs', 'mushroom', 'flowers'].includes(k)));
  }
});

test('рядом с игроком берутся только соседние коробки, и ни одна не теряется', () => {
  const world = createWorld();
  for (const pos of [{ x: -3, y: 0, z: -11 }, { x: 120, y: 0, z: 40 }]) {
    const near = new Set(world.around(pos));
    for (const b of world.boxes) {
      const touches = b.max.x >= pos.x - 3 && b.min.x <= pos.x + 3 && b.max.z >= pos.z - 3 && b.min.z <= pos.z + 3;
      if (touches) assert.ok(near.has(b));
    }
    assert.ok(near.size < world.boxes.length);
  }
});
