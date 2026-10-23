import { describe, expect, it } from 'vitest';

import { createSerialQueue, parseTime, planReminders, REMINDER_DAYS, REMINDER_TIMES, reminderPrefsAfterAsk, studiedToday } from './reminderLogic';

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

describe('planReminders', () => {
  // Local-time dates: the plan uses the device's own calendar, so build `now` the same way.
  const at = (y: number, mo: number, d: number, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi, 0, 0);

  it('plans one per day for the next 30 days, today included while its time has not passed', () => {
    const plan = planReminders({ now: at(2026, 10, 16, 9, 0), time: '20:00', studiedToday: false });
    expect(plan).toHaveLength(REMINDER_DAYS);
    expect(plan[0]).toEqual({ id: 'daily-reminder-2026-10-16', at: at(2026, 10, 16, 20, 0) });
    expect(plan[1]!.id).toBe('daily-reminder-2026-10-17');
    expect(new Set(plan.map((p) => p.id)).size).toBe(plan.length);
  });

  it('leaves out today when its time has passed', () => {
    const plan = planReminders({ now: at(2026, 10, 16, 21, 0), time: '20:00', studiedToday: false });
    expect(plan[0]!.id).toBe('daily-reminder-2026-10-17');
    expect(plan).toHaveLength(REMINDER_DAYS - 1);
  });

  it('leaves out today (only) once the learner has studied', () => {
    const plan = planReminders({ now: at(2026, 10, 16, 9, 0), time: '20:00', studiedToday: true });
    expect(plan[0]).toEqual({ id: 'daily-reminder-2026-10-17', at: at(2026, 10, 17, 20, 0) });
    expect(plan).toHaveLength(REMINDER_DAYS - 1);
  });

  it('rolls over month and year ends and keeps ids zero-padded', () => {
    const plan = planReminders({ now: at(2026, 12, 30, 9, 0), time: '08:05', studiedToday: false, days: 4 });
    // 08:05 has already passed on the 30th at 09:00.
    expect(plan.map((p) => p.id)).toEqual(['daily-reminder-2026-12-31', 'daily-reminder-2027-01-01', 'daily-reminder-2027-01-02']);
    expect(plan[1]!.at).toEqual(at(2027, 1, 1, 8, 5));
  });

  it('a time exactly now is not scheduled', () => {
    const plan = planReminders({ now: at(2026, 10, 16, 20, 0), time: '20:00', studiedToday: false, days: 2 });
    expect(plan.map((p) => p.id)).toEqual(['daily-reminder-2026-10-17']);
  });
});

describe('studiedToday', () => {
  it('is true for a streak day today or XP earned today', () => {
    expect(studiedToday({ todayXp: 0, streak: { lastDay: '2026-10-16' } }, '2026-10-16')).toBe(true);
    expect(studiedToday({ todayXp: 10, streak: { lastDay: null } }, '2026-10-16')).toBe(true);
  });
  it("is false for yesterday's streak day and no XP", () => {
    expect(studiedToday({ todayXp: 0, streak: { lastDay: '2026-10-15' } }, '2026-10-16')).toBe(false);
    expect(studiedToday({ todayXp: 0, streak: { lastDay: null } }, '2026-10-16')).toBe(false);
  });
});

describe('reminderPrefsAfterAsk (onboarding)', () => {
  it('turns the reminder on when it was scheduled', () => {
    expect(reminderPrefsAfterAsk(true, false, '18:00')).toEqual({ reminderEnabled: true, reminderTime: '18:00' });
  });
  it('leaves it off when the device refused or scheduling failed', () => {
    expect(reminderPrefsAfterAsk(false, false, '20:00')).toEqual({ reminderEnabled: false, reminderTime: '20:00' });
  });
  it('records the wish on web, where nothing can be scheduled', () => {
    expect(reminderPrefsAfterAsk(false, true, '08:00')).toEqual({ reminderEnabled: true, reminderTime: '08:00' });
  });
  it('offers the default time among the choices', () => {
    expect(REMINDER_TIMES).toContain('20:00');
  });
});
