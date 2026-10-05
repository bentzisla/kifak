import { safeUserKey, type CacheStorage } from './cache';

/**
 * Web: `localStorage` key `friends.cache.<userId>`. The prefix is not `arabic.`: the progress repo clears every
 * `arabic.*` key when the learner resets their progress, and the friends of an account are not part of that. When
 * storage is unavailable (a private window, blocked site data) the copy lives in memory for the page's lifetime.
 */
const PREFIX = 'friends.cache.';
const memory = new Map<string, string>();

const storage = (): Storage | undefined => {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
};

export const cacheStorage: CacheStorage = {
  async read(userId) {
    const key = safeUserKey(userId);
    const held = memory.get(key);
    if (held !== undefined) return held;
    try {
      return storage()?.getItem(PREFIX + key) ?? null;
    } catch {
      return null;
    }
  },
  async write(userId, text) {
    const key = safeUserKey(userId);
    try {
      const s = storage();
      if (!s) throw new Error('no storage');
      s.setItem(PREFIX + key, text);
      memory.delete(key);
    } catch {
      memory.set(key, text);
    }
  },
  async remove(userId) {
    const key = safeUserKey(userId);
    memory.delete(key);
    try {
      storage()?.removeItem(PREFIX + key);
    } catch {
      /* nothing to remove */
    }
  },
};
