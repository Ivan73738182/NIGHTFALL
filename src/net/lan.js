// Мост к Android-модулю Lan (resources/android/java). В браузере игры по Wi-Fi нет.
import { Capacitor, registerPlugin } from '@capacitor/core';

export function createLan() {
  const available = Capacitor.isNativePlatform();
  const plugin = registerPlugin('Lan');
  let handlers = {};
  if (available) {
    plugin.addListener('message', (e) => handlers.message?.(e.peer, e.data));
    plugin.addListener('peer', (e) => handlers.peer?.(e.peer, e.open));
    plugin.addListener('room', (e) => handlers.room?.(e.ip, e.info));
  }
  const quiet = (promise) => promise.catch((error) => console.error(error));
  return {
    available,
    /** { message(peer, data), peer(peer, open), room(ip, info) } */
    on(next) {
      handlers = next;
    },
    host: async (info) => (await plugin.host({ info })).ips,
    addresses: async () => (await plugin.addresses()).ips,
    setInfo: (info) => quiet(plugin.setInfo({ info })),
    discover: () => quiet(plugin.discover()),
    join: (ip) => plugin.join({ ip }),
    stop: () => quiet(plugin.stop()),
    transport: {
      send: (peer, data) => quiet(plugin.send({ peer, data })),
      disconnect: (peer) => quiet(plugin.disconnect({ peer })),
    },
  };
}
