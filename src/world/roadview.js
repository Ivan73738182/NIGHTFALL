// Дороги, мосты и лужи на экране. Формы и рисунок — в ./plan.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { puddleSpots } from './plan/roads.js';
import { bridgeParts, puddleShape, roadStrips } from './plan/roadshape.js';
import { ROAD_STYLES, roadTexture } from './plan/roadtextures.js';
import { surfaceHeight } from './plan/terrain.js';
import { snowy } from './season.js';

const DRY = 0xffffff;
const WET = 0x8d93a0;

function texture({ data, width, height }) {
  const map = new THREE.DataTexture(data, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.anisotropy = 4; // дорога видна под острым углом
  map.needsUpdate = true;
  return map;
}

export function createRoadView() {
  const group = new THREE.Group();
  const surfaces = Object.fromEntries(ROAD_STYLES.map((name) => [name, new THREE.MeshLambertMaterial({
    map: texture(roadTexture(name)), alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })]));

  // Куски полотна склеены по участкам 64 × 64 м: вместо сотни вызовов — несколько.
  const cells = new Map();
  for (const strip of roadStrips()) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(strip.position, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(strip.uv, 2));
    geometry.setIndex(strip.index);
    geometry.computeVertexNormals();
    const style = strip.type === 'asphalt' && strip.broken ? 'asphaltBroken' : strip.type;
    const key = `${style}:${Math.floor(strip.position[0] / 64)}:${Math.floor(strip.position[2] / 64)}`;
    if (!cells.has(key)) cells.set(key, { style, list: [] });
    cells.get(key).list.push(geometry);
  }
  const tiles = [...cells.values()].map(({ style, list }) => {
    const geometry = mergeGeometries(list);
    list.forEach((g) => g.dispose());
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, surfaces[style]);
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  });

  const unit = new THREE.BoxGeometry(1, 1, 1);
  const dummy = new THREE.Object3D();
  dummy.rotation.order = 'YXZ';
  const parts = bridgeParts();
  for (const [list, color] of [[parts.wood, 0x6a5138], [parts.stone, 0x77787c]]) {
    const mesh = new THREE.InstancedMesh(unit, new THREE.MeshLambertMaterial({ color }), list.length);
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.pitch, p.yaw, 0);
      dummy.scale.set(p.w, p.h, p.d);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.computeBoundingSphere();
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Лужи: в сухую погоду маленькие, в дождь разливаются и блестят.
  const spots = puddleSpots();
  const water = new THREE.MeshPhongMaterial({
    color: 0x2c3e4c, specular: 0x8fa8c0, shininess: 90, transparent: true, opacity: 0.45, depthWrite: false,
  });
  const shape = puddleShape();
  const circle = new THREE.BufferGeometry();
  circle.setAttribute('position', new THREE.Float32BufferAttribute(shape.position, 3));
  circle.setIndex(shape.index);
  circle.computeVertexNormals();
  const puddles = new THREE.InstancedMesh(circle, water, spots.length);
  puddles.frustumCulled = false;
  puddles.visible = !snowy(); // зимой всё замёрзло
  group.add(puddles);
  let size = 0;
  function fill(k) {
    size = k;
    spots.forEach((p, i) => {
      dummy.position.set(p.x, surfaceHeight(p.x, p.z) + 0.1, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(p.radius * 0.7 * k, 1, p.radius * 1.3 * k);
      dummy.updateMatrix();
      puddles.setMatrixAt(i, dummy.matrix);
    });
    puddles.instanceMatrix.needsUpdate = true;
  }
  fill(0.6);

  let wetness = 0;
  const dry = new THREE.Color(DRY);
  const wet = new THREE.Color(WET);
  if (snowy()) {
    // Дорогу припорошило: она светлее и от снегопада не темнеет.
    dry.setRGB(2.3, 2.45, 2.7);
    wet.copy(dry);
  }
  return {
    object: group,
    update(dt, weather, eye, far) {
      for (const tile of tiles) {
        const { center, radius } = tile.geometry.boundingSphere;
        tile.visible = Math.hypot(eye.x - center.x, eye.z - center.z) - radius < far;
      }
      const rain = weather === 'rain' || weather === 'storm';
      // Мокнет быстро, сохнет долго.
      wetness = Math.max(0, Math.min(1, wetness + (rain ? dt / 12 : -dt / 60)));
      for (const material of Object.values(surfaces)) material.color.copy(dry).lerp(wet, wetness);
      water.opacity = 0.45 + wetness * 0.3;
      const k = 0.6 + wetness * 0.55;
      if (Math.abs(k - size) > 0.04) fill(k);
    },
  };
}
