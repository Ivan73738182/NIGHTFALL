// Как звук из точки мира доходит до ушей: расстояние и стены. Без WebAudio.
import { muffle } from '../monster/senses.js';

const OPEN = 18000; // Гц: преград нет, фильтр ничего не режет
const EAR = 1.6;    // высота уха над полом

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * listener — уши (точка камеры), source — источник, boxes — стены и закрытые двери между ними.
 * gain — громкость, cutoff — срез фильтра (за стеной глуше), distance — метры.
 */
export function acoustics(listener, source, boxes = []) {
  const y = source.y ?? listener.y - EAR;
  const distance = Math.hypot(source.x - listener.x, y - listener.y, source.z - listener.z);
  // muffle считает от ног источника к ногам слушателя.
  const through = boxes.length
    ? muffle({ x: source.x, y, z: source.z }, { x: listener.x, y: listener.y - EAR, z: listener.z }, boxes) : 1;
  return {
    gain: clamp(7 / (distance + 4), 0, 1) * through,
    cutoff: through >= 1 ? OPEN : Math.round(350 + 4500 * through),
    through,
    distance,
  };
}
