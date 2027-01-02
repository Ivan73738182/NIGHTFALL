// Здания большого мира на экране: склеенные коробки и скатные крыши.
import * as THREE from 'three';
import { mergedBoxes } from './merge.js';
import { BUILDINGS } from './plan/buildings.js';
import { roofShape } from './plan/roofshape.js';
import { snowy } from './season.js';

export function createBuildingsView(materials, lite = false) {
  const group = new THREE.Group();
  const gable = materials.roof.clone();
  gable.side = THREE.DoubleSide;
  // Зимой снег лежит на скатах, а фронтоны остаются тёмными.
  const winter = snowy();
  const bare = new THREE.Color(0x3c3a42);
  const snow = gable.color.clone();
  if (winter) {
    gable.color.setHex(0xffffff);
    gable.vertexColors = true;
  }
  const views = BUILDINGS.map((building) => {
    const own = new THREE.Group();
    own.add(...mergedBoxes([...building.parts, ...building.furniture.flatMap((f) => f.parts)], materials, lite));
    for (const roof of building.roofs) {
      const shape = roofShape(building, roof);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2));
      geometry.computeVertexNormals();
      if (winter) {
        const { normal } = geometry.attributes;
        const colors = [];
        for (let i = 0; i < normal.count; i++) {
          const c = Math.abs(normal.getY(i)) > 0.35 ? snow : bare;
          colors.push(c.r, c.g, c.b);
        }
        geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      }
      const mesh = new THREE.Mesh(geometry, gable);
      mesh.castShadow = true;
      own.add(mesh);
    }
    group.add(own);
    return { own, building };
  });

  return {
    object: group,
    /** Дальше горизонта зданий не видно: не тратим на них отрисовку. */
    update(eye, far) {
      for (const { own, building } of views) own.visible = Math.hypot(eye.x - building.x, eye.z - building.z) < far + 14;
    },
  };
}
