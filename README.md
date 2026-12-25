# NIGHTFALL

Мобильная 3D horror-игра. Этап 1: передвижение игрока.

- Three.js + Vite + Capacitor, APK собирается в GitHub Actions.
- `src/player/physics.js` — физика без Three.js, принимает объект-команду (задел под LAN).
- `src/config.js` — скорости, прыжок, чувствительность.
- `src/world/level.js` — тестовая комната.
- `npm test` — проверки физики.
