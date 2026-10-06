/*
 * Who a local store belongs to (ADR 0007 §3, plan WP A-10): the key `account_owner` in the store's own key/value table.
 * `null` (no row, or an empty one) is a guest store. It lives INSIDE the store so it can never disagree with the data
 * it describes, and `resetAll` (which clears the key/value table) makes the store a guest store again.
 *
 * The rule the whole device follows: a store that has an owner is never merged into another account. A guest store
 * (no owner) is claimed by the first account that signs in, and its events are pushed to that account: that IS the
 * guest-to-account merge.
 *
 * Nothing here logs: an account id is personal data.
 */
import type { ProgressRepo } from './types';

export const ACCOUNT_OWNER_KEY = 'account_owner';

export class StoreOwnedByAnotherAccount extends Error {
  constructor() {
    super('this store belongs to another account');
    this.name = 'StoreOwnedByAnotherAccount';
  }
}

/** The account that owns the store, or null for a guest store. */
export async function getAccountOwner(repo: Pick<ProgressRepo, 'getKv'>): Promise<string | null> {
  const owner = await repo.getKv(ACCOUNT_OWNER_KEY);
  return owner ? owner : null;
}

/**
 * Makes `userId` the owner of the store. A guest store is claimed together with "all events unsynced" in ONE
 * transaction, so the account receives everything the guest did (and a store that carries a cursor from an account
 * that no longer exists starts over). Already the owner: nothing changes. Another account's store: throws
 * `StoreOwnedByAnotherAccount`, and the caller picks another store.
 *
 * `renewDevice`: the learner has just signed in (not an app start with the saved session): the store gets a new device
 * id (and no cursor), because the same log may exist on another phone under the old one, restored from a backup, and the
 * server leaves a device's own events out of its pulls. The one cost is that the next sync pulls the whole log once.
 */
export async function claimStore(repo: ProgressRepo, userId: string, opts: { renewDevice?: boolean } = {}): Promise<void> {
  await repo.transaction(async () => {
    const owner = await getAccountOwner(repo);
    if (owner !== null && owner !== userId) throw new StoreOwnedByAnotherAccount();
    if (owner === null) {
      await repo.markAllUnsynced();
      await repo.setKv(ACCOUNT_OWNER_KEY, userId);
    }
    if (owner === null || opts.renewDevice) await repo.renewDeviceId();
  });
}

/**
 * The store stops belonging to an account but keeps what the learner did (the account was deleted): it is a guest store
 * again, and every event becomes unsynced again, so whichever account claims it next receives the progress. One transaction.
 */
export async function releaseStore(repo: ProgressRepo): Promise<void> {
  await repo.transaction(async () => {
    await repo.markAllUnsynced();
    await repo.setKv(ACCOUNT_OWNER_KEY, '');
  });
}

/** Records the owner without touching sync state (re-establishing it after the store's data was reset). */
export async function setAccountOwner(repo: Pick<ProgressRepo, 'setKv'>, userId: string): Promise<void> {
  await repo.setKv(ACCOUNT_OWNER_KEY, userId);
}
