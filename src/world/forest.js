import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUSHES, GRASS, LOGS, ROCKS, TREES, TWIGS } from './plan/forest.js';
import { createRandom } from './plan/random.js';

const CHUNK = 16;

/** Покачивание на ветру в шейдере: не нагружает процессор. */
function swaying(color, strength, time, side = THREE.FrontSide) {
  const material = new THREE.MeshLambertMaterial({ color, side, flatShading: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float phase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9;
       float bend = max(position.y, 0.0) * ${strength.toFixed(4)};
       transformed.x += sin(uTime * 1.3 + phase) * bend;
       transformed.z += cos(uTime * 0.9 + phase) * bend * 0.6;`,
    );
  };
  material.customProgramCacheKey = () => `sway-${strength}`;
  return material;
}

/** Ветка или ствол: цилиндр от точки a в сторону (угол вокруг y, наклон). */
function limb(length, r1, r2, sides, y, yaw = 0, tilt = 0) {
  const g = new THREE.CylinderGeometry(r2, r1, length, sides, 1, true);
  g.translate(0, length / 2, 0);
  g.rotateZ(tilt);
  g.rotateY(yaw);
  g.translate(0, y, 0);
  return g;
}

function woodGeometry(seed, sides, branches) {
  const rnd = createRandom(seed);
  const parts = [limb(6.2, 0.24, 0.05, sides, -0.2)];
  for (let i = 0; i < branches; i++) {
    parts.push(limb(rnd(0.6, 1.7), 0.06, 0.008, 4, rnd(1.6, 5.2), rnd(0, 6.3), rnd(0.9, 1.7)));
  }
  if (branches > 3) {
    for (let i = 0; i < 4; i++) parts.push(limb(0.8, 0.13, 0.02, 4, 0.25, i * 1.6 + rnd(), 1.85)); // корни
  }
  return mergeGeometries(parts);
}

function crownGeometry(layers, sides) {
  const parts = [];
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const cone = new THREE.ConeGeometry(1.5 * (1 - t * 0.7), 1.5, sides, 1, true);
    cone.translate(0, 2.9 + i * (3.6 / layers), 0);
    parts.push(cone);
  }
  return mergeGeometries(parts);
}

function chunks(list) {
  const map = new Map();
  for (const item of list) {
    const cx = (Math.floor(item.x / CHUNK) + 0.5) * CHUNK;
    const cz = (Math.floor(item.z / CHUNK) + 0.5) * CHUNK;
    const key = `${cx}:${cz}`;
    if (!map.has(key)) map.set(key, { cx, cz, items: [] });
    map.get(key).items.push(item);
  }
  return [...map.values()];
}

const dummy = new THREE.Object3D();

function instanced(geometry, material, items, cx, cz, place) {
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  items.forEach((item, i) => {
    dummy.position.set(item.x - cx, item.y, item.z - cz);
    dummy.rotation.set(0, item.rot, 0);
    dummy.scale.setScalar(item.scale ?? 1);
    place?.(dummy, item);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.computeBoundingSphere();
  return mesh;
}

export function createForest() {
  const group = new THREE.Group();
  const time = { value: 0 };
  const bark = new THREE.MeshLambertMaterial({ color: 0x584636, flatShading: true });
  const needles = swaying(0x35583f, 0.012, time, THREE.DoubleSide);
  const leaves = swaying(0x435e34, 0.09, time);
  const blades = swaying(0x697c42, 0.22, time, THREE.DoubleSide);
  const stone = new THREE.MeshLambertMaterial({ color: 0x747a80, flatShading: true });

  // Деревья: вблизи детальные, дальше 24 м упрощённые (LOD).
  const trees = [];
  const near = [woodGeometry(1, 7, 8), woodGeometry(2, 7, 8), woodGeometry(3, 7, 16)];
  const far = [woodGeometry(1, 4, 0), woodGeometry(2, 4, 0), woodGeometry(3, 4, 4)];
  const crowns = [[crownGeometry(5, 9), crownGeometry(2, 5)], [crownGeometry(4, 8), crownGeometry(2, 5)]];
  for (const { cx, cz, items } of chunks(TREES)) {
    const lod = new THREE.LOD();
    lod.position.set(cx, 0, cz);
    [near, far].forEach((woods, level) => {
      const detail = new THREE.Group();
      woods.forEach((wood, variant) => {
        const own = items.filter((t) => t.variant === variant);
        if (!own.length) return;
        const trunk = instanced(wood, bark, own, cx, cz);
        trunk.castShadow = true;
        detail.add(trunk);
        if (crowns[variant]) {
          const crown = instanced(crowns[variant][level], needles, own, cx, cz);
          crown.castShadow = true;
          detail.add(crown);
        }
      });
      lod.addLevel(detail, level * 24, 0.1);
    });
    group.add(lod);
    trees.push(lod);
  }

  // Трава и ветки видны только рядом.
  const small = []; // трава и ветки
  const thinned = { grass: [], bushes: [] }; // их можно проредить
  const blade = new THREE.ConeGeometry(0.035, 0.4, 3, 1, true).translate(0, 0.2, 0);
  const tuft = mergeGeometries([-0.5, 0, 0.5].map((a, i) =>
    blade.clone().rotateZ(a).rotateY(i * 2.1)));
  const twig = new THREE.CylinderGeometry(0.012, 0.03, 0.9, 3).rotateZ(Math.PI / 2);
  for (const [list, geometry, material, place, distance] of [
    [GRASS, tuft, blades, null, 24],
    [TWIGS, twig, bark, (d) => { d.position.y += 0.03; }, 22],
  ]) {
    for (const { cx, cz, items } of chunks(list)) {
      const lod = new THREE.LOD();
      lod.position.set(cx, 0, cz);
      const mesh = instanced(geometry, material, items, cx, cz, place);
      if (list === GRASS) thinned.grass.push({ mesh, total: items.length });
      lod.addLevel(mesh, 0);
      lod.addLevel(new THREE.Object3D(), distance, 0.1);
      group.add(lod);
      small.push(lod);
    }
  }

  const bush = new THREE.IcosahedronGeometry(0.55, 1).scale(1, 0.75, 1).translate(0, 0.3, 0);
  const rock = new THREE.DodecahedronGeometry(0.75, 0).scale(1, 0.7, 1);
  for (const { cx, cz, items } of chunks(BUSHES)) {
    const mesh = instanced(bush, leaves, items, cx, cz);
    mesh.position.set(cx, 0, cz);
    group.add(mesh);
    thinned.bushes.push({ mesh, total: items.length });
  }
  const rocks = instanced(rock, stone, ROCKS, 0, 0, (d, r) => { d.position.y += r.scale * 0.15; });
  rocks.castShadow = rocks.receiveShadow = true;
  group.add(rocks);

  for (const log of LOGS) {
    const geometry = new THREE.CylinderGeometry(log.radius * 0.85, log.radius, log.length, 8);
    geometry.rotateZ(Math.PI / 2);
    if (!log.alongX) geometry.rotateY(Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, bark);
    mesh.position.set(log.x, log.y + log.radius * 0.8, log.z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
  }

  return {
    object: group,
    update: (t) => { time.value = t; },
    /** grass, bushes — доля 0…1; treeDetail — ближе скольких метров деревья подробные. */
    setDetail({ grass, bushes, treeDetail }) {
      for (const lod of small) lod.visible = grass > 0;
      for (const [list, part] of [[thinned.grass, grass], [thinned.bushes, bushes]]) {
        for (const { mesh, total } of list) mesh.count = Math.round(total * part);
      }
      for (const lod of trees) lod.levels[1].distance = treeDetail;
    },
  };
}
