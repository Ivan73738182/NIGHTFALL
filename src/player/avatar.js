// Персонаж игрока: одна общая модель, четыре материала с разным цветом свечения.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLAYER } from '../config.js';
import { createItemModel, worldMaterial } from '../items/models.js';
import { createBender } from './bend.js';
import { PLAYER_COLORS } from './colors.js';
import { detailed } from '../world/detail.js';
import { mixPose, poseFor, stepPhase } from './pose.js';

const HEIGHT = PLAYER.standHeight;
// Где предмет относительно плеча, чтобы кисть его не закрывала: вперёд, вниз.
const GRIP = {
  torch: [0.14, -0.31], medkit: [0.11, -0.43], wood: [0.14, -0.33], fuel: [0.11, -0.54],
  branch: [0.14, -0.33], planks: [0.14, -0.34], metal: [0.13, -0.34], plastic: [0.13, -0.4],
  cloth: [0.13, -0.36], parts: [0.13, -0.35], battery: [0.13, -0.33],
  club: [0.16, -0.33], pipe: [0.18, -0.33], axe: [0.18, -0.33],
  pistol: [0.13, -0.31], ammo: [0.13, -0.34],
};
const HELD_SCALE = {
  torch: 1.6, medkit: 1.15, wood: 1.15, fuel: 1.05,
  branch: 1.1, planks: 1, metal: 1.2, plastic: 1.3, cloth: 1.15, parts: 1.25, battery: 1.5,
  club: 1.35, pipe: 1.3, axe: 1.3, pistol: 1.4, ammo: 1.3,
}; // чуть крупнее, чтобы было видно
const AIMED = new Set(['torch', 'pistol']);
const HIP = -0.04; // в координатах модели: ступни −0.5, макушка 0.5
const PIVOTS = {
  Torso: [0, HIP, 0],
  Head: [0, 0.285, 0],
  ArmL: [0, 0.245, -0.1],
  ArmR: [0, 0.245, 0.1],
  LegL: [0, HIP, -0.045],
  LegR: [0, HIP, 0.045],
};

// Суставы внутри конечности, снизу вверх (координаты модели).
const JOINTS = {
  LegL: [{ x: 0, y: -0.43, band: 0.018 }, { x: 0, y: -0.27, band: 0.04 }],
  LegR: [{ x: 0, y: -0.43, band: 0.018 }, { x: 0, y: -0.27, band: 0.04 }],
  ArmL: [{ x: 0, y: 0.095, band: 0.035 }],
  ArmR: [{ x: 0, y: 0.095, band: 0.035 }],
};

let loading = null;
const trimmed = new Map(); // имя части → только её вершины из общего буфера

/** У всех частей один общий список вершин: оставляем свои, чтобы не гнуть чужие. */
function trim(name, geometry) {
  if (trimmed.has(name)) return trimmed.get(name);
  const index = geometry.index;
  const map = new Map();
  const next = new Uint32Array(index.count);
  for (let i = 0; i < index.count; i++) {
    const v = index.getX(i);
    if (!map.has(v)) map.set(v, map.size);
    next[i] = map.get(v);
  }
  const arrays = {};
  for (const [key, size] of [['position', 3], ['normal', 3], ['tangent', 4], ['uv', 2]]) {
    const source = geometry.getAttribute(key);
    if (!source) continue;
    const array = new Float32Array(map.size * size);
    const read = ['getX', 'getY', 'getZ', 'getW'];
    for (const [from, to] of map) {
      for (let k = 0; k < size; k++) array[to * size + k] = source[read[k]](from);
    }
    arrays[key] = { array, size };
  }
  const data = { arrays, index: next };
  trimmed.set(name, data);
  return data;
}

/** Своя копия конечности для одного персонажа и функция, которая её сгибает. */
function limb(name, source) {
  const { arrays, index } = trim(name, source);
  const geometry = new THREE.BufferGeometry();
  const out = {};
  for (const [key, { array, size }] of Object.entries(arrays)) {
    const copy = array.slice();
    geometry.setAttribute(key, new THREE.BufferAttribute(copy, size));
    out[`${key}s`] = copy;
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius *= 1.4; // согнутая нога не должна пропадать у края экрана
  const apply = createBender({
    positions: arrays.position.array, normals: arrays.normal?.array, tangents: arrays.tangent?.array,
  }, JOINTS[name]);
  return {
    geometry,
    bend(angles) {
      if (!apply(angles, out)) return;
      for (const key of ['position', 'normal', 'tangent']) {
        const attribute = geometry.getAttribute(key);
        if (attribute) attribute.needsUpdate = true;
      }
    },
  };
}

let shared = null; // исходный материал, уже приведённый к выбранному качеству
const materials = new Map();

function load() {
  loading ??= new Promise((resolve, reject) => {
    new GLTFLoader().load('./models/player.glb', (gltf) => {
      const parts = {};
      gltf.scene.traverse((node) => {
        if (node.isMesh) parts[node.name] = node;
      });
      resolve(parts);
    }, undefined, reject);
  });
  return loading;
}

/**
 * Голубые пиксели исходной текстуры (полосы, глаза, ромб) перекрашиваются в цвет игрока.
 * Чёрная основа не меняется, текстуры общие для всех четырёх материалов.
 */
function materialFor(source, color) {
  if (materials.has(color)) return materials.get(color);
  const material = source.clone();
  material.metalness = 0; // без карты окружения металл выглядит чёрным
  const tint = { value: new THREE.Color(PLAYER_COLORS[color].hex) };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = tint;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTint;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float chroma = diffuseColor.b - diffuseColor.r;
        float accent = smoothstep(0.08, 0.3, chroma / (diffuseColor.b + 0.015))
          * smoothstep(0.012, 0.05, chroma);
        float shine = max(diffuseColor.g, diffuseColor.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, uTint * shine, accent);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += uTint * shine * accent * 0.9;`);
  };
  material.customProgramCacheKey = () => 'player-accent';
  materials.set(color, material);
  return material;
}

export function createAvatar(scene, colorIndex = 0) {
  const root = new THREE.Group(); // позиция — под ногами, yaw 0 — лицом в −Z
  const body = new THREE.Group(); // координаты модели
  body.rotation.y = Math.PI / 2;
  body.scale.setScalar(HEIGHT);
  root.add(body);
  root.visible = false;
  scene.add(root);

  const feet = new THREE.Group(); // ось падения
  const hips = new THREE.Group();
  const upper = new THREE.Group();
  body.add(feet);
  feet.add(hips);
  hips.add(upper);

  const joints = {};
  const meshes = [];
  const limbs = {};
  let pace = 0; // сглаженная скорость: сеть не должна дёргать ноги
  let source = null;
  let color = colorIndex;
  let phase = 0;
  let time = 0;
  let wanted = false;

  load().then((parts) => {
    for (const [name, pivot] of Object.entries(PIVOTS)) {
      const mesh = parts[name].clone(); // геометрия общая
      source ??= (shared ??= detailed(parts[name].material));
      mesh.material = materialFor(source, color);
      mesh.position.set(-pivot[0], -pivot[1], -pivot[2]);
      if (JOINTS[name]) {
        limbs[name] = limb(name, mesh.geometry);
        mesh.geometry = limbs[name].geometry;
      }
      const joint = new THREE.Group();
      joint.add(mesh);
      const leg = name.startsWith('Leg');
      // Координаты суставов — относительно таза.
      joint.position.set(pivot[0], pivot[1] - HIP, pivot[2]);
      (leg ? hips : upper).add(joint);
      joints[name] = joint;
      meshes.push(mesh);
    }
    root.visible = wanted;
  }).catch((error) => console.error('Не удалось загрузить персонажа', error));

  let pitch = 0;
  const holder = new THREE.Group(); // предмет в правой руке
  let held = null;
  let crouch = 0; // 0 стоит, 1 присел
  let lie = 0;
  let turned = 0; // поворот головы лежачего
  let swing = 0; // осталось от взмаха, секунд
  const flash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.06),
    new THREE.MeshBasicMaterial({ color: 0xffd27a }),
  );
  flash.position.set(0, 0.09, -0.2); // у ствола, в координатах модели предмета
  flash.visible = false;

  return {
    root,
    hold(kind) {
      if (kind === held || !joints.ArmR) return;
      held = kind;
      holder.clear();
      if (!kind) return;
      const model = createItemModel(kind, worldMaterial);
      model.rotation.y = -Math.PI / 2; // носом вперёд
      model.scale.setScalar(HELD_SCALE[kind] / HEIGHT);
      if (kind === 'pistol') model.add(flash);
      if (AIMED.has(kind)) {
        // Рука вытянута: вещь прямо в кулаке, нос смотрит туда же, куда игрок.
        holder.position.set(0, -0.3, 0.07);
        if (kind === 'pistol') model.position.set(0.027, -0.027, 0);
      } else holder.position.set(GRIP[kind][0], GRIP[kind][1], 0.1);
      holder.add(model);
      joints.ArmR.add(holder);
    },
    swing() {
      swing = 0.4;
    },
    setColor(next) {
      if (next === color) return;
      color = next;
      for (const mesh of meshes) mesh.material = materialFor(source, color);
    },
    show(on) {
      wanted = on;
      root.visible = on && meshes.length > 0;
    },
    /** state: { speed, crouching, seated, downed, holding, pitch, headTurn } */
    update(state, dt) {
      if (!meshes.length) return;
      time += dt;
      pace += ((state.speed ?? 0) - pace) * (1 - Math.exp(-10 * dt));
      if (pace < 0.05) pace = 0;
      phase = stepPhase(phase, pace, dt);
      const k = 1 - Math.exp(-12 * dt);
      crouch += ((state.crouching && !state.seated && !state.downed ? 1 : 0) - crouch) * k;
      lie += ((state.downed ? 1 : 0) - lie) * k;
      const up = { ...state, speed: pace, downed: false };
      let p = mixPose(poseFor({ ...up, crouching: false }, phase, time), poseFor({ ...up, crouching: true }, phase, time), crouch);
      if (state.seated && !state.downed) p = poseFor(up, phase, time);
      if (lie > 0.001) p = mixPose(p, poseFor({ downed: true }, phase, time), lie);
      // feet стоит на полу; лёжа приподнимаем на толщину спины.
      feet.position.y = 0.12 * p.lie;
      feet.rotation.z = p.lie * (Math.PI / 2);
      hips.position.y = HIP + 0.5 - p.drop;
      upper.rotation.z = -p.lean;
      upper.rotation.y = p.twist;
      turned += ((state.downed ? state.headTurn ?? 0 : 0) - turned) * k;
      // Лёжа поворачивается только голова: немного вбок и чуть приподнимается.
      joints.Head.rotation.y = turned * lie;
      joints.Head.rotation.z = -p.head - Math.max(0, Math.min(0.4, state.pitch ?? 0)) * lie;
      joints.ArmL.rotation.z = p.armL;
      // Взмах: рука взлетает вверх и рубит вперёд.
      swing = Math.max(0, swing - dt);
      const k2 = swing / 0.4;
      const gun = held === 'pistol' && !state.downed;
      // Пистолет и фонарик держат на вытянутой руке, остальным замахиваются.
      flash.visible = gun && swing > 0.32;
      const aiming = AIMED.has(held) && !state.downed;
      pitch += ((state.pitch ?? 0) - pitch) * (1 - Math.exp(-14 * dt));
      if (aiming) {
        // Корпус наклонён — руку поднимаем на столько же, чтобы целиться ровно.
        const level = Math.PI / 2 + pitch + p.lean - (held === 'torch' ? 0.12 : 0);
        joints.ArmR.rotation.z = Math.max(0.35, Math.min(2.75, level)) + (gun ? 0.4 * k2 * k2 : 0);
        holder.rotation.z = pitch + p.lean - joints.ArmR.rotation.z + (gun ? 0.35 * k2 : 0);
      } else {
        joints.ArmR.rotation.z = swing ? 0.35 + 2.1 * k2 * k2 : p.armR;
        holder.rotation.z = swing ? 0 : -p.armR; // предмет держится ровно
      }
      // Вторая рука поддерживает пистолет.
      if (gun && !state.seated) joints.ArmL.rotation.z = joints.ArmR.rotation.z - 0.12;
      joints.ArmL.rotation.y = gun && !state.seated ? -0.42 : 0;
      joints.ArmR.rotation.y = gun ? 0.12 : 0;
      joints.LegL.rotation.z = p.legL;
      joints.LegR.rotation.z = p.legR;
      limbs.LegL?.bend([p.ankleL, -p.kneeL]);
      limbs.LegR?.bend([p.ankleR, -p.kneeR]);
      limbs.ArmL?.bend([gun ? 0.15 : p.elbowL]);
      // Замах и пистолет — прямой рукой, предмет лежит в кисти.
      limbs.ArmR?.bend([gun || swing || held ? 0 : p.elbowR]);
    },
  };
}
