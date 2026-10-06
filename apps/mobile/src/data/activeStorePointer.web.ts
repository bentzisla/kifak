import type { ActiveStorePointer } from './activeStorePointerTypes';

/**
 * Web: the device-level pointer to the active store is one localStorage key. Its name does not start with `arabic.`,
 * so no store's reset can take it with it. When storage is unavailable (private window) it lives in memory for the
 * page's lifetime, and the next visit starts on the primary store.
 */
const KEY = 'device.active_store';
let memory: string | null = null;

export const activeStorePointer: ActiveStorePointer = {
  async read() {
    try {
      return globalThis.localStorage?.getItem(KEY) ?? memory;
    } catch {
      return memory;
    }
  },
  async write(value) {
    try {
      if (!globalThis.localStorage) throw new Error('no storage');
      globalThis.localStorage.setItem(KEY, value);
      memory = null;
    } catch {
      memory = value;
    }
  },
};
