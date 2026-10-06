/*
 * The device's local stores and which one is active (ADR 0007 §3, plan WP A-10). One `ProgressRepo` per store, created
 * on first use and kept, so a store is never open twice (two SQLite connections, or two web transaction states, over
 * one store would not see each other's transactions).
 *
 *   primary        `arabic.db` / web prefix `arabic.`      the device's own store: a guest plays here, and the first
 *                                                          account that signs in claims it
 *   user:<key>     `arabic.<key>.db` / `arabic.<key>.`     the store of a second account on this device
 *
 * Which one the app uses is recorded in the device-level pointer (`activeStorePointer`: a tiny file on native, a
 * localStorage key on web; NOT in a store, because it says which store to open), and read once at start
 * (`restoreActiveStore`). `getRepo()` is synchronous and always answers with the active store's repo, the primary one
 * until `restoreActiveStore` says otherwise. Switching (`activateStore`) writes the pointer FIRST: when it cannot be
 * written the switch does not happen, so a restart never opens another store than the one the learner was using.
 *
 * Who owns a store (`account_owner`) is a fact kept inside the store itself, see `./accountOwner`.
 */
import { activeStorePointer, type ActiveStorePointer } from './activeStorePointer';
import { createAccountRepo, createRepo } from './repo';
import { parseStoreId, PRIMARY_STORE, storeKeyOfId, type StoreId } from './storeKey';
import type { ProgressRepo } from './types';

export { PRIMARY_STORE, storeIdOf, storeKeyOf } from './storeKey';
export type { StoreId } from './storeKey';

/** What the registry needs from the platform; tests replace it (`configureStores`). */
export type StoreDeps = {
  createPrimary(): ProgressRepo;
  createAccount(storeKey: string): ProgressRepo;
  pointer: ActiveStorePointer;
};

const defaultDeps: StoreDeps = {
  createPrimary: () => createRepo(),
  createAccount: (storeKey) => createAccountRepo(storeKey),
  pointer: activeStorePointer,
};

let deps: StoreDeps = defaultDeps;
const repos = new Map<StoreId, ProgressRepo>();
let activeId: StoreId = PRIMARY_STORE;

/** Test seam: forgets every open store and the active one, and swaps the platform pieces (none = the real ones). */
export function configureStores(next: Partial<StoreDeps> = {}): void {
  deps = { ...defaultDeps, ...next };
  repos.clear();
  activeId = PRIMARY_STORE;
}

/** The repo of store `id`, opened on first use. */
export function repoOfStore(id: StoreId): ProgressRepo {
  let repo = repos.get(id);
  if (!repo) {
    const key = storeKeyOfId(id);
    repo = key === null ? deps.createPrimary() : deps.createAccount(key);
    repos.set(id, repo);
  }
  return repo;
}

/** The repo of the active store. */
export function getRepo(): ProgressRepo {
  return repoOfStore(activeId);
}

export function activeStoreId(): StoreId {
  return activeId;
}

/**
 * Reads the pointer and makes that store the active one; the primary store when there is no pointer, it is unreadable,
 * or the store it names cannot be opened. Never throws. Call it before the first `getRepo()` that matters (store `init()`).
 */
export async function restoreActiveStore(): Promise<StoreId> {
  let id: StoreId = PRIMARY_STORE;
  try {
    id = parseStoreId(await deps.pointer.read());
    repoOfStore(id); // opens it now: a store that cannot be opened must not become the active one
  } catch {
    console.warn('[store] the active store could not be opened; using the primary one');
    id = PRIMARY_STORE;
  }
  activeId = id;
  return id;
}

/** Makes `id` the active store: records it in the pointer, then switches. Throws (and changes nothing) when it cannot. */
export async function activateStore(id: StoreId): Promise<void> {
  if (id === activeId) return;
  repoOfStore(id); // opens it (throws when it cannot be) before anything is recorded
  await deps.pointer.write(id);
  activeId = id;
}
