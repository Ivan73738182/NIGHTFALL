// Как выглядят двери. Угол берём из состояния.
import * as THREE from 'three';
import { BRACEABLE } from '../craft/recipes.js';
import { mergeNamed } from './merge.js';

export function createDoorViews(doors, materials, lite = false) {
  const group = new THREE.Group();
  const add = (list, name, x, y, z, w, h, d) => {
    list.push({ name, geometry: new THREE.BoxGeometry(w, h, d).translate(x, y, z) });
  };
  const views = doors.list.map(({ def }) => {
    const pivot = new THREE.Group();
    const list = [];
    const w = def.w - 0.04;
    if (def.kind === 'slide') {
      pivot.position.set(def.at, def.y, def.fixed);
      for (let i = 0; i < 5; i++) add(list, 'metal', 0, i * 0.5 + 0.25, 0, w, 0.48, 0.08);
    } else {
      // Петля у начала проёма; створка тянется вдоль локальной оси x.
      const hinge = def.at - def.w / 2 + 0.02;
      if (def.axis === 'x') pivot.position.set(hinge, def.y, def.fixed);
      else pivot.position.set(def.fixed, def.y, hinge);
      const material = def.id === 'front' || def.id === 'back' ? 'darkwood' : 'wood';
      add(list, material, w / 2, def.h / 2, 0, w, def.h - 0.03, 0.07);
      for (const [y, h] of [[0.6, 0.8], [1.65, 0.9]]) add(list, 'trim', w / 2, y, 0, w - 0.3, h, 0.085);
      add(list, material, w / 2, 0.6, 0, w - 0.42, 0.68, 0.1);
      add(list, material, w / 2, 1.65, 0, w - 0.42, 0.78, 0.1);
      for (const side of [-1, 1]) add(list, 'metal', w - 0.14, 1.05, side * 0.075, 0.1, 0.05, 0.06);
    }
    // Дверь — один-три меша вместо семи отдельных брусков.
    pivot.add(...mergeNamed(list, materials, lite));
    group.add(pivot);
    // Доски, которыми дверь укрепили: набиты изнутри.
    if (BRACEABLE.includes(def.id)) {
      const planks = [];
      for (const [y, tilt] of [[0.75, 0.16], [1.5, -0.12]]) {
        const geometry = new THREE.BoxGeometry(w + 0.1, 0.16, 0.2).rotateZ(tilt).translate(w / 2, y, 0);
        planks.push({ name: 'wood', geometry });
      }
      const bars = new THREE.Group();
      bars.add(...mergeNamed(planks, materials, lite));
      bars.visible = false;
      pivot.add(bars);
      pivot.userData.bars = bars;
    }
    return pivot;
  });

  function update(eye, braced = {}) {
    doors.list.forEach((door, i) => {
      const { def } = door;
      const { bars } = views[i].userData;
      if (bars) bars.visible = Boolean(braced[def.id]);
      // Далёкие двери не рисуем: их десятки.
      if (eye) {
        const x = def.axis === 'x' ? def.at : def.fixed;
        const z = def.axis === 'x' ? def.fixed : def.at;
        views[i].visible = !def.outer || Math.hypot(eye.x - x, eye.z - z) < (lite ? 32 : 60);
        if (!views[i].visible) return;
      }
      const t = door.progress * door.progress * (3 - 2 * door.progress);
      if (def.kind === 'slide') {
        views[i].position.y = def.y + t * (def.h - 0.12);
        views[i].scale.y = 1 - t * 0.95;
        return;
      }
      const closed = def.axis === 'x' ? 0 : -Math.PI / 2;
      const turn = def.axis === 'x' ? -def.swing : def.swing;
      views[i].rotation.y = closed + turn * t * Math.PI / 2;
    });
  }
  update();
  return { object: group, update };
}
