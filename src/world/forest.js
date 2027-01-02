// Отрисовка растительности: по одному InstancedMesh на вид растения, которые
// заново наполняются тем, что сейчас видно. Формы и расстановка — в ./flora.
import * as THREE from 'three';
import { BIG, buildModel, KINDS } from './flora/models.js';
import { barkTexture, crownTexture, foliageAtlas } from './flora/textures.js';
import { visiblePlants } from './flora/view.js';
import { plantColor, plantHidden, seasonId } from './season.js';

/** Насколько надо сместиться или повернуться, чтобы перебрать лес заново. */
const MOVE = 2.5;
const TURN = 0.97; // cos 14°
const WIND = { clear: 1, cloudy: 1.5, rain: 2.2, storm: 3.6 };

function texture({ data, width, height }, repeat) {
  const map = new THREE.DataTexture(data, width, height);
  map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  if (repeat) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.needsUpdate = true;
  return map;
}

/** Покачивание на ветру в шейдере: процессор не занят. */
function swaying(material, time, wind) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.uniforms.uWind = wind;
    shader.vertexShader = `attribute float sway;\nuniform float uTime;\nuniform float uWind;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float phase = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9 + position.y * 0.4;
       float bend = sway * uWind * 0.045;
       transformed.x += sin(uTime * 1.3 + phase) * bend;
       transformed.z += cos(uTime * 0.9 + phase) * bend * 0.7;`,
    );
  };
  material.customProgramCacheKey = () => 'flora-sway';
  return material;
}

/** Цвета вершин под сезон. */
function painted(part, id, kind, layer) {
  if (id === 'summer') return part.color;
  const out = [];
  for (let v = 0; v < part.color.length; v += 3) {
    out.push(...plantColor(id, kind, layer, part.color.slice(v, v + 3), part.normal[v + 1]));
  }
  return out;
}

function geometry(part, colors) {
  const g = new THREE.BufferGeometry();
  const set = (name, data, size) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  set('position', part.position, 3);
  set('normal', part.normal, 3);
  set('uv', part.uv, 2);
  // Цвета заданы как на экране, а Three.js считает свет в линейных.
  set('color', colors.map((c) => Math.pow(Math.max(0, c), 2.2)), 3);
  set('sway', part.sway, 1);
  g.setIndex(part.index);
  return g;
}

export function createForest() {
  const group = new THREE.Group();
  const time = { value: 0 };
  const wind = { value: 1 };
  const materials = {
    wood: swaying(new THREE.MeshLambertMaterial({ map: texture(barkTexture(), true), vertexColors: true }), time, wind),
    leaves: swaying(new THREE.MeshLambertMaterial({ map: texture(foliageAtlas()), vertexColors: true, alphaTest: 0.4 }), time, wind),
    solid: swaying(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), time, wind),
    crown: swaying(new THREE.MeshLambertMaterial({ map: texture(crownTexture(), true), vertexColors: true }), time, wind),
  };

  // Геометрии общие для всех экземпляров и строятся один раз.
  const models = new Map();
  for (const kind of KINDS) {
    for (const lod of BIG.has(kind) ? ['near', 'far'] : ['near']) {
      const layers = Object.entries(buildModel(kind, lod === 'far'))
        .filter(([layer, part]) => part.index.length && !plantHidden(seasonId(), kind, layer))
        .map(([layer, part]) => ({ layer, geometry: geometry(part, painted(part, seasonId(), kind, layer)), mesh: null, capacity: 0 }));
      models.set(`${kind}|${lod}`, { shadow: lod === 'near' && BIG.has(kind), layers });
    }
  }

  // Место и оттенок каждого растения считаются один раз.
  const placed = new WeakMap();
  const dummy = new THREE.Object3D();
  function place(item) {
    let own = placed.get(item);
    if (own) return own;
    dummy.position.set(item.x, item.y + (item.kind === 'rock' ? item.scale * 0.05 : 0), item.z);
    dummy.rotation.set(0, item.rot, 0);
    dummy.scale.set(item.scale * (item.long ?? 1), item.scale, item.scale);
    dummy.updateMatrix();
    const noise = Math.abs(Math.sin(item.x * 12.9898 + item.z * 4.1414) * 43758.5453) % 1;
    const light = 0.82 + noise * 0.34;
    // Чуть теплее или холоднее: деревья одного вида не одинаковые.
    const warm = ((noise * 7) % 1 - 0.5) * 0.14;
    own = { matrix: dummy.matrix.clone(), color: new THREE.Color(light + warm, light, light - warm) };
    placed.set(item, own);
    return own;
  }

  function fill(model, items) {
    for (const slot of model.layers) {
      if (items.length > slot.capacity) {
        if (slot.mesh) {
          group.remove(slot.mesh);
          slot.mesh.dispose();
        }
        slot.capacity = Math.ceil(items.length * 1.5) + 8;
        slot.mesh = new THREE.InstancedMesh(slot.geometry, materials[slot.layer], slot.capacity);
        slot.mesh.frustumCulled = false; // отсев уже сделан
        slot.mesh.castShadow = model.shadow;
        group.add(slot.mesh);
      }
      if (!slot.mesh) continue;
      items.forEach((item, i) => {
        const { matrix, color } = place(item);
        slot.mesh.setMatrixAt(i, matrix);
        slot.mesh.setColorAt(i, color);
      });
      slot.mesh.count = items.length;
      slot.mesh.visible = items.length > 0;
      slot.mesh.instanceMatrix.needsUpdate = true;
      if (slot.mesh.instanceColor) slot.mesh.instanceColor.needsUpdate = true;
    }
  }

  let detail = { grass: 1, bushes: 1, treeDetail: 30, plantRange: 34 };
  let last = null;
  const forward = new THREE.Vector3();

  function refresh(camera) {
    const { x, z } = camera.position;
    camera.getWorldDirection(forward);
    const flat = Math.hypot(forward.x, forward.z);
    // Смотрим почти в пол или в небо: направление не годится, берём всё вокруг.
    const dir = flat > 0.35 ? { x: forward.x / flat, z: forward.z / flat } : null;
    const same = last && Math.hypot(x - last.x, z - last.z) < MOVE && camera.far === last.far &&
      (dir && last.dir ? dir.x * last.dir.x + dir.z * last.dir.z > TURN : !dir === !last.dir);
    if (same) return;
    last = { x, z, dir, far: camera.far };
    const half = Math.atan(Math.tan(((camera.fov ?? 70) * Math.PI) / 360) * (camera.aspect ?? 2));
    const shown = visiblePlants({
      eye: { x, z }, dir, cone: Math.cos(Math.min(Math.PI, half + 0.4)), far: camera.far, ...detail,
    });
    for (const [key, model] of models) fill(model, shown.get(key) ?? []);
  }

  return {
    object: group,
    update(t, camera, weather) {
      time.value = t;
      wind.value += ((WIND[weather] ?? 1) - wind.value) * 0.02;
      refresh(camera);
    },
    /** grass, bushes — доля 0…1; treeDetail и plantRange — метры. */
    setDetail({ grass, bushes, treeDetail, plantRange, litter }) {
      detail = { grass, bushes, treeDetail, plantRange, litter };
      last = null;
    },
  };
}
