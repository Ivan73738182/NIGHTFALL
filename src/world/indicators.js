// Живые индикаторы: заряд на аккумуляторах в подвале и огоньки зарядной станции.
import * as THREE from 'three';
import { SPOTS } from '../home/config.js';
import { PC_BATTERY, pcBars } from './plan/cameras.js';

export function createIndicators() {
  const group = new THREE.Group();
  const basic = (color) => new THREE.MeshBasicMaterial({ color });
  const mats = {
    green: basic(0x3ddc7a), yellow: basic(0xe8c84a), orange: basic(0xff9a2e),
    red: basic(0xe0413c), off: basic(0x1b2420),
  };
  const add = (geometry, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, mats.off);
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };

  // По пять делений на каждом из трёх аккумуляторов.
  const segment = new THREE.BoxGeometry(0.012, 0.12, 0.06);
  const banks = [-12.4, -11.2, -10].map((z) =>
    Array.from({ length: 5 }, (_, i) => add(segment, -7.074, -1.98, z + 0.16 - i * 0.08)));

  // Огонёк у каждого из четырёх мест зарядной станции (там же, где лежат фонарики).
  const led = new THREE.BoxGeometry(0.03, 0.02, 0.03);
  const leds = [0, 1, 2, 3].map((i) => add(led, SPOTS.charger.x, 0.98, SPOTS.charger.z - 0.22 + i * 0.13));

  // Полосы на аккумуляторе компьютера: без цифр.
  const strip = new THREE.BoxGeometry(0.3, 0.072, 0.01);
  const pc = Array.from({ length: PC_BATTERY.bars }, (_, i) =>
    add(strip, PC_BATTERY.x, PC_BATTERY.y + 0.14 + i * 0.116, PC_BATTERY.z - 0.182));

  return {
    object: group,
    update(t, home) {
      const d = home.data;
      const lit = Math.ceil(d.battery / 20);
      const tone = d.battery > 40 ? mats.green : d.battery > 20 ? mats.yellow : mats.red;
      const blink = Math.sin(t * 5) > 0;
      for (const bank of banks) {
        bank.forEach((mesh, i) => {
          if (d.outage > 0) mesh.material = i === 0 && blink ? mats.red : mats.off;
          else mesh.material = i < lit ? tone : mats.off;
        });
      }
      const full = pcBars(d.pcBattery);
      const color = full > 2 ? mats.green : full > 1 ? mats.yellow : mats.red;
      pc.forEach((mesh, i) => {
        // Разряжен совсем — мигает нижняя полоса.
        mesh.material = d.pcDead ? (i === 0 && blink ? mats.red : mats.off) : i < full ? color : mats.off;
      });
      leds.forEach((mesh, i) => {
        const torch = d.docked[i];
        if (!torch) mesh.material = mats.off;
        else if (!home.powered()) mesh.material = mats.red;
        else mesh.material = torch.charge >= 100 ? mats.green : mats.orange;
      });
    },
  };
}
