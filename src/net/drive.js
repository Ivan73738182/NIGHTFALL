// Водитель-гость не ждёт хоста: машина едет на его телефоне сразу, а расхождение
// с хостом мягко исправляется. Без Three.js.

const HISTORY = 45; // тиков: закрывает задержку сети примерно до 0,7 с
const SNAP = 2; // метров: разошлись слишком сильно — берём положение хоста
const PULL = 0.15;

const turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export function createDrivePredictor(car) {
  const history = [];
  const mark = () => ({ x: car.state.x, z: car.state.z, yaw: car.state.yaw });

  return {
    reset() {
      history.length = 0;
    },
    step(dt, input, blockers) {
      car.update(dt, input, blockers);
      history.push(mark());
      if (history.length > HISTORY) history.shift();
    },
    /** host — машина из снимка хоста: это наше прошлое, сравниваем с тем же моментом. */
    reconcile(host) {
      const points = history.length ? history : [mark()];
      let best = points[0];
      let distance = Infinity;
      for (const point of points) {
        const d = Math.hypot(point.x - host.x, point.z - host.z) + Math.abs(turn(point.yaw, host.yaw));
        if (d < distance) {
          best = point;
          distance = d;
        }
      }
      const error = { x: host.x - best.x, z: host.z - best.z, yaw: turn(best.yaw, host.yaw) };
      if (Math.hypot(error.x, error.z) > SNAP) {
        history.length = 0;
        car.sync({ ...car.state, x: host.x, y: host.y, z: host.z, yaw: host.yaw, speed: host.speed, steer: host.steer });
        return;
      }
      for (const point of history) {
        point.x += error.x * PULL;
        point.z += error.z * PULL;
        point.yaw += error.yaw * PULL;
      }
      car.sync({
        ...car.state,
        x: car.state.x + error.x * PULL,
        z: car.state.z + error.z * PULL,
        yaw: car.state.yaw + error.yaw * PULL,
      });
    },
  };
}
