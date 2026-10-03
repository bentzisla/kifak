/** Local calendar day as "YYYY-MM-DD" in the device time zone. */
export type LocalDay = string;

/** Day of `date` as seen in `timeZone` (IANA name, e.g. "Asia/Jerusalem"). */
export function toLocalDay(date: Date, timeZone: string): LocalDay {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function toDayNumber(day: LocalDay): number {
  const [y, m, d] = day.split('-').map(Number);
  // UTC midnight: no DST, so differences are exact multiples of 86_400_000.
  return Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1) / 86_400_000;
}

function fromDayNumber(n: number): LocalDay {
  const d = new Date(n * 86_400_000);
  const yyyy = String(d.getUTCFullYear());
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

/** Whole calendar days from `a` to `b` (positive when `b` is later). */
export function dayDiff(a: LocalDay, b: LocalDay): number {
  return toDayNumber(b) - toDayNumber(a);
}

/** Shift a civil date by a whole number of days (timezone-independent). */
export function addLocalDays(day: LocalDay, delta: number): LocalDay {
  return fromDayNumber(toDayNumber(day) + delta);
}

/**
 * Inclusive window of `count` days ending on `end`, oldest first.
 * Time is passed in via `end` — never reads the clock.
 */
export function daysEndingOn(end: LocalDay, count: number): LocalDay[] {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  return Array.from({ length: n }, (_, i) => addLocalDays(end, i - (n - 1)));
}

/** 0 = Sunday … 6 = Saturday for the civil date (timezone-independent). */
export function weekdaySun0(day: LocalDay): number {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay();
}
