/*
 * The web repo's durable store (audit #30, ARC-01): IndexedDB, whose quota is a share of the disk, instead of
 * localStorage, which stops at about 5 MB (some 1,900 sessions of the event log). PURE apart from `indexedDbBackend`:
 * the repo talks to a `KvBackend`, so the tests run it over an in-memory one.
 */

/** Raw string values by full key (the store's prefix included). */
export interface KvBackend {
  /** Every entry whose key starts with `prefix`. */
  loadAll(prefix: string): Promise<Array<[string, string]>>;
  /** Puts (a string) and deletes (`null`) applied together in one transaction: all of them or none. */
  apply(entries: ReadonlyArray<readonly [string, string | null]>): Promise<void>;
}

const DB_NAME = 'kifak';
const STORE = 'kv';

const done = (req: IDBRequest): Promise<unknown> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

/** The browser's IndexedDB, or undefined where there is none (node, some embedded views). */
export function indexedDbBackend(): KvBackend | undefined {
  const idb = globalThis.indexedDB;
  if (!idb) return undefined;
  let opened: Promise<IDBDatabase> | undefined;
  const db = (): Promise<IDBDatabase> => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = idb.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('IndexedDB open blocked'));
    });
    // Ask the browser not to evict the learner's progress under storage pressure (it may say no; nothing depends on it).
    void globalThis.navigator?.storage?.persist?.().catch(() => undefined);
    return opened;
  };
  return {
    async loadAll(prefix) {
      const store = (await db()).transaction(STORE, 'readonly').objectStore(STORE);
      const range = IDBKeyRange.bound(prefix, `${prefix}￿`);
      const [keys, values] = await Promise.all([done(store.getAllKeys(range)), done(store.getAll(range))]);
      return (keys as IDBValidKey[]).map((k, i) => [String(k), String((values as unknown[])[i])] as [string, string]);
    },
    async apply(entries) {
      const tx = (await db()).transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      for (const [key, value] of entries) {
        if (value === null) store.delete(key);
        else store.put(value, key);
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
      });
    },
  };
}

/** An in-memory backend for tests; `failing` makes every call reject (quota, private mode). */
export function memoryKvBackend(): KvBackend & { data: Map<string, string>; failing: boolean } {
  const data = new Map<string, string>();
  const backend = {
    data,
    failing: false,
    async loadAll(prefix: string) {
      if (backend.failing) throw new Error('backend failing');
      return [...data].filter(([k]) => k.startsWith(prefix));
    },
    async apply(entries: ReadonlyArray<readonly [string, string | null]>) {
      if (backend.failing) throw new Error('backend failing');
      for (const [k, v] of entries) {
        if (v === null) data.delete(k);
        else data.set(k, v);
      }
    },
  };
  return backend;
}
