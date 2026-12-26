// Слоты сохранений: 3 одиночных и 5 для LAN. storage — localStorage или его замена в тестах.
export const SLOT_COUNT = { solo: 3, lan: 5 };
export const SAVE_VERSION = 1;

const key = (mode, index) => `nightfall.save.${mode}.${index}`;

export function createSlots(storage) {
  const check = (mode, index) => Number.isInteger(index) && index >= 0 && index < (SLOT_COUNT[mode] ?? 0);

  /** null — слот пуст; { damaged: true } — прочитать нельзя. */
  function read(mode, index) {
    if (!check(mode, index)) return null;
    try {
      const raw = storage.getItem(key(mode, index));
      if (!raw) return null;
      const save = JSON.parse(raw);
      return save?.version === SAVE_VERSION && save.world && save.info ? save : { damaged: true };
    } catch {
      return { damaged: true };
    }
  }

  return {
    read,
    list: (mode) => Array.from({ length: SLOT_COUNT[mode] }, (_, i) => read(mode, i)),
    write(mode, index, snapshot) {
      if (!check(mode, index)) return false;
      try {
        storage.setItem(key(mode, index), JSON.stringify(snapshot));
        return true;
      } catch {
        return false; // память переполнена или хранилище недоступно
      }
    },
    remove(mode, index) {
      try {
        if (check(mode, index)) storage.removeItem(key(mode, index));
      } catch { /* нечего удалять */ }
    },
  };
}
