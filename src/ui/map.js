// Карта мира: ты, союзники, дом, машина и найденные тайные места. Ползунок — масштаб.
import { MAP_HOUSES, MAP_ROADS, MAP_SIZE, mapPixels } from '../world/plan/mapdata.js';
import { HALF_SIZE } from '../world/plan/terrain.js';

const ROAD_STYLE = { asphalt: ['#c7ccd4', 3], country: ['#d9cfae', 2.4], dirt: ['#c39a6c', 2], trail: ['#b08a66', 1.2] };
const BASE = 2; // пикселей подложки на метр

/** Подложка рисуется один раз при первом открытии. */
function drawBase() {
  const small = document.createElement('canvas');
  small.width = small.height = MAP_SIZE;
  const pen = small.getContext('2d');
  const image = pen.createImageData(MAP_SIZE, MAP_SIZE);
  image.data.set(mapPixels());
  pen.putImageData(image, 0, 0);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = HALF_SIZE * 2 * BASE;
  const g = canvas.getContext('2d');
  g.drawImage(small, 0, 0, canvas.width, canvas.height);
  const px = (v) => (v + HALF_SIZE) * BASE;
  g.lineCap = g.lineJoin = 'round';
  for (const road of MAP_ROADS) {
    const [color, width] = ROAD_STYLE[road.type] ?? ROAD_STYLE.dirt;
    g.strokeStyle = color;
    g.lineWidth = width * BASE;
    g.beginPath();
    road.points.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](px(x), px(z)));
    g.stroke();
  }
  for (const h of MAP_HOUSES) {
    g.fillStyle = h.home ? '#ffd27a' : '#e4dccb';
    g.strokeStyle = '#1b1e25';
    g.lineWidth = BASE;
    g.fillRect(px(h.x - h.hw), px(h.z - h.hd), h.hw * 2 * BASE, h.hd * 2 * BASE);
    g.strokeRect(px(h.x - h.hw), px(h.z - h.hd), h.hw * 2 * BASE, h.hd * 2 * BASE);
  }
  return canvas;
}

export function createMapUI({ open }) {
  const $ = (s) => document.querySelector(s);
  const panel = $('#map');
  const canvas = $('#map-canvas');
  const zoom = $('#map-zoom');
  const note = $('#map-note');
  let base = null;

  function setOpen(value) {
    panel.hidden = !value;
    if (value) {
      base ??= drawBase();
      open();
    }
  }
  $('#map-close').addEventListener('click', () => setOpen(false));
  panel.addEventListener('click', (e) => e.target === panel && setOpen(false));

  /** view: { me: {x, z, yaw}, allies: [{x, z, color}], car: {x, z}, places: [{x, z, name}] } */
  function draw({ me, allies, car, places }) {
    const size = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    if (!size) return;
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const g = canvas.getContext('2d');
    const span = (HALF_SIZE * 2) / Number(zoom.value); // метров в окне
    const clamp = (v) => Math.max(-HALF_SIZE, Math.min(HALF_SIZE - span, v - span / 2));
    const left = clamp(me.x);
    const top = clamp(me.z);
    g.drawImage(base, (left + HALF_SIZE) * BASE, (top + HALF_SIZE) * BASE, span * BASE, span * BASE, 0, 0, size, size);
    const k = size / span;
    const u = size / 300; // размер значков
    const at = (p) => [(p.x - left) * k, (p.z - top) * k];
    const dot = (p, color, r) => {
      g.beginPath();
      g.arc(...at(p), r * u, 0, Math.PI * 2);
      g.fillStyle = color;
      g.fill();
      g.lineWidth = 1.5 * u;
      g.strokeStyle = '#0b0d12';
      g.stroke();
    };
    const text = (p, words, dy) => {
      let [x, y] = at(p);
      g.font = `700 ${10 * u}px system-ui, sans-serif`;
      // Подпись у края не обрезается.
      const half = g.measureText(words).width / 2 + 3 * u;
      if (x > 0 && x < size) x = Math.max(half, Math.min(size - half, x));
      g.textAlign = 'center';
      g.lineJoin = 'round';
      g.lineWidth = 3 * u;
      g.strokeStyle = 'rgba(8, 10, 14, 0.85)';
      g.strokeText(words, x, y + dy * u);
      g.fillStyle = '#fff';
      g.fillText(words, x, y + dy * u);
    };
    text({ x: 0, z: -12 }, 'Дом', -9);
    for (const p of places) {
      const [x, y] = at(p);
      g.fillStyle = '#0b0d12';
      g.fillRect(x - 5 * u, y - 5 * u, 10 * u, 10 * u);
      g.fillStyle = '#7fe0a0';
      g.fillRect(x - 3 * u, y - 3 * u, 6 * u, 6 * u);
      text(p, p.name, -9);
    }
    dot(car, '#ff8c5a', 4);
    for (const ally of allies) dot(ally, ally.color, 4.5);
    // Стрелка смотрит туда же, куда игрок.
    const [x, y] = at(me);
    g.save();
    g.translate(x, y);
    g.rotate(-me.yaw);
    g.beginPath();
    g.moveTo(0, -11 * u);
    g.lineTo(7 * u, 8 * u);
    g.lineTo(0, 4 * u);
    g.lineTo(-7 * u, 8 * u);
    g.closePath();
    g.fillStyle = '#ffe14d';
    g.strokeStyle = '#0b0d12';
    g.lineWidth = 2 * u;
    g.fill();
    g.stroke();
    g.restore();
    const found = places.length ? `Тайных мест найдено: ${places.length}` : 'Ищи тайные люки в лесу и в домах';
    if (note.textContent !== found) note.textContent = found;
  }

  return { toggle: () => setOpen(panel.hidden), close: () => setOpen(false), isOpen: () => !panel.hidden, draw };
}
