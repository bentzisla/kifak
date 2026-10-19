import type { ArabicFaceStore } from './arabicFaceCore';

/**
 * Web: one localStorage key. Its name does not start with `arabic.`, so no store's reset takes it. Without storage
 * (private window) the choice lives in memory until the page reloads.
 */
const KEY = 'device.arabic_face';
let memory: string | null = null;

export const arabicFaceStore: ArabicFaceStore = {
  async read() {
    try {
      return globalThis.localStorage?.getItem(KEY) ?? memory;
    } catch {
      return memory;
    }
  },
  async write(face) {
    try {
      if (!globalThis.localStorage) throw new Error('no storage');
      globalThis.localStorage.setItem(KEY, face);
      memory = null;
    } catch {
      memory = face;
    }
  },
};
