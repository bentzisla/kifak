/** The pure parts of the daily reminder (no React Native, no expo): unit-tested in `reminder.test.ts`. */

export function parseTime(time: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time);
  const hour = m ? Math.min(23, Number(m[1])) : 20;
  const minute = m ? Math.min(59, Number(m[2])) : 0;
  return { hour, minute };
}

/**
 * Returns `run(task)`: runs the tasks one at a time in call order, however each ends (a failed task rejects its own
 * caller and the queue goes on). Two quick reminder changes then cannot interleave their cancel and schedule calls.
 */
export function createSerialQueue(): <T>(task: () => Promise<T>) => Promise<T> {
  let tail: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const result = tail.then(task);
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
}

/** How many days ahead the reminder is scheduled (one notification per day; iOS keeps at most 64 pending ones). */
export const REMINDER_DAYS = 30;
/** Identifier prefix of the per-day reminders: `daily-reminder-YYYY-MM-DD` (an older version's repeating one was just `daily-reminder`). */
export const REMINDER_ID_PREFIX = 'daily-reminder';

export interface PlannedReminder {
  /** Fixed per calendar day, so planning again replaces rather than duplicates. */
  id: string;
  at: Date;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * The reminders to have scheduled: one at `time` (device-local) on each of the next `days` days, counted from today.
 * A time that has already passed today is left out, and so is today's reminder when the learner has already studied
 * today (a nudge to someone who just practised is noise); tomorrow's and the later days stay. Re-plan on app start and
 * after each session so a day's reminder is dropped as soon as it is no longer needed. Pure.
 */
export function planReminders(opts: { now: Date; time: string; studiedToday: boolean; days?: number }): PlannedReminder[] {
  const { now, time, studiedToday } = opts;
  const { hour, minute } = parseTime(time);
  const out: PlannedReminder[] = [];
  for (let offset = 0; offset < (opts.days ?? REMINDER_DAYS); offset++) {
    if (offset === 0 && studiedToday) continue;
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute, 0, 0);
    if (at.getTime() <= now.getTime()) continue;
    out.push({ id: `${REMINDER_ID_PREFIX}-${at.getFullYear()}-${pad2(at.getMonth() + 1)}-${pad2(at.getDate())}`, at });
  }
  return out;
}

/**
 * Whether the learner has studied on `today` (local day): a streak day was recorded today, or XP was earned today.
 * `todayXp` is reset to 0 when the day changes, and `lastDay` is compared to the clock, so neither goes stale.
 */
export function studiedToday(state: { todayXp: number; streak: { lastDay: string | null } }, today: string): boolean {
  return state.streak.lastDay === today || state.todayXp > 0;
}

/** What to do with the scheduled reminders: cancel them, or replace them with a fresh window of `REMINDER_DAYS` days. */
export type ReminderSync = { action: 'cancel' } | { action: 'schedule'; time: string; studiedToday: boolean };

/**
 * The sync to run when the app opens (cold start or back to the foreground), the setting changes or a session ends.
 * The window always counts from `now`, so every opening pushes the end of the reminders 30 days out: an active learner
 * never runs out, and a learner who has not opened the app for a month gets no more (the intended stop). Pure.
 */
export function reminderSync(opts: { enabled: boolean; time: string; studiedToday: boolean }): ReminderSync {
  return opts.enabled ? { action: 'schedule', time: opts.time, studiedToday: opts.studiedToday } : { action: 'cancel' };
}

/** The times offered for the daily reminder (Settings and the last onboarding step). */
export const REMINDER_TIMES = ['08:00', '13:00', '18:00', '20:00', '22:00'];

/**
 * The reminder prefs to save after the learner asked for a reminder at `time` (onboarding's last step). `scheduled` is
 * what `scheduleDailyReminder` returned. Web has no notifications and records the wish anyway (as Settings does); on a
 * device where scheduling failed or was refused the reminder stays off, so the switch in Settings does not lie.
 */
export function reminderPrefsAfterAsk(scheduled: boolean, isWeb: boolean, time: string): { reminderEnabled: boolean; reminderTime: string } {
  return { reminderEnabled: scheduled || isWeb, reminderTime: time };
}
