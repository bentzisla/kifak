import { safeName, type ReportShots } from './shotsTypes';

type FileSystem = typeof import('expo-file-system');

/**
 * iOS and Android: `documentDirectory/report-shots/<user>/<report id>.jpg` (the app's own data, not the cache the OS may
 * empty while the report waits for a connection). `expo-file-system` is loaded on first use and every entry point catches,
 * so a storage error only loses the screenshot; the report itself is in the store's kv and is sent without it.
 */
function fs(): FileSystem {
  return require('expo-file-system') as FileSystem;
}

function folder(userId: string) {
  const f = fs();
  return new f.Directory(f.Paths.document, 'report-shots', safeName(userId));
}

const fileName = (reportId: string) => `${safeName(reportId)}.jpg`;

export const reportShots: ReportShots = {
  async save(userId, reportId, base64) {
    try {
      const f = fs();
      const dir = folder(userId);
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      const file = new f.File(dir, fileName(reportId));
      file.write(base64, { encoding: 'base64' });
      return true;
    } catch (e) {
      console.warn('[reports] could not keep a screenshot', e instanceof Error ? e.message : String(e));
      return false;
    }
  },
  async load(userId, reportId) {
    try {
      const file = new (fs().File)(folder(userId), fileName(reportId));
      return file.exists ? await file.base64() : null;
    } catch {
      return null;
    }
  },
  async remove(userId, reportIds) {
    for (const id of reportIds) {
      try {
        const file = new (fs().File)(folder(userId), fileName(id));
        if (file.exists) file.delete();
      } catch {
        // already gone
      }
    }
  },
  async prune(userId, keep) {
    try {
      const dir = folder(userId);
      if (!dir.exists) return;
      const wanted = new Set([...keep].map(fileName));
      for (const entry of dir.list()) {
        if (!wanted.has(entry.name)) {
          try {
            entry.delete();
          } catch {
            // gone already, or in use: the next prune tries again
          }
        }
      }
    } catch {
      // an unreadable folder: nothing to prune
    }
  },
};
