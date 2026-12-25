# NIGHTFALL

Мобильная 3D horror-игра. Этапы 1–2: передвижение и первая локация (ночной лес и заброшенный дом).

- Three.js + Vite + Capacitor, APK собирается в GitHub Actions.
- `src/player/physics.js` — физика без Three.js, принимает объект-команду (задел под LAN).
- `src/config.js` — скорости, прыжок, чувствительность.
- `src/world/plan/` — планировка леса и дома (данные), `src/world/` — рендер, `src/audio/` — звуки.
- `npm test` — проверки физики.

## Build 004 — монстр

`src/monster/` — поведение (`brain.js`), путь (`nav.js`), зрение и слух (`senses.js`), модель (`model.js`). Настройки в `config.js`. Дом — укрытие.
