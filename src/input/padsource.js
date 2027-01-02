// Откуда берётся состояние геймпада: в приложении — модуль Gamepad
// (resources/android/java/GamepadPlugin.java), в браузере — Gamepad API.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { androidButton, fromBrowser, withAxisButtons } from './gamepad.js';

export function createPadSource() {
  const native = Capacitor.isNativePlatform();
  const plugin = registerPlugin('Gamepad');
  const buttons = new Set();
  let axes = {};
  let device = null; // { name, hasZ } или null
  let last = '';     // код последней нажатой кнопки — для настроек

  const forget = () => {
    buttons.clear();
    axes = {};
  };
  const connect = (list) => {
    device = list?.[0] ?? null;
    if (!device) forget();
  };

  if (native) {
    plugin.addListener('devices', (e) => connect(e.devices));
    plugin.addListener('key', (e) => {
      const name = androidButton(e.code);
      if (e.down) {
        buttons.add(name);
        last = `${name} (${e.code})`;
      } else buttons.delete(name);
    });
    plugin.addListener('axes', (e) => { axes = e.axes; });
    plugin.devices().then((e) => connect(e.devices)).catch(() => {});
    document.addEventListener('visibilitychange', forget);
  }

  return {
    supported: native || typeof navigator.getGamepads === 'function',
    /** Пока включён VR, кнопки геймпада не должны нажимать что-то в WebView сами. */
    capture(on) {
      if (native) plugin.capture({ on }).catch(() => {});
    },
    get last() { return last; },
    /** { connected, name, hasZ, buttons, axes }. */
    read() {
      if (!native) {
        const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
        if (!pad) return { connected: false, name: '', hasZ: true, buttons: new Set(), axes: {} };
        const state = fromBrowser(pad);
        const [first] = state.buttons;
        if (first) last = first;
        return { connected: true, name: pad.id, hasZ: true, ...state };
      }
      return {
        connected: Boolean(device), name: device?.name ?? '', hasZ: device?.hasZ ?? true,
        ...withAxisButtons({ buttons, axes }),
      };
    },
  };
}
