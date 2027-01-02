// Интерфейс в очках. Обычные кнопки на экране не видны каждому глазу по отдельности,
// поэтому то же самое рисуется на полотне перед камерой. Данные берутся из тех же
// элементов, что и на телефоне: отдельных игровых систем нет.
import * as THREE from 'three';
import { planePoint } from './stereo.js';

export const PLANE = { w: 1.7, h: 1.2, distance: 1.4 };
const W = 1024;
const H = Math.round((W * PLANE.h) / PLANE.w);

const shown = (el) => Boolean(el) && !el.hidden && !el.closest('[hidden]');
const textOf = (doc, id) => {
  const el = doc.querySelector(id);
  return shown(el) ? el.textContent.replace(/\s+/g, ' ').trim() : '';
};
const level = (doc, id) => Number(/scaleX\(([\d.]+)\)/.exec(doc.querySelector(id)?.style.transform ?? '')?.[1] ?? 1);

/** Что сейчас показано на обычном экране. view: { fov, aspect } — для меток друзей. */
export function readHud(doc, view) {
  const hud = doc.querySelector('#hud');
  const desk = doc.querySelector('#cctv');
  const toast = doc.querySelector('#toast');
  const down = doc.querySelector('#downed');
  return {
    status: textOf(doc, '#status'),
    toast: toast?.classList.contains('show') ? toast.textContent : '',
    prompt: textOf(doc, '#btn-use'),
    ammo: textOf(doc, '#ammo'),
    noise: textOf(doc, '#noise'),
    bars: ['#bar-health', '#bar-stamina', '#bar-torch'].map((id) => Math.round(level(doc, id) * 50) / 50),
    team: [...doc.querySelectorAll('#team li')].map((li) => ({ text: li.textContent, color: li.style.getPropertyValue('--tint') })),
    quick: [...doc.querySelectorAll('#quick .slot[data-quick]')].map((slot) => ({
      text: slot.getAttribute('aria-label') === 'Пустой слот' ? '' : slot.getAttribute('aria-label') ?? '',
      on: slot.classList.contains('selected'),
    })),
    dash: shown(doc.querySelector('#dash'))
      ? `${textOf(doc, '#dash-speed')} км/ч · бензин ${Math.round(level(doc, '#bar-fuel') * 100)}%` : '',
    cctv: shown(desk) ? {
      name: textOf(doc, '#cctv-name'), mode: textOf(doc, '#cctv-mode'), time: textOf(doc, '#cctv-time'),
      lost: desk.classList.contains('nosignal'), charge: doc.querySelectorAll('#cctv-battery i.on').length,
    } : null,
    down: shown(down) ? [textOf(doc, '#downed-title'), textOf(doc, '#downed-time')] : null,
    hurt: Boolean(hud?.classList.contains('hurt')),
    marks: [...doc.querySelectorAll('#marks .mark')].map((mark) => {
      const at = planePoint(parseFloat(mark.style.left) / 100, parseFloat(mark.style.top) / 100,
        view.fov, view.aspect, PLANE, PLANE.distance);
      return {
        x: Math.round(at.x * 100) / 100, y: Math.round(at.y * 100) / 100,
        color: mark.style.getPropertyValue('--tint'),
        text: `${mark.querySelector('b')?.textContent ?? ''} ${mark.querySelector('span')?.textContent ?? ''}`,
      };
    }),
  };
}

function draw(g, model) {
  g.clearRect(0, 0, W, H);
  g.textBaseline = 'middle';
  g.shadowColor = 'rgba(0, 0, 0, 0.9)';
  g.shadowBlur = 6;
  const text = (value, x, y, size, color = '#eef2fb', align = 'center') => {
    g.font = `600 ${size}px system-ui, sans-serif`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(value, x, y, W - 60);
  };
  const plate = (x, y, w, h, color = 'rgba(6, 9, 15, 0.72)') => {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
  };

  if (model.menu) {
    const { title, items } = model.menu;
    plate(150, 60, W - 300, H - 120, 'rgba(6, 9, 15, 0.9)');
    text(title || 'NIGHTFALL', W / 2, 110, 40);
    const rows = 9;
    const current = Math.max(0, items.findIndex((i) => i.on));
    const first = Math.max(0, Math.min(items.length - rows, current - 4));
    items.slice(first, first + rows).forEach((item, i) => {
      const y = 170 + i * 50;
      if (item.on) plate(180, y - 23, W - 360, 46, 'rgba(160, 36, 42, 0.85)');
      text(item.text, W / 2, y, 27, item.on ? '#ffffff' : '#c3cde0');
    });
    if (first > 0) text('▲', W - 190, 170, 22, '#8d9bb4');
    if (first + rows < items.length) text('▼', W - 190, 570, 22, '#8d9bb4');
    text('крестовина — выбор · A — нажать · B — назад', W / 2, H - 40, 20, '#8d9bb4');
    return;
  }
  if (model.message) {
    plate(140, H / 2 - 90, W - 280, 180, 'rgba(6, 9, 15, 0.92)');
    text(model.message[0], W / 2, H / 2 - 30, 46, '#ff8a80');
    text(model.message[1], W / 2, H / 2 + 40, 26);
    return;
  }

  if (model.hurt) {
    g.strokeStyle = 'rgba(190, 30, 36, 0.75)';
    g.lineWidth = 36;
    g.strokeRect(0, 0, W, H);
  }
  if (model.cctv) {
    const c = model.cctv;
    text(c.name, W / 2, 60, 30);
    text(`${c.mode} · ${c.time} · заряд ${'▮'.repeat(c.charge)}${'▯'.repeat(5 - c.charge)}`, W / 2, 100, 24, '#b9f2c4');
    if (c.lost) text('НЕТ СИГНАЛА', W / 2, H / 2, 60, '#ff8a80');
    text('крестовина — камеры · X — встать', W / 2, H - 50, 22, '#c3cde0');
  } else {
    // Прицел.
    g.beginPath();
    g.arc(W / 2, H / 2, 4, 0, Math.PI * 2);
    g.fillStyle = 'rgba(255, 255, 255, 0.85)';
    g.fill();
    text(model.status, W / 2, 46, 24, '#c3cde0');
    const names = ['Здоровье', 'Силы', 'Фонарик'];
    const colors = ['#e2565c', '#e8d27a', '#8ec5ff'];
    model.bars.forEach((value, i) => {
      const y = H - 130 + i * 36;
      text(names[i], 70, y, 20, '#c3cde0', 'left');
      plate(190, y - 6, 220, 12, 'rgba(255, 255, 255, 0.18)');
      plate(190, y - 6, 220 * value, 12, colors[i]);
    });
    text(model.noise, 70, H - 170, 20, '#8d9bb4', 'left');
    model.quick.forEach((slot, i) => {
      const x = W - 400 + i * 120;
      plate(x, H - 88, 110, 44, slot.on ? 'rgba(160, 36, 42, 0.85)' : 'rgba(6, 9, 15, 0.6)');
      text(slot.text.slice(0, 10) || `${i + 1}`, x + 55, H - 66, 17);
    });
    if (model.ammo) text(model.ammo, W - 70, H - 125, 40, '#ffffff', 'right');
    if (model.dash) text(model.dash, W / 2, H - 150, 28);
  }
  if (model.down) {
    text(model.down[0], W / 2, H / 2 - 90, 40, '#ff8a80');
    text(model.down[1], W / 2, H / 2 - 40, 30);
  }
  if (model.prompt) text(model.prompt, W / 2, H / 2 + 110, 30);
  if (model.toast) text(model.toast, W / 2, 130, 28, '#ffd9a0');
  model.team.forEach((row, i) => text(row.text, W - 60, 90 + i * 32, 22, row.color, 'right'));
  for (const mark of model.marks) {
    g.beginPath();
    g.arc(mark.x * W, mark.y * H, 9, 0, Math.PI * 2);
    g.fillStyle = mark.color;
    g.fill();
    text(mark.text, mark.x * W, mark.y * H + 28, 20, mark.color);
  }
}

export function createVrHud(camera) {
  let mesh = null;
  let texture = null;
  let g = null;
  let key = '';

  function build() {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    g = canvas.getContext('2d');
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
    });
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(PLANE.w, PLANE.h), material);
    mesh.position.set(0, 0, -PLANE.distance);
    mesh.renderOrder = 999;
    mesh.frustumCulled = false;
    camera.add(mesh);
  }

  return {
    /** Перерисовывает только когда что-то изменилось. */
    show(model) {
      if (!mesh) build();
      mesh.visible = true;
      const next = JSON.stringify(model);
      if (next === key) return;
      key = next;
      draw(g, model);
      texture.needsUpdate = true;
    },
    hide() {
      if (mesh) mesh.visible = false;
    },
  };
}
