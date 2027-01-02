// Земля и вода большого мира: куски строятся вокруг камеры и выгружаются, когда остаются далеко.
import * as THREE from 'three';
import { HOUSE } from './plan/building.js';
import { CHUNK, planChunks } from './plan/chunks.js';
import { noise, WATER_LEVEL, ZONES, zoneAt } from './plan/geography.js';
import { roadAt } from './plan/roads.js';
import { siteAt } from './plan/sites.js';
import { distanceToPath, distanceToRoad, groundHeight, underHouse } from './plan/terrain.js';
import { season, snowy } from './season.js';
import { noiseTexture } from './textures.js';

const PER_FRAME = 1; // сколько кусков строить за кадр, чтобы не было рывков
const KEEP = 40; // метров запаса, прежде чем выгружать
const UNDERFOOT = 20; // метров: этот кусок нужен сразу, иначе под ногами дыра
const STICKY = 48; // метров: подробный кусок не огрубляем, пока он не отойдёт подальше
const TILE = 76 / 30; // метров на повтор текстуры
const SKIRT = 1.6; // «юбка» по краю закрывает щели между разной подробностью

const zoneColors = Object.fromEntries(Object.entries(ZONES).map(([key, zone]) => [key, new THREE.Color(zone.color)]));
const PATH = new THREE.Color(0x88715a);
const SHORE = new THREE.Color(0x8a7a5a);
const BED = new THREE.Color(0x3b4236);
// Под полотном земля того же тона: вдали дорога видна, даже если лента чуть утонула.
const ROADS = {
  asphalt: new THREE.Color(0x4c4e52), country: new THREE.Color(0x6a665e),
  dirt: new THREE.Color(0x745c42), trail: new THREE.Color(0x80694c),
};

/** Сезонная краска: снег, свежая или жухлая трава. */
function wash(out, layer) {
  if (layer) out.lerp(SEASON_COLOR.setHex(layer.color), layer.amount);
}
const SEASON_COLOR = new THREE.Color();

/** Цвет земли: зона (с мягкой границей), берег, тропинки и дорога у дома. */
function paint(x, z, height, out) {
  out.setRGB(0, 0, 0);
  for (const [dx, dz] of [[-5, 0], [5, 0], [0, -5], [0, 5]]) out.add(zoneColors[zoneAt(x + dx, z + dz)]);
  out.multiplyScalar(0.25);
  wash(out, season().ground);
  if (Math.abs(x) < 34 && Math.abs(z) < 34) {
    const t = THREE.MathUtils.smoothstep(Math.min(distanceToPath(x, z), distanceToRoad(x, z) - 0.5), 0.5, 1.6);
    out.lerp(PATH, 1 - t);
  } else if (height < WATER_LEVEL + 0.45) {
    out.lerp(height < WATER_LEVEL - 0.25 ? BED : SHORE, THREE.MathUtils.smoothstep(WATER_LEVEL + 0.45 - height, 0, 0.3));
  }
  const { edge, road } = roadAt(x, z);
  if (road && edge < 0.5) out.lerp(ROADS[road.type], THREE.MathUtils.smoothstep(0.5 - edge, 0, 0.7));
  // Вытоптанный двор вокруг зданий.
  const { distance: yard, site } = siteAt(x, z);
  if (yard < 3 && !site.grass) out.lerp(PATH, THREE.MathUtils.smoothstep(3 - yard, 0, 2.5) * 0.8);
  wash(out, season().path && (road && edge < 0.5 || yard < 3 && !site.grass) ? season().path : null);
  // На снегу пятна слабее: иначе он выглядит грязным.
  const grain = snowy() ? 0.12 : 0.34;
  return out.multiplyScalar(0.99 - grain / 2 + noise(x * 1.7, z * 1.7) * grain);
}

function landGeometry(minX, minZ, step) {
  const n = CHUNK / step;
  const row = n + 3; // с запасом в клетку: нормали на стыках кусков совпадают
  const heights = new Float32Array(row * row);
  for (let j = 0; j < row; j++) {
    for (let i = 0; i < row; i++) heights[i + j * row] = groundHeight(minX + (i - 1) * step, minZ + (j - 1) * step);
  }
  const positions = [];
  const normals = [];
  const colors = [];
  const uvs = [];
  const color = new THREE.Color();
  const normal = new THREE.Vector3();
  const vertex = (i, j, drop = 0) => {
    const x = minX + i * step;
    const z = minZ + j * step;
    const at = i + 1 + (j + 1) * row;
    positions.push(x, heights[at] - drop, z);
    normal.set(heights[at - 1] - heights[at + 1], 2 * step, heights[at - row] - heights[at + row]).normalize();
    normals.push(normal.x, normal.y, normal.z);
    paint(x, z, heights[at], color);
    colors.push(color.r, color.g, color.b);
    uvs.push(x / TILE, z / TILE);
    return positions.length / 3 - 1;
  };
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) vertex(i, j);
  }
  const index = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = i + j * (n + 1);
      const c = a + n + 1;
      for (const tri of [[a, c, a + 1], [c, c + 1, a + 1]]) {
        // Вырезаем землю под домом, иначе она перекроет подвал.
        const x = (positions[tri[0] * 3] + positions[tri[1] * 3] + positions[tri[2] * 3]) / 3;
        const z = (positions[tri[0] * 3 + 2] + positions[tri[1] * 3 + 2] + positions[tri[2] * 3 + 2]) / 3;
        if (!(x > HOUSE.minX && x < HOUSE.maxX && z > HOUSE.minZ && z < HOUSE.maxZ)) index.push(...tri);
      }
    }
  }
  // Юбка: четыре края куска.
  for (const [at, top] of [
    [(k) => [k, 0], (k) => k], [(k) => [k, n], (k) => k + n * (n + 1)],
    [(k) => [0, k], (k) => k * (n + 1)], [(k) => [n, k], (k) => n + k * (n + 1)],
  ]) {
    let previous = null;
    for (let k = 0; k <= n; k++) {
      const low = vertex(...at(k), SKIRT);
      // Под домом юбки нет: она свисала бы прямо в подвал.
      const mid = (c) => (positions[top(k - 1) * 3 + c] + positions[top(k) * 3 + c]) / 2;
      if (previous !== null && !underHouse(mid(0), mid(2))) {
        const a = top(k - 1);
        const b = top(k);
        index.push(a, previous, b, b, previous, low, a, b, previous, b, low, previous);
      }
      previous = low;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** Водная гладь только там, где дно ниже уровня воды. null — в куске сухо. */
function waterGeometry(minX, minZ, step) {
  const wet = (x, z) => (Math.max(Math.abs(x), Math.abs(z)) >= 34) && groundHeight(x, z) < WATER_LEVEL - 0.01;
  const positions = [];
  const y = WATER_LEVEL;
  for (let x = minX; x < minX + CHUNK; x += step) {
    for (let z = minZ; z < minZ + CHUNK; z += step) {
      if (!wet(x, z) && !wet(x + step, z) && !wet(x, z + step) && !wet(x + step, z + step)) continue;
      positions.push(
        x, y, z, x, y, z + step, x + step, y, z,
        x + step, y, z, x, y, z + step, x + step, y, z + step,
      );
    }
  }
  if (!positions.length) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createGround() {
  const group = new THREE.Group();
  const map = noiseTexture({ base: 200, spread: 55, seed: 11 });
  const land = new THREE.MeshLambertMaterial({ map, vertexColors: true });
  const water = new THREE.MeshLambertMaterial({
    color: 0x3a6a80, emissive: 0x0a1c28, transparent: true, opacity: 0.8, depthWrite: false,
    ...season().water, // зимой это лёд
  });
  const chunks = new Map();
  let first = true;

  function build({ key, minX, minZ, step }) {
    const meshes = [new THREE.Mesh(landGeometry(minX, minZ, step), land)];
    meshes[0].receiveShadow = true;
    const surface = waterGeometry(minX, minZ, step > 1 ? 4 : 2);
    if (surface) meshes.push(new THREE.Mesh(surface, water));
    drop(key);
    group.add(...meshes);
    chunks.set(key, { meshes, step, minX, minZ });
  }

  function drop(key) {
    const old = chunks.get(key);
    if (!old) return;
    for (const mesh of old.meshes) {
      group.remove(mesh);
      mesh.geometry.dispose();
    }
    chunks.delete(key);
  }

  return {
    object: group,
    /** pos — камера, far — дальность видимости. */
    update(pos, far) {
      let budget = first ? Infinity : PER_FRAME;
      for (const chunk of planChunks(pos.x, pos.z, far + 4)) {
        const have = chunks.get(chunk.key);
        if (have && (have.step === chunk.step || (have.step < chunk.step && chunk.distance < STICKY))) continue;
        const urgent = !have && chunk.distance < UNDERFOOT;
        if (!urgent && budget <= 0) continue;
        if (!urgent) budget -= 1;
        build(chunk);
      }
      first = false;
      for (const [key, c] of chunks) {
        const distance = Math.hypot(
          Math.max(c.minX - pos.x, 0, pos.x - c.minX - CHUNK), Math.max(c.minZ - pos.z, 0, pos.z - c.minZ - CHUNK));
        if (distance > far + KEEP) drop(key);
      }
    },
  };
}
