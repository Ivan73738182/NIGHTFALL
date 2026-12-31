// Колени, локти и ступни. Нога в модели — один кусок, поэтому сгибаем сами вершины:
// всё ниже сустава поворачивается вокруг него, а рядом с суставом — плавно, без разрыва.
// Чистые числа, без Three.js.

/** Доля поворота: 1 ниже сустава, 0 выше, между ними плавный переход шириной 2·band. */
export function bendWeight(y, joint, band) {
  const t = Math.max(0, Math.min(1, (joint + band - y) / (2 * band)));
  return t * t * (3 - 2 * t);
}

/**
 * positions, normals, tangents — исходные массивы (по 3, 3 и 4 числа на вершину).
 * joints: [{ x, y, band }] — от нижнего сустава к верхнему. Углы — в том же порядке,
 * положительный уводит нижнюю часть вперёд (в сторону +X модели).
 */
export function createBender({ positions, normals, tangents }, joints) {
  const count = positions.length / 3;
  const weights = joints.map(({ y, band }) =>
    Float32Array.from({ length: count }, (_, i) => bendWeight(positions[i * 3 + 1], y, band)));
  const last = joints.map(() => 0);

  /** Пишет согнутую конечность в out. false — углы почти не изменились, писать нечего. */
  return function apply(angles, out) {
    if (angles.every((a, j) => Math.abs(a - last[j]) < 0.008)) return false;
    angles.forEach((a, j) => { last[j] = a; });
    out.positions.set(positions);
    out.normals?.set(normals);
    out.tangents?.set(tangents);
    // Где находятся суставы после уже сделанных поворотов: нижний едет вместе с верхним.
    const pivots = joints.map((joint) => ({ x: joint.x, y: joint.y }));
    for (let j = 0; j < joints.length; j++) {
      const pivot = pivots[j];
      for (let i = 0; i < count; i++) {
        const w = weights[j][i];
        if (w === 0) continue;
        const angle = angles[j] * w;
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        const p = i * 3;
        const dx = out.positions[p] - pivot.x;
        const dy = out.positions[p + 1] - pivot.y;
        out.positions[p] = pivot.x + dx * c - dy * s;
        out.positions[p + 1] = pivot.y + dx * s + dy * c;
        for (const [array, at] of [[out.normals, p], [out.tangents, i * 4]]) {
          if (!array) continue;
          const nx = array[at];
          const ny = array[at + 1];
          array[at] = nx * c - ny * s;
          array[at + 1] = nx * s + ny * c;
        }
      }
    }
    return true;
  };
}
