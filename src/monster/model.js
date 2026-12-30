// Загрузка GLB и переключение анимаций.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { detailed } from '../world/detail.js';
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
  let ghost = null; // тёмная копия для силуэта между деревьями
  let ghostMixer = null;
  let current = null;
  let attackTime = 0;
  const actions = {};

  new GLTFLoader().load('./models/monster.glb', (gltf) => {
    gltf.scene.traverse((node) => {
      if (!node.isMesh) return;
      node.frustumCulled = false;
      const material = detailed(node.material);
      node.material = material;
      material.metalness = 0; // без карты окружения металл выглядит чёрным
      material.emissive.set(0xffffff);
      material.emissiveMap = material.map;
      material.emissiveIntensity = 0.12; // чуть различим в темноте
    });
    // Копия делит геометрию с оригиналом, свой только чёрный материал.
    ghost = clone(gltf.scene);
    const black = new THREE.MeshBasicMaterial({ color: 0x010203 });
    ghost.traverse((node) => {
      if (!node.isMesh) return;
      node.material = black;
      node.frustumCulled = false;
    });
    ghost.visible = false;
    scene.add(ghost);
    const idle = gltf.animations.find((c) => c.name === 'Idle');
    ghostMixer = new THREE.AnimationMixer(ghost);
    ghostMixer.clipAction(idle).play();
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
    /** spot — где стоит силуэт (или null), смотрит на игрока. */
    silhouette(spot, y, player, dt) {
      if (!ghost) return;
      ghost.visible = Boolean(spot);
      if (!spot) return;
      ghost.position.set(spot.x, y, spot.z);
      ghost.rotation.y = Math.atan2(player.x - spot.x, player.z - spot.z);
      ghostMixer.update(dt);
    },
    /** Состояние мозга → клип. Темп шага подстраиваем под реальную скорость. */
    update(monster, pos, dt) {
      root.position.set(pos.x, pos.y, pos.z);
      root.rotation.order = 'YXZ';
      root.rotation.y = monster.yaw;
      // Получил по себе: коротко отшатывается. Вреда это не наносит.
      const recoil = monster.stagger > 0 ? Math.min(1, monster.stagger * 2.5) : 0;
      root.rotation.x = -0.2 * recoil;
      root.rotation.z = recoil * 0.07 * Math.sin(monster.stagger * 38); // встряхивает головой и плечами
      if (!mixer) return;
      root.visible = monster.state !== 'away';
      if (!root.visible) return;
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
      mixer.update(recoil ? dt * 0.25 : dt);
    },
  };
}
