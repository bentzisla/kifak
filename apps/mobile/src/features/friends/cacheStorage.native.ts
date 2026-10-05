import { safeUserKey, type CacheStorage } from './cache';

/**
 * iOS and Android: one JSON file per signed-in user in the document directory (`friends-cache-<userId>.json`), through
 * the installed expo-file-system API (`File`, `Paths.document`). The module is loaded on first use and every entry point
 * catches, so a build without it, or a storage error, just means there is no offline copy.
 */
type FileSystem = typeof import('expo-file-system');

const fileOf = (userId: string) => {
  const fs = require('expo-file-system') as FileSystem;
  return new fs.File(fs.Paths.document, `friends-cache-${safeUserKey(userId)}.json`);
};

export const cacheStorage: CacheStorage = {
  async read(userId) {
    try {
      const file = fileOf(userId);
      return file.exists ? await file.text() : null;
    } catch {
      return null;
    }
  },
  async write(userId, text) {
    try {
      fileOf(userId).write(text);
    } catch {
      /* a full disk loses the offline copy, nothing else */
    }
  },
  async remove(userId) {
    try {
      const file = fileOf(userId);
      if (file.exists) file.delete();
    } catch {
      /* nothing to remove */
    }
  },
};
