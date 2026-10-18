import type { VoiceFiles } from './filesTypes';

type FileSystem = typeof import('expo-file-system');

/**
 * iOS and Android: `documentDirectory/voice/<store dir>/<name>` (the app's own data, not the cache the OS may empty).
 * `expo-file-system` is loaded on first use and every entry point catches, so a storage error only loses a recording.
 */
function fs(): FileSystem {
  return require('expo-file-system') as FileSystem;
}

function folder(dir: string) {
  const f = fs();
  return new f.Directory(f.Paths.document, 'voice', dir);
}

export const voiceFiles: VoiceFiles = {
  available: () => true,
  async save(dir, name, sourceUri) {
    try {
      const f = fs();
      const target = folder(dir);
      if (!target.exists) target.create({ intermediates: true, idempotent: true });
      const dest = new f.File(target, name);
      if (dest.exists) dest.delete();
      new f.File(sourceUri).copy(dest);
      return dest.size ?? 0;
    } catch (e) {
      console.warn('[voice] could not keep the recording', e);
      return null;
    }
  },
  async playableUri(dir, name) {
    try {
      const file = new (fs().File)(folder(dir), name);
      return file.exists ? file.uri : null;
    } catch {
      return null;
    }
  },
  async remove(dir, names) {
    for (const name of names) {
      try {
        const file = new (fs().File)(folder(dir), name);
        if (file.exists) file.delete();
      } catch {
        // already gone
      }
    }
  },
  async clear(dir) {
    try {
      const target = folder(dir);
      if (target.exists) target.delete();
    } catch (e) {
      console.warn('[voice] could not delete the recordings', e);
    }
  },
};
