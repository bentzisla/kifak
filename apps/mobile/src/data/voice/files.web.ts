import type { VoiceFiles } from './filesTypes';

/**
 * Web: the recordings are Blobs in an IndexedDB database of their own (`arabic-voice`, store `files`, key `<dir>/<name>`).
 * Without IndexedDB (node tests, some private windows) `available()` is false and nothing is kept.
 */
const DB = 'arabic-voice';
const STORE = 'files';

function idb(): IDBFactory | undefined {
  try {
    return (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  } catch {
    return undefined;
  }
}

let opened: Promise<IDBDatabase> | undefined;
function open(): Promise<IDBDatabase> {
  opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const factory = idb();
    if (!factory) return reject(new Error('no IndexedDB'));
    const req = factory.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e: unknown) => {
    opened = undefined;
    throw e;
  });
  return opened;
}

async function run<T>(mode: IDBTransactionMode, body: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise<T | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = body(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const keyOf = (dir: string, name: string) => `${dir}/${name}`;
/** The object URL handed out per key, revoked when the key is replaced or deleted. */
const urls = new Map<string, string>();
function revoke(key: string): void {
  const url = urls.get(key);
  if (url) URL.revokeObjectURL(url);
  urls.delete(key);
}

export const voiceFiles: VoiceFiles = {
  available: () => idb() !== undefined,
  async save(dir, name, sourceUri) {
    try {
      const blob = await (await fetch(sourceUri)).blob();
      const key = keyOf(dir, name);
      revoke(key);
      await run('readwrite', (s) => s.put(blob, key));
      return blob.size;
    } catch (e) {
      console.warn('[voice] could not keep the recording', e);
      return null;
    }
  },
  async playableUri(dir, name) {
    try {
      const key = keyOf(dir, name);
      const known = urls.get(key);
      if (known) return known;
      const blob = await run<Blob>('readonly', (s) => s.get(key) as IDBRequest<Blob>);
      if (!blob) return null;
      const url = URL.createObjectURL(blob);
      urls.set(key, url);
      return url;
    } catch {
      return null;
    }
  },
  async remove(dir, names) {
    try {
      for (const name of names) revoke(keyOf(dir, name));
      await run('readwrite', (s) => {
        for (const name of names) s.delete(keyOf(dir, name));
      });
    } catch {
      // already gone
    }
  },
  async clear(dir) {
    if (!idb()) return;
    try {
      for (const key of [...urls.keys()]) if (key.startsWith(`${dir}/`)) revoke(key);
      await run('readwrite', (s) => s.delete(IDBKeyRange.bound(`${dir}/`, `${dir}/￿`)));
    } catch (e) {
      console.warn('[voice] could not delete the recordings', e);
    }
  },
};
