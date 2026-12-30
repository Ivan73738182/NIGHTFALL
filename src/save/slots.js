// Слоты сохранений: 3 одиночных и 5 для LAN. storage — localStorage или его замена в тестах.
export const SLOT_COUNT = { solo: 3, lan: 5 };
export const SAVE_VERSION = 1;

const key = (mode, index) => `nightfall.save.${mode}.${index}`;
const backup = (mode, index) => `${key(mode, index)}.bak`;

export function createSlots(storage) {
  const check = (mode, index) => Number.isInteger(index) && index >= 0 && index < (SLOT_COUNT[mode] ?? 0);

  /** Разобрать запись; null — пусто или испорчено. */
  function parse(raw) {
    try {
      const save = JSON.parse(raw);
      return save?.version === SAVE_VERSION && save.world && save.info ? save : null;
    } catch {
      return null;
    }
  }

  /**
   * null — слот пуст; { damaged: true } — прочитать нельзя.
   * Если основная запись испорчена, берётся предыдущая копия.
   */
  function read(mode, index) {
    if (!check(mode, index)) return null;
    try {
      const raw = storage.getItem(key(mode, index));
      if (!raw) return null;
      return parse(raw) ?? parse(storage.getItem(backup(mode, index))) ?? { damaged: true };
    } catch {
      return { damaged: true };
    }
  }

  /** Прошлую целую запись откладываем перед тем, как писать поверх неё. */
  function keep(mode, index) {
    try {
      const old = storage.getItem(key(mode, index));
      if (old && parse(old)) storage.setItem(backup(mode, index), old);
    } catch { /* места на копию нет — пишем хотя бы основную */ }
  }

  return {
    read,
    list: (mode) => Array.from({ length: SLOT_COUNT[mode] }, (_, i) => read(mode, i)),
    write(mode, index, snapshot) {
      if (!check(mode, index)) return false;
      keep(mode, index);
      try {
        storage.setItem(key(mode, index), JSON.stringify(snapshot));
        return true;
      } catch {
        return false; // память переполнена или хранилище недоступно
      }
    },
    remove(mode, index) {
      try {
        if (!check(mode, index)) return;
        storage.removeItem(key(mode, index));
        storage.removeItem(backup(mode, index));
      } catch { /* нечего удалять */ }
    },
  };
}
