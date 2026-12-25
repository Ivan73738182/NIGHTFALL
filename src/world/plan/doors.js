// Все двери игры. axis — вдоль какой оси стоит стена, swing — в какую сторону открывается.
const swing = (id, axis, fixed, at, dir, extra = {}) =>
  ({ id, kind: 'swing', axis, fixed, at, swing: dir, w: 1.2, h: 2.35, y: 0, ...extra });

export const DOORS = [
  swing('front', 'x', -8.125, 0, -1, { w: 1.4 }),
  swing('back', 'x', -19.875, 0, 1),
  swing('living', 'z', -1.5, -11.5, -1),
  swing('kitchen', 'z', 1.5, -10.5, 1),
  swing('bath', 'z', 1.5, -16.5, 1),
  swing('storage', 'x', -13, 6.2, -1),
  swing('cellar', 'z', 0, -12, 1, { y: -3 }),
  swing('bedroom1', 'z', -1.5, -11.5, -1, { y: 3.2 }),
  swing('bedroom2', 'z', 1.5, -11, 1, { y: 3.2 }),
  swing('bedroom3', 'z', 1.5, -17, 1, { y: 3.2 }),
  swing('garageSide', 'z', 13.9, -11.8, 1),
  { id: 'garageGate', kind: 'slide', axis: 'x', fixed: -9.1, at: 11.25, w: 3.6, h: 2.5, y: 0 },
];

/** Проём под дверь на стене (для построения стен). */
export function opening(id) {
  const d = DOORS.find((door) => door.id === id);
  return { at: d.at, w: d.w, sill: 0, top: d.h };
}
