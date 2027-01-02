// Другие игроки: персонаж своего цвета, предмет в руке и луч фонарика.
import * as THREE from 'three';
import { SEATS, toWorld } from '../car/car.js';
import { PLAYER } from '../config.js';
import { heldItem } from '../items/inventory.js';
import { createAvatar } from '../player/avatar.js';
import { fallYaw } from '../player/fall.js';

export function createRemotes(scene) {
  const views = new Map(); // id → { avatar }
  const lights = [];
  let maxLights = 3;

  // Прожекторов ровно столько, сколько товарищей: каждый лишний отнимает FPS.
  // Шейдеры пересобираются только когда кто-то входит или выходит.
  function setLights(count) {
    while (lights.length < count) {
      const light = new THREE.SpotLight(0xfff1d0, 0, 18, 0.42, 0.55, 1.4);
      scene.add(light, light.target);
      lights.push(light);
    }
    while (lights.length > count) {
      const light = lights.pop();
      scene.remove(light, light.target);
    }
  }

  function view(id, color) {
    let v = views.get(id);
    if (!v) {
      v = { avatar: createAvatar(scene, color), swing: null, fall: null };
      views.set(id, v);
    }
    return v;
  }

  return {
    /** Сколько фонариков товарищей освещают мир (зависит от качества). */
    setMaxLights(count) {
      maxLights = count;
    },
    /** Комната закрыта: убираем свет и персонажей. */
    disable() {
      setLights(0);
      this.clear();
    },
    clear() {
      for (const v of views.values()) v.avatar.show(false);
    },
    /** hidden — id игрока, из глаз которого сейчас смотрим. car — сглаженное положение машины. */
    update(session, selfId, car, dt, hidden, poseOf) {
      let lit = 0;
      for (const v of views.values()) v.avatar.show(false);
      const team = [...session.players.values()].filter((p) => p.id !== selfId && p.online);
      setLights(Math.min(team.length, maxLights));
      // Если света меньше, чем друзей, он достаётся ближайшим.
      const mine = session.players.get(selfId)?.body.pos;
      const gap = (p) => (mine ? Math.hypot(p.body.pos.x - mine.x, p.body.pos.z - mine.z) : 0);
      team.sort((a, b) => gap(a) - gap(b));
      for (const p of team) {
        const v = view(p.id, p.color);
        const seat = session.car.state.seats.indexOf(p.id);
        const net = p.desk ? null : poseOf(p.id);
        const pos = seat >= 0 ? toWorld(car, SEATS[seat].x, SEATS[seat].z) : net ?? p.body.pos;
        const yaw = seat >= 0 ? car.yaw : net?.yaw ?? p.look.yaw;
        const speed = net?.speed ?? Math.hypot(p.body.vel.x, p.body.vel.z);
        const held = seat >= 0 || p.desk ? null : heldItem(p.inventory);
        const downed = p.vitals.state !== 'alive';
        // Упавший лежит как лёг: камера вертит только головой.
        if (!downed) v.fall = null;
        else if (v.fall === null) {
          const world = session.world;
          v.fall = fallYaw(pos, yaw, (a, b) => world.between?.(a, b) ?? world.boxes);
        }
        const turn = downed ? Math.atan2(Math.sin(yaw - v.fall), Math.cos(yaw - v.fall)) : 0;
        v.avatar.setColor(p.color);
        v.avatar.show(p.id !== hidden);
        v.avatar.root.position.set(pos.x, pos.y, pos.z);
        v.avatar.root.rotation.y = downed ? v.fall : yaw;
        v.avatar.hold(downed ? null : held?.kind ?? null);
        if (v.swing !== null && p.swing !== v.swing) v.avatar.swing();
        v.swing = p.swing;
        v.avatar.update({
          speed: seat >= 0 || p.desk ? 0 : speed,
          crouching: p.body.crouching,
          seated: seat >= 0 || p.desk,
          downed,
          holding: Boolean(held),
          pitch: net?.pitch ?? p.look.pitch,
          headTurn: Math.max(-1.2, Math.min(1.2, turn)),
        }, dt);
        if (held?.kind === 'torch' && held.on && p.id !== hidden && lit < lights.length) {
          const light = lights[lit];
          lit += 1;
          const pitch = net?.pitch ?? p.look.pitch;
          const dx = -Math.sin(yaw) * Math.cos(pitch);
          const dz = -Math.cos(yaw) * Math.cos(pitch);
          const eye = pos.y + (p.body.crouching ? PLAYER.crouchEye : PLAYER.standEye) - 0.2;
          light.position.set(pos.x + dx * 0.45, eye, pos.z + dz * 0.45);
          light.target.position.set(pos.x + dx * 5, eye + Math.sin(pitch) * 5, pos.z + dz * 5);
          light.intensity = 30 * Math.min(1, 0.35 + held.charge / 30);
        }
      }
      for (let i = lit; i < lights.length; i++) lights[i].intensity = 0;
    },
  };
}
