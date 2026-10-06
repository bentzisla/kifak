import type { ActiveStorePointer } from './activeStorePointerTypes';

type FileSystem = typeof import('expo-file-system');

/**
 * iOS and Android: the device-level pointer to the active store is a tiny file, `documentDirectory/active_store`
 * (secure storage is for secrets, and the SQLite databases it points to live in the same app data). Written to a
 * temporary file and moved into place, so a crash leaves either the old or the new value; anything unreadable counts
 * as "no pointer", which is the primary store. `expo-file-system` is loaded on first use, so a build without it falls
 * back to the primary store instead of failing at startup.
 */
const NAME = 'active_store';
const TEMP = 'active_store.tmp';

export const activeStorePointer: ActiveStorePointer = {
  async read() {
    try {
      const fs = require('expo-file-system') as FileSystem;
      const file = new fs.File(fs.Paths.document, NAME);
      return file.exists ? (await file.text()).trim() : null;
    } catch {
      return null;
    }
  },
  async write(value) {
    const fs = require('expo-file-system') as FileSystem;
    const temp = new fs.File(fs.Paths.document, TEMP);
    const target = new fs.File(fs.Paths.document, NAME);
    if (temp.exists) temp.delete();
    temp.write(value);
    await temp.move(target, { overwrite: true });
  },
};
