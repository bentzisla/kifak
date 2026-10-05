import { addLocalDays, dayDiff, type LocalDay } from '../progress/localDay';
import type { StreakState } from '../progress/streak';
import { canonicalEvents, compareText } from './order';
import type { BaselineEvent, SyncEvent } from './types';

/** `YYYY-MM-DD` as `toLocalDay` writes it. Anything else would turn day arithmetic into NaN, so it is skipped. */
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

const EPOCH: LocalDay = '1970-01-01';
/** Integer day number, via the exported civil-day helpers (timezone- and DST-free). */
const dayNumber = (day: LocalDay): number => dayDiff(EPOCH, day);

/**
 * XP per local day: the sum of every session's `xp` on that day, plus the baseline XP of that day.
 *
 * Baselines are NOT summed. A baseline is a snapshot of ALL pre-sync history on one device, so two devices that
 * migrate (or one device that re-baselines after a restore) would count the same early days twice. Instead each day
 * takes the MAX across baselines. The cost is that two devices with genuinely different XP on the same pre-sync day
 * undercount by the smaller amount; it never inflates XP, which friends will see.
 * Days are listed in order; a day with sessions of 0 XP is kept with 0.
 */
export function deriveXpByDay(events: readonly SyncEvent[]): Record<LocalDay, number> {
  const baseline = new Map<LocalDay, number>();
  const sessions = new Map<LocalDay, number>();
  for (const e of canonicalEvents(events)) {
    if (e.type === 'baseline') {
      for (const [day, xp] of Object.entries(e.xpByDay)) baseline.set(day, Math.max(baseline.get(day) ?? xp, xp));
    } else if (e.type === 'session') {
      sessions.set(e.localDay, (sessions.get(e.localDay) ?? 0) + e.xp);
    }
  }
  const days = [...new Set([...baseline.keys(), ...sessions.keys()])].sort(compareText);
  return Object.fromEntries(days.map((day) => [day, (baseline.get(day) ?? 0) + (sessions.get(day) ?? 0)]));
}

/**
 * Streak from the days the learner was active (any finished session counts, as `recordActivity` does).
 *
 * `lastDay` = the latest day; `current` = the consecutive run that ends there; `longest` = the longest run, never
 * below `legacy.longest`. `legacy` is the streak a pre-sync install had: its current run (`current` days ending on
 * `lastDay`) is treated as active days too, so it extends into the first synced day when it ended the day before and
 * merges with synced days that overlap it, without counting a day twice.
 * Equal to folding `recordActivity` over the sorted days. Returns the raw state; use `displayStreak` for "today".
 * Entries that are not `YYYY-MM-DD` are skipped.
 */
export function deriveStreak(activeDays: Iterable<LocalDay>, legacy?: StreakState): StreakState {
  const numbers = [...new Set([...activeDays].filter((d) => DAY_RE.test(d)).map(dayNumber))].sort((a, b) => a - b);
  const runs: [start: number, end: number][] = [];
  for (const n of numbers) {
    const last = runs[runs.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else runs.push([n, n]);
  }
  if (legacy && legacy.lastDay !== null && legacy.current > 0 && DAY_RE.test(legacy.lastDay)) {
    const end = dayNumber(legacy.lastDay);
    runs.push([end - legacy.current + 1, end]);
  }
  runs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: [number, number][] = [];
  for (const run of runs) {
    const last = merged[merged.length - 1];
    if (last && run[0] <= last[1] + 1) last[1] = Math.max(last[1], run[1]);
    else merged.push([run[0], run[1]]);
  }

  const lastRun = merged[merged.length - 1];
  const legacyLongest = legacy?.longest ?? 0;
  if (!lastRun) return { current: 0, longest: legacyLongest, lastDay: legacy?.lastDay ?? null };
  const longestRun = merged.reduce((best, [start, end]) => Math.max(best, end - start + 1), 0);
  return {
    current: lastRun[1] - lastRun[0] + 1,
    longest: Math.max(longestRun, legacyLongest),
    lastDay: addLocalDays(EPOCH, lastRun[1]),
  };
}

/**
 * One streak out of several baselines' streaks (two devices migrated): the one that ended last supplies
 * `current` and `lastDay` (the larger `current` on a tie); `longest` is the maximum. Order-independent.
 */
function latestLegacyStreak(baselines: readonly BaselineEvent[]): StreakState | undefined {
  let out: StreakState | undefined;
  for (const b of baselines) {
    const s = b.streak;
    if (!s) continue;
    if (!out) {
      out = { ...s };
      continue;
    }
    const longest = Math.max(out.longest, s.longest);
    const a = out.lastDay ?? '';
    const c = s.lastDay ?? '';
    const takeNew = c > a || (c === a && s.current > out.current);
    out = takeNew ? { ...s, longest } : { ...out, longest };
  }
  return out;
}

export type SyncSummary = {
  totalXp: number;
  todayXp: number;
  xpByDay: Record<LocalDay, number>;
  /** Raw streak state; show it with `displayStreak(streak, today)`. */
  streak: StreakState;
  /** Days with at least one finished session or baseline XP, ascending and unique. */
  activeDays: LocalDay[];
};

/**
 * Everything the home screen and the server's `user_stats` need from the log in one pass:
 * XP per day (see `deriveXpByDay`), total and today's XP, active days, and the streak (see `deriveStreak`, seeded with
 * the latest baseline streak). Depends on `today` only for `todayXp`.
 */
export function deriveSummary(events: readonly SyncEvent[], today: LocalDay): SyncSummary {
  const canonical = canonicalEvents(events);
  const xpByDay = deriveXpByDay(canonical);
  const days = new Set<LocalDay>();
  const baselines: BaselineEvent[] = [];
  for (const e of canonical) {
    if (e.type === 'session') days.add(e.localDay);
    else if (e.type === 'baseline') {
      baselines.push(e);
      for (const [day, xp] of Object.entries(e.xpByDay)) if (xp > 0) days.add(day);
    }
  }
  const activeDays = [...days].filter((d) => DAY_RE.test(d)).sort(compareText);
  return {
    totalXp: Object.values(xpByDay).reduce((sum, xp) => sum + xp, 0),
    todayXp: xpByDay[today] ?? 0,
    xpByDay,
    streak: deriveStreak(activeDays, latestLegacyStreak(baselines)),
    activeDays,
  };
}
