// Лежащие в мире предметы и фонарики на зарядной станции.
import * as THREE from 'three';
import { SPOTS } from '../home/config.js';
import { createItemModel, worldMaterial } from './models.js';

const NEAR = 30; // метров

export function createItemViews(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const views = new Map();
  const seen = new Set();

  function place(id, kind, x, y, z, yaw) {
    const key = `${id}:${kind}`; // после загрузки номер может достаться другой вещи
    let view = views.get(key);
    if (!view) {
      view = createItemModel(kind, worldMaterial);
      views.set(key, view);
      group.add(view);
    }
    view.position.set(x, y, z);
    view.rotation.y = yaw;
    seen.add(key);
  }

  return function sync(dropped, docked, eye) {
    seen.clear();
    for (const { item, pos, yaw = 0 } of dropped) {
      // Вещей по миру много: рисуем только те, что рядом.
      if (Math.hypot(pos.x - eye.x, pos.z - eye.z) < NEAR) place(item.id, item.kind, pos.x, pos.y, pos.z, yaw);
    }
    docked.forEach((item, i) => {
      place(item.id, item.kind, SPOTS.charger.x + (i % 2 ? 0.09 : -0.09), 0.97,
        SPOTS.charger.z - 0.22 + i * 0.13, Math.PI / 2);
    });
    for (const [id, view] of views) {
      if (seen.has(id)) continue;
      group.remove(view); // геометрии общие — освобождать нечего
      views.delete(id);
    }
  };
}
