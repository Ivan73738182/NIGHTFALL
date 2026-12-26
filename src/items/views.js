// Лежащие в мире предметы и фонарики на зарядной станции.
import * as THREE from 'three';
import { SPOTS } from '../home/config.js';
import { createItemModel, worldMaterial } from './models.js';

export function createItemViews(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const views = new Map();
  const seen = new Set();

  function place(id, kind, x, y, z, yaw) {
    let view = views.get(id);
    if (!view) {
      view = createItemModel(kind, worldMaterial);
      views.set(id, view);
      group.add(view);
    }
    view.position.set(x, y, z);
    view.rotation.y = yaw;
    seen.add(id);
  }

  return function sync(dropped, docked) {
    seen.clear();
    for (const { item, pos, yaw = 0 } of dropped) place(item.id, item.kind, pos.x, pos.y, pos.z, yaw);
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
