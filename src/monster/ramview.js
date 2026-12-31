// Баран на экране: GLB со скелетом, позы считает ramgait.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { detailed } from '../world/detail.js';
import { ramPose, stride } from './ramgait.js';

const BONES = ['pelvis', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];

export function createRamView(scene) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.8, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  shadow.position.y = 0.04;
  root.add(shadow);

  const bones = {};
  let rest = 0;
  let phase = 0;
  let time = 0;

  new GLTFLoader().load('./models/ram.glb', (gltf) => {
    gltf.scene.traverse((node) => {
      if (BONES.includes(node.name)) bones[node.name] = node;
      if (!node.isMesh) return;
      node.frustumCulled = false; // кости уводят вершины за исходные границы
      const material = detailed(node.material);
      node.material = material;
      material.emissive.set(0xffffff);
      material.emissiveMap = material.map;
      material.emissiveIntensity = 0.12;
    });
    rest = bones.pelvis?.position.y ?? 0;
    root.add(gltf.scene);
  }, undefined, (error) => console.error('Не удалось загрузить Барана', error));

  return {
    update(ram, pos, dt) {
      root.visible = ram.state !== 'away';
      if (!root.visible) return;
      root.position.set(pos.x, pos.y, pos.z);
      root.rotation.y = ram.yaw;
      time += dt;
      phase = (phase + (ram.speed * dt) / stride(ram.speed)) % 1;
      const pose = ramPose(ram, phase, time);
      for (const name of BONES) {
        const bone = bones[name];
        if (!bone) continue;
        const [x, y, z] = pose.bones[name] ?? [0, 0, 0];
        bone.rotation.set(x, y, z);
      }
      if (bones.pelvis) bones.pelvis.position.y = rest + pose.y;
    },
  };
}
