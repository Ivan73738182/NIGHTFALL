import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDING } from '../src/world/plan/building.js';
import { INTERIOR } from '../src/world/plan/interior.js';
import { DEBRIS, FIXTURES, FURNITURE } from '../src/world/plan/props.js';

const parts = [...BUILDING, ...FIXTURES, ...FURNITURE.flatMap((f) => f.parts), ...DEBRIS, ...INTERIOR];

test('нет совпадающих видимых поверхностей (Z-fighting)', () => {
  const clashes = [];
  for (let i = 0; i < parts.length; i++) {
    for (let j = i + 1; j < parts.length; j++) {
      const a = parts[i];
      const b = parts[j];
      for (const axis of ['x', 'y', 'z']) {
        for (const side of ['min', 'max']) {
          // Нижние грани лежат на опоре и не видны.
          if (axis === 'y' && side === 'min') continue;
          if (Math.abs(a[side][axis] - b[side][axis]) > 0.002) continue;
          const overlap = ['x', 'y', 'z'].filter((k) => k !== axis)
            .every((k) => Math.min(a.max[k], b.max[k]) - Math.max(a.min[k], b.min[k]) > 0.001);
          if (overlap) clashes.push(`${a.material}/${b.material} ${axis}=${a[side][axis].toFixed(3)}`);
        }
      }
    }
  }
  assert.deepEqual(clashes, []);
});
