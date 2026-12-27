// Другие игроки: персонаж своего цвета, предмет в руке и луч фонарика.
import * as THREE from 'three';
import { SEATS, toWorld } from '../car/car.js';
import { PLAYER } from '../config.js';
import { heldItem } from '../items/inventory.js';
import { createAvatar } from '../player/avatar.js';

const LIGHTS = 3;

export function createRemotes(scene) {
  const views = new Map(); // id → { avatar, pos, yaw }
  let lights = [];

  function view(id, color) {
    let v = views.get(id);
    if (!v) {
      v = { avatar: createAvatar(scene, color), pos: null, yaw: 0 };
      views.set(id, v);
    }
    return v;
  }

  return {
    /** Прожекторы добавляются только в игре по сети: в одиночной они не тратят FPS. */
    enable() {
      if (lights.length) return;
      lights = Array.from({ length: LIGHTS }, () => {
        const light = new THREE.SpotLight(0xfff1d0, 0, 18, 0.42, 0.55, 1.4);
        scene.add(light, light.target);
        return light;
      });
    },
    disable() {
      for (const light of lights) scene.remove(light, light.target);
      lights = [];
      this.clear();
    },
    clear() {
      for (const v of views.values()) v.avatar.show(false);
    },
    /** hidden — id игрока, из глаз которого сейчас смотрим. car — сглаженное положение машины. */
    update(session, selfId, car, dt, hidden = null) {
      const k = 1 - Math.exp(-14 * dt);
      let lit = 0;
      for (const v of views.values()) v.avatar.show(false);
      for (const p of session.players.values()) {
        if (p.id === selfId || !p.online) continue;
        const v = view(p.id, p.color);
        const seat = session.car.state.seats.indexOf(p.id);
        const goal = seat >= 0 ? toWorld(car, SEATS[seat].x, SEATS[seat].z) : p.body.pos;
        const yaw = seat >= 0 ? car.yaw : p.look.yaw;
        if (!v.pos || seat >= 0 || Math.hypot(goal.x - v.pos.x, goal.z - v.pos.z) > 3) {
          v.pos = { ...goal };
          v.yaw = yaw;
        } else {
          for (const axis of ['x', 'y', 'z']) v.pos[axis] += (goal[axis] - v.pos[axis]) * k;
          v.yaw += Math.atan2(Math.sin(yaw - v.yaw), Math.cos(yaw - v.yaw)) * k;
        }
        const held = seat >= 0 ? null : heldItem(p.inventory);
        const downed = p.vitals.state !== 'alive';
        v.avatar.setColor(p.color);
        v.avatar.show(p.id !== hidden);
        v.avatar.root.position.set(v.pos.x, v.pos.y, v.pos.z);
        v.avatar.root.rotation.y = v.yaw;
        v.avatar.hold(downed ? null : held?.kind ?? null);
        v.avatar.update({
          speed: seat >= 0 ? 0 : Math.hypot(p.body.vel.x, p.body.vel.z),
          crouching: p.body.crouching,
          seated: seat >= 0,
          downed,
          holding: Boolean(held),
        }, dt);
        if (held?.kind === 'torch' && held.on && p.id !== hidden && lit < lights.length) {
          const light = lights[lit];
          lit += 1;
          const pitch = p.look.pitch;
          const dx = -Math.sin(v.yaw) * Math.cos(pitch);
          const dz = -Math.cos(v.yaw) * Math.cos(pitch);
          const eye = v.pos.y + (p.body.crouching ? PLAYER.crouchEye : PLAYER.standEye) - 0.2;
          light.position.set(v.pos.x + dx * 0.45, eye, v.pos.z + dz * 0.45);
          light.target.position.set(v.pos.x + dx * 5, eye + Math.sin(pitch) * 5, v.pos.z + dz * 5);
          light.intensity = 30 * Math.min(1, 0.35 + held.charge / 30);
        }
      }
      for (let i = lit; i < lights.length; i++) lights[i].intensity = 0;
    },
  };
}
