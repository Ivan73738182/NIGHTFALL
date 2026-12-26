# NIGHTFALL

Мобильная 3D horror-игра. Этапы 1–2: передвижение и первая локация (ночной лес и заброшенный дом).

- Three.js + Vite + Capacitor, APK собирается в GitHub Actions.
- `src/player/physics.js` — физика без Three.js, принимает объект-команду (задел под LAN).
- `src/config.js` — скорости, прыжок, чувствительность.
- `src/world/plan/` — планировка леса и дома (данные), `src/world/` — рендер, `src/audio/` — звуки.
- `npm test` — проверки физики.

## Build 004 — монстр

`src/monster/` — поведение (`brain.js`), путь (`nav.js`), зрение и слух (`senses.js`), модель (`model.js`). Настройки в `config.js`. Дом — укрытие.

## Build 005 (часть 1) — дом

- `src/world/plan/building.js` — подвал, два этажа, крыльцо, гараж, двор; `doors.js` — список дверей.
- `src/interact/doors.js` — состояние дверей (готово для синхронизации по LAN).
- `src/home/` — время, погода, электричество, камин, фонарик (`config.js` — все цифры).

## Build 006, этап A

Сутки 24 минуты и небо (`world/sky.js`), здоровье, выносливость и шум (`player/vitals.js`), HUD, приседание переключателем.
