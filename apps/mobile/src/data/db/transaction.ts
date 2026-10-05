/*
 * `ProgressRepo.transaction` for both repos. PURE: no expo imports, so the same code is tested against node:sqlite.
 *
 * Why not expo-sqlite's own helpers? The repo's methods are `async` functions over SYNCHRONOUS queries on one
 * connection, and `fn` is async. `withTransactionSync` takes a sync task; `withExclusiveTransactionAsync` opens a
 * second connection (our queries would not be inside it); `withTransactionAsync` does BEGIN/COMMIT over async native
 * hops, which leaves room for other work to slip in between. Issuing BEGIN IMMEDIATE / COMMIT synchronously around
 * `fn` keeps every query of `fn` on the one connection, inside the transaction.
 */

/** How a storage engine starts, commits and undoes a transaction. All three are synchronous. */
export type TransactionHooks = {
  begin(): void;
  commit(): void;
  rollback(): void;
};

/**
 * Returns `run(fn)`: runs `fn` between `begin` and `commit`, or `rollback` when `fn` throws or rejects (the
 * original error is rethrown). Calls are queued, so two transactions never overlap; a call made from inside `fn`
 * would wait for itself forever, so callers must not nest.
 */
export function createTransactionRunner(hooks: TransactionHooks): <T>(fn: () => Promise<T> | T) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T> | T): Promise<T> => {
    const result = tail.then(async () => {
      hooks.begin();
      try {
        const value = await fn();
        hooks.commit();
        return value;
      } catch (e) {
        try {
          hooks.rollback();
        } catch {
          /* the engine may already have rolled back on its own; the original error is the one to report */
        }
        throw e;
      }
    });
    // The next call waits for this one to finish, however it ends.
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}
