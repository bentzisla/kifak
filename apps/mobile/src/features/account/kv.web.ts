import type { KeyValueStore } from './authStorage';

/**
 * Web: the tokens live in localStorage (ADR 0007 §1; the web app is the stand-in for iPhone users). The prefix is NOT
 * `arabic.`: the progress repo clears every `arabic.*` key when the learner resets their progress, and that must not
 * sign them out. When storage is unavailable (private window, blocked site data) values live in memory for the page's
 * lifetime, and the learner signs in again next time.
 */
const PREFIX = 'account.';
const memory = new Map<string, string>();

const storage = (): Storage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

export const kv: KeyValueStore = {
  async get(key) {
    const held = memory.get(key);
    if (held !== undefined) return held;
    try {
      return storage()?.getItem(PREFIX + key) ?? null;
    } catch {
      return null;
    }
  },
  async set(key, value) {
    try {
      const s = storage();
      if (!s) throw new Error('no storage');
      s.setItem(PREFIX + key, value);
      memory.delete(key);
    } catch {
      memory.set(key, value);
    }
  },
  async remove(key) {
    memory.delete(key);
    try {
      storage()?.removeItem(PREFIX + key);
    } catch {
      /* nothing to remove */
    }
  },
};
