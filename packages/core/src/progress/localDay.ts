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

/** Whole calendar days from `a` to `b` (positive when `b` is later). */
export function dayDiff(a: LocalDay, b: LocalDay): number {
  return toDayNumber(b) - toDayNumber(a);
}
