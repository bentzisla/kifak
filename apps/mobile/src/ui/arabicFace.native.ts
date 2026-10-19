import type { ArabicFaceStore } from './arabicFaceCore';

type FileSystem = typeof import('expo-file-system');

/**
 * iOS and Android: a tiny file, `documentDirectory/arabic_face`, like the active-store pointer
 * (`data/activeStorePointer.native.ts`). Unreadable counts as "nothing written" (the default face).
 */
const NAME = 'arabic_face';

export const arabicFaceStore: ArabicFaceStore = {
  async read() {
    try {
      const fs = require('expo-file-system') as FileSystem;
      const file = new fs.File(fs.Paths.document, NAME);
      return file.exists ? (await file.text()).trim() : null;
    } catch {
      return null;
    }
  },
  async write(face) {
    const fs = require('expo-file-system') as FileSystem;
    const file = new fs.File(fs.Paths.document, NAME);
    file.write(face);
  },
};
