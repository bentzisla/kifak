/*
 * Test helper (not a test file): a stand-in for `expo-sqlite` backed by node:sqlite, so `repo.native.ts` (Drizzle +
 * the real migrations + the event store + the transaction runner) runs unchanged in vitest.
 * Use it with:
 *   vi.mock('expo-sqlite', async () => (await import('./testing/fakeExpoSqlite')).fakeExpoSqliteModule());
 *   vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));
 * (the second line keeps Drizzle's live-query module, which imports the real expo-sqlite, out of the test).
 *
 * It implements only the part of expo-sqlite's synchronous API that the repo and Drizzle's expo driver call.
 * Each database name opens ONE in-memory database that stays open (like a file), so a test can pre-fill a name
 * and then let `createRepo(name)` migrate it.
 */
import { createRequire } from 'node:module';

// Vite cannot resolve the prefix-only builtin `node:sqlite` with a static import, so load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

type Raw = InstanceType<typeof DatabaseSync>;
type Bind = Parameters<ReturnType<Raw['prepare']>['run']>;

/** expo-sqlite takes bind values either spread or as one array. */
const binds = (params: readonly unknown[]): Bind => (params.length === 1 && Array.isArray(params[0]) ? params[0] : params) as unknown as Bind;
const plain = (row: unknown): Record<string, unknown> => ({ ...(row as Record<string, unknown>) });
const readsRows = (sql: string): boolean => /^\s*(select|with|pragma)\b/i.test(sql);

export class FakeSQLiteDatabase {
  readonly raw: Raw = new DatabaseSync(':memory:');

  execSync(sql: string): void {
    this.raw.exec(sql);
  }

  getAllSync<T>(sql: string, ...params: unknown[]): T[] {
    return this.raw
      .prepare(sql)
      .all(...binds(params))
      .map(plain) as T[];
  }

  runSync(sql: string, ...params: unknown[]): { changes: number; lastInsertRowId: number } {
    const r = this.raw.prepare(sql).run(...binds(params));
    return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
  }

  isInTransactionSync(): boolean {
    return this.raw.isTransaction;
  }

  /** As expo-sqlite does it: BEGIN, the task, COMMIT, or ROLLBACK and rethrow. */
  withTransactionSync(task: () => void): void {
    try {
      this.execSync('BEGIN');
      task();
      this.execSync('COMMIT');
    } catch (e) {
      this.execSync('ROLLBACK');
      throw e;
    }
  }

  closeSync(): void {
    /* the in-memory database stays reachable by name for the rest of the test */
  }

  /** What Drizzle's expo driver calls. */
  prepareSync(sql: string) {
    const statement = this.raw.prepare(sql);
    return {
      finalizeSync: () => undefined,
      executeSync: (params: unknown[]) => {
        if (!readsRows(sql)) {
          const r = statement.run(...binds(params));
          return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid), getAllSync: () => [], getFirstSync: () => null };
        }
        return {
          changes: 0,
          lastInsertRowId: 0,
          getAllSync: () => statement.all(...binds(params)).map(plain),
          getFirstSync: () => {
            const row = statement.get(...binds(params));
            return row ? plain(row) : null;
          },
        };
      },
      executeForRawResultSync: (params: unknown[]) => {
        const rawRows = this.raw.prepare(sql);
        rawRows.setReturnArrays(true);
        return { getAllSync: () => rawRows.all(...binds(params)) };
      },
    };
  }
}

export type FakeExpoSqliteState = {
  /** Every database opened so far, by name. */
  databases: Map<string, FakeSQLiteDatabase>;
  /** `[source name, destination name]` of each `backupDatabaseSync` call. */
  backups: [string, string][];
};

/** One shared registry per test file; read it to pre-fill a database or to see what was backed up. */
export const fakeExpoSqliteState: FakeExpoSqliteState = { databases: new Map(), backups: [] };

export function fakeExpoSqliteModule() {
  const nameOf = (db: FakeSQLiteDatabase): string => [...fakeExpoSqliteState.databases].find(([, d]) => d === db)?.[0] ?? '?';
  return {
    openDatabaseSync(name: string): FakeSQLiteDatabase {
      let db = fakeExpoSqliteState.databases.get(name);
      if (!db) {
        db = new FakeSQLiteDatabase();
        fakeExpoSqliteState.databases.set(name, db);
      }
      return db;
    },
    backupDatabaseSync({ sourceDatabase, destDatabase }: { sourceDatabase: FakeSQLiteDatabase; destDatabase: FakeSQLiteDatabase }): void {
      fakeExpoSqliteState.backups.push([nameOf(sourceDatabase), nameOf(destDatabase)]);
    },
  };
}
