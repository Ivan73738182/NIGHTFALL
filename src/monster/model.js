// Загрузка GLB и переключение анимаций.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CLIP_SPEED } from './config.js';

export function createMonsterModel(scene) {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  // Тени в игре статичные, поэтому под монстром мягкое пятно.
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  shadow.position.y = 0.04;
  root.add(shadow);

  let mixer = null;
  let current = null;
  let attackTime = 0;
  const actions = {};

  new GLTFLoader().load('./models/monster.glb', (gltf) => {
    gltf.scene.traverse((node) => {
      if (!node.isMesh) return;
      node.frustumCulled = false;
      const material = node.material;
      material.metalness = 0; // без карты окружения металл выглядит чёрным
      material.emissive.set(0xffffff);
      material.emissiveMap = material.map;
      material.emissiveIntensity = 0.12; // чуть различим в темноте
    });
    root.add(gltf.scene);
    mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) actions[clip.name] = mixer.clipAction(clip);
    actions.Attack.setLoop(THREE.LoopOnce).clampWhenFinished = true;
    root.visible = true;
  }, undefined, (error) => console.error('Не удалось загрузить монстра', error));

  function play(name) {
    if (current === actions[name]) return;
    const next = actions[name].reset().setEffectiveWeight(1).play();
    if (current) next.crossFadeFrom(current, 0.25, false);
    current = next;
  }

  return {
    /** Состояние мозга → клип. Темп шага подстраиваем под реальную скорость. */
    update(monster, pos, dt) {
      root.position.set(pos.x, pos.y, pos.z);
      root.rotation.y = monster.yaw;
      if (!mixer) return;
      let name = 'Idle';
      if (monster.state === 'attack') name = 'Attack';
      else if (monster.speed > 1.6) name = 'Run';
      else if (monster.speed > 0.1) name = 'Walk';
      play(name);
      // Две атаки подряд: запускаем клип заново.
      if (name === 'Attack') {
        if (monster.time < attackTime) current.reset().play();
        attackTime = monster.time;
      } else attackTime = 0;
      current.timeScale = CLIP_SPEED[name] ? monster.speed / CLIP_SPEED[name] : 1;
      mixer.update(dt);
    },
  };
}
