/*
 * "Updated 2 minutes ago" in Hebrew (docs/screens/account.md §6 `common.ago.*`). Pure: the clock is passed in.
 * A clock that runs behind (`now` before `then`) reads as "now". Boundaries: 59 s is still "now", 60 s is a minute,
 * 59 min 59 s is minutes, 60 min is an hour, 23 h 59 min is hours, 24 h is a day.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function agoHe(thenMs: number, nowMs: number): string {
  const diff = nowMs - thenMs;
  if (!(diff >= MINUTE)) return 'עכשיו';
  if (diff < HOUR) {
    const n = Math.floor(diff / MINUTE);
    return n === 1 ? 'לפני דקה' : `לפני ${n} דק'`;
  }
  if (diff < DAY) {
    const n = Math.floor(diff / HOUR);
    return n === 1 ? 'לפני שעה' : n === 2 ? 'לפני שעתיים' : `לפני ${n} שעות`;
  }
  const n = Math.floor(diff / DAY);
  return n === 1 ? 'לפני יום' : n === 2 ? 'לפני יומיים' : `לפני ${n} ימים`;
}
