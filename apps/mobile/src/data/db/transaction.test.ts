import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { createTransactionRunner } from './transaction';

// Vite cannot resolve the prefix-only builtin `node:sqlite` with a static import, so load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

function sqliteRunner() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('CREATE TABLE t (n INTEGER)');
  const run = createTransactionRunner({
    begin: () => raw.exec('BEGIN IMMEDIATE'),
    commit: () => raw.exec('COMMIT'),
    rollback: () => raw.exec('ROLLBACK'),
  });
  const count = () => (raw.prepare('SELECT count(*) AS n FROM t').get() as { n: number }).n;
  return { raw, run, count };
}

describe('createTransactionRunner', () => {
  it('calls begin, fn, commit in order and returns what fn returns (also when fn is sync)', async () => {
    const calls: string[] = [];
    const run = createTransactionRunner({ begin: () => calls.push('begin'), commit: () => calls.push('commit'), rollback: () => calls.push('rollback') });

    expect(await run(async () => (calls.push('fn'), 1))).toBe(1);
    expect(await run(() => (calls.push('sync fn'), 'two'))).toBe('two');
    expect(calls).toEqual(['begin', 'fn', 'commit', 'begin', 'sync fn', 'commit']);
  });

  it('rolls back and rethrows the original error when fn rejects', async () => {
    const calls: string[] = [];
    const run = createTransactionRunner({ begin: () => calls.push('begin'), commit: () => calls.push('commit'), rollback: () => calls.push('rollback') });
    const error = new Error('original');

    await expect(run(async () => Promise.reject(error))).rejects.toBe(error);
    expect(calls).toEqual(['begin', 'rollback']);
  });

  it('rolls back when the commit itself fails, and reports the commit error even if the rollback fails too', async () => {
    const calls: string[] = [];
    const commitError = new Error('disk full');
    const run = createTransactionRunner({
      begin: () => calls.push('begin'),
      commit: () => {
        throw commitError;
      },
      rollback: () => {
        calls.push('rollback');
        throw new Error('already rolled back');
      },
    });

    await expect(run(() => 1)).rejects.toBe(commitError);
    expect(calls).toEqual(['begin', 'rollback']);
  });

  it('does not call fn or rollback when begin fails, and the next call still runs', async () => {
    let fail = true;
    const calls: string[] = [];
    const run = createTransactionRunner({
      begin: () => {
        if (fail) throw new Error('locked');
        calls.push('begin');
      },
      commit: () => calls.push('commit'),
      rollback: () => calls.push('rollback'),
    });

    await expect(run(() => calls.push('fn'))).rejects.toThrow('locked');
    fail = false;
    await run(() => calls.push('fn'));
    expect(calls).toEqual(['begin', 'fn', 'commit']);
  });

  it('runs overlapping calls one after the other, in call order', async () => {
    const log: string[] = [];
    const run = createTransactionRunner({ begin: () => log.push('begin'), commit: () => log.push('commit'), rollback: () => log.push('rollback') });
    const slow = run(async () => {
      await new Promise((r) => setTimeout(r, 15));
      log.push('slow');
    });
    const fast = run(() => log.push('fast'));
    await Promise.all([slow, fast]);

    expect(log).toEqual(['begin', 'slow', 'commit', 'begin', 'fast', 'commit']);
  });

  describe('on a real SQLite database', () => {
    it('commits the rows of fn together', async () => {
      const { raw, run, count } = sqliteRunner();
      await run(async () => {
        raw.exec('INSERT INTO t VALUES (1)');
        await Promise.resolve();
        raw.exec('INSERT INTO t VALUES (2)');
      });
      expect(count()).toBe(2);
      expect(raw.isTransaction).toBe(false);
    });

    it('removes every row of fn when it throws after an await, and leaves the connection usable', async () => {
      const { raw, run, count } = sqliteRunner();
      raw.exec('INSERT INTO t VALUES (0)');

      await expect(
        run(async () => {
          raw.exec('INSERT INTO t VALUES (1)');
          await Promise.resolve();
          raw.exec('INSERT INTO t VALUES (2)');
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      expect(count()).toBe(1);
      expect(raw.isTransaction).toBe(false);
      await run(() => raw.exec('INSERT INTO t VALUES (3)'));
      expect(count()).toBe(2);
    });

    it('removes the rows when a statement inside fn fails', async () => {
      const { raw, run, count } = sqliteRunner();
      await expect(
        run(() => {
          raw.exec('INSERT INTO t VALUES (1)');
          raw.exec('INSERT INTO missing_table VALUES (1)');
        }),
      ).rejects.toThrow(/missing_table/);
      expect(count()).toBe(0);
    });
  });
});
