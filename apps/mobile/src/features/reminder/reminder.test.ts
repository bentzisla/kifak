import { describe, expect, it } from 'vitest';

import { createSerialQueue, parseTime } from './reminderLogic';

describe('parseTime', () => {
  it('reads HH:MM', () => {
    expect(parseTime('08:05')).toEqual({ hour: 8, minute: 5 });
    expect(parseTime('7:30')).toEqual({ hour: 7, minute: 30 });
  });
  it('clamps out-of-range values', () => {
    expect(parseTime('29:75')).toEqual({ hour: 23, minute: 59 });
  });
  it('falls back to 20:00 for anything else', () => {
    expect(parseTime('')).toEqual({ hour: 20, minute: 0 });
    expect(parseTime('evening')).toEqual({ hour: 20, minute: 0 });
    expect(parseTime('8')).toEqual({ hour: 20, minute: 0 });
  });
});

describe('createSerialQueue', () => {
  it('never overlaps tasks and keeps call order', async () => {
    const run = createSerialQueue();
    const log: string[] = [];
    let running = 0;
    const task = (name: string, ms: number) => async () => {
      running++;
      expect(running).toBe(1);
      log.push(`start ${name}`);
      await new Promise((r) => setTimeout(r, ms));
      log.push(`end ${name}`);
      running--;
      return name;
    };
    const results = await Promise.all([run(task('a', 20)), run(task('b', 1)), run(task('c', 5))]);
    expect(results).toEqual(['a', 'b', 'c']);
    expect(log).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c']);
  });

  it('keeps going after a failed task, and rejects only that task', async () => {
    const run = createSerialQueue();
    const failing = run(async () => {
      throw new Error('boom');
    });
    const after = run(async () => 'ok');
    await expect(failing).rejects.toThrow('boom');
    await expect(after).resolves.toBe('ok');
  });
});
