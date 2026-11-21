/*
 * What the Friends screens show about another person, derived from the wire rows (docs/screens/friends.md §3.1).
 * Pure: the viewer's local day and the course are passed in, nothing here reads a clock or the app's data layer.
 *
 * Days are the FRIEND's local days, the viewer's `today` is the viewer's, so every rule is tolerant by a day.
 * Nothing in here ranks by XP: a list is sorted by recent activity only; the one place that reads XP is the day bars of one profile.
 */
import { addLocalDays, dayDiff, levelEstimate, parseStepId, unitIdOfLessonId, weekdaySun0, type Level, type LevelSection, type LocalDay, plannedLessonsOfUnwrittenUnit } from '@app/core';
import type { FriendRow, RecentDay } from '@app/sync-protocol';

import { ltr } from '../account/format';
import { copy } from './copy';

// ---- Names --------------------------------------------------------------------------------------------------------

/** What a person with no name and no handle is called. */
export const NO_NAME = 'ללא שם';

/** The name as the person wrote it, without surrounding blanks, or '' when nothing visible is left (only spaces and invisible format characters). */
const visibleName = (displayName: string): string => (/[^\s\p{Cf}]/u.test(displayName) ? displayName.trim() : '');

/**
 * What a person is called on screen. A new account may have no display name at all (`displayName: ''`), so every place
 * that shows a person goes through here: the name, else their @handle (as a left-to-right isolate, so it keeps its order
 * inside Hebrew text), else "ללא שם". The handle is public to anyone who could see the person (the invite and search
 * rows already show it), so falling back to it adds nothing.
 */
export function personName(p: { displayName: string; handle?: string | null }): string {
  const name = visibleName(p.displayName);
  if (name) return name;
  const handle = p.handle?.trim();
  return handle ? ltr(`@${handle}`) : NO_NAME;
}

/** The person has a name of their own, so `personName` is it and the @handle can be shown beside it (when there is none the handle IS the name, shown once). */
export const hasPersonName = (p: { displayName: string }): boolean => visibleName(p.displayName) !== '';

/** The text an avatar takes its initial from: the name, else the handle (without the @), else nothing (the avatar then shows "?"). */
export function personInitialSource(p: { displayName: string; handle?: string | null }): string {
  return visibleName(p.displayName) || p.handle?.trim() || '';
}

// ---- The week -----------------------------------------------------------------------------------------------------

/** Hebrew weekday letters, Sunday first (the civil week of ProgressHistory). */
export const HE_WEEKDAY = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'] as const;

/** "יום ראשון" ... "יום שבת", Sunday first, for spoken labels. */
export const HE_WEEKDAY_NAME = ['יום ראשון', 'יום שני', 'יום שלישי', 'יום רביעי', 'יום חמישי', 'יום שישי', 'יום שבת'] as const;

export type DayState = 'active' | 'missed' | 'future';
export type WeekDay = { state: DayState; today: boolean };
export type FriendWeek = {
  /** Seven days, Sunday first. */
  days: WeekDay[];
  activeCount: number;
  /** Words strengthened this week; 0 when the friend's week is older than the viewer's. */
  strengthened: number;
  /** The friend has not synced since an earlier week: the whole week reads as empty. */
  stale: boolean;
};

/** The Sunday of the viewer's current week. */
export const viewerSunday = (today: string): string => addLocalDays(today, -weekdaySun0(today));

/**
 * The seven dots. A `weekStart` earlier than the viewer's current Sunday means the friend has not been seen since an
 * earlier week: every dot is empty and nothing counts as strengthened. Otherwise bit i of the mask is day i of the
 * friend's week; days up to `today` without a bit are missed, later days are still to come.
 */
export function friendWeek(row: Pick<FriendRow, 'weekDaysMask' | 'weekStart' | 'strengthenedWeek'>, today: string): FriendWeek {
  const sunday = viewerSunday(today);
  const stale = row.weekStart < sunday;
  const mask = stale ? 0 : row.weekDaysMask;
  const start = stale ? sunday : row.weekStart;
  const todayIndex = dayDiff(start, today); // may be outside 0..6 when the friend's clock is a day ahead
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const active = ((mask >> i) & 1) === 1;
    const state: DayState = active ? 'active' : i <= todayIndex ? 'missed' : 'future';
    return { state, today: i === todayIndex };
  });
  return { days, activeCount: days.filter((d) => d.state === 'active').length, strengthened: stale ? 0 : row.strengthenedWeek, stale };
}

/** The friend's streak as it stands for the viewer: alive only while the last active day is today, yesterday or later. */
export function friendStreakNow(row: Pick<FriendRow, 'streakCurrent' | 'lastActiveDay'>, today: string): number {
  if (row.lastActiveDay === null) return 0;
  return dayDiff(row.lastActiveDay, today) <= 1 ? row.streakCurrent : 0;
}

// ---- The activity chart (7 and 30 days) ---------------------------------------------------------------------------

export type ActivityDay = {
  day: string;
  active: boolean;
  today: boolean;
  /** 0 = Sunday, for the weekday letter. */
  weekday: number;
  /** 0..1, how full an active day was (the learner's own XP); a friend's days carry none and draw at full strength. */
  level?: number;
};

/**
 * The last `count` days that end on the viewer's `today`, oldest first, each marked active when the friend had a session
 * that day (`activity30`, the friend's own local days). Days after the friend's last active day are inactive by
 * definition, and the server's list reaches 29 days back from that day, so any window that ends on or after it is
 * complete. Returns null when the server sent no list (an older server): the screen then shows the week dots only.
 * No XP, only whether the day had activity.
 */
export function activityDays(summary: { activity30?: readonly string[] }, today: string, count: 7 | 30): ActivityDay[] | null {
  if (summary.activity30 === undefined) return null;
  const active = new Set(summary.activity30);
  return Array.from({ length: count }, (_, i) => {
    const day = addLocalDays(today, i - (count - 1));
    return { day, active: active.has(day), today: i === count - 1, weekday: weekdaySun0(day) };
  });
}

/** How many of the days were active. */
export const activeDayCount = (days: readonly ActivityDay[]): number => days.filter((d) => d.active).length;

/** One column of `DayBars`: the XP and the number of sessions (every kind) of one day. */
export type DayBar = {
  day: LocalDay;
  /** 0 = Sunday, for the weekday letter. */
  weekday: number;
  xp: number;
  sessions: number;
  today: boolean;
  /** False for every day when the server sent no `recentDays` (an older server): the numbers are then not zeros but unknown. */
  known: boolean;
};

/**
 * The seven local days that end on the viewer's `today`, oldest first, with the XP and sessions of each (ADR 0010). A day
 * found in `recentDays` takes its numbers; a day after the friend's `lastActiveDay`, or absent from the list, is 0 (the
 * server's list holds only days with a session and reaches 6 days back from `lastActiveDay`). `known` is false for all of
 * them when the server sent no list, so the screen can keep the squares instead of drawing zeros.
 */
export function recentDayBars(recentDays: readonly RecentDay[] | undefined, lastActiveDay: LocalDay | null, today: LocalDay): DayBar[] {
  const byDay = new Map((recentDays ?? []).map((r) => [r.d, r]));
  return Array.from({ length: 7 }, (_, i) => {
    const day = addLocalDays(today, i - 6);
    const found = lastActiveDay !== null && day <= lastActiveDay ? byDay.get(day) : undefined;
    return { day, weekday: weekdaySun0(day), xp: found?.xp ?? 0, sessions: found?.n ?? 0, today: i === 6, known: recentDays !== undefined };
  });
}

/** The height of the track every bar grows in, in dp. */
export const DAY_BAR_TRACK = 72;
/** A bar with any XP is at least this tall, so a small day never looks like an empty one. */
const DAY_BAR_MIN = 4;
/** The scale never zooms in below this many XP: one 3 XP day beside no other must not fill the track. */
const DAY_BAR_MIN_SCALE_XP = 20;

/** The XP that fills the whole track: the largest day of the seven, but at least 20. */
export const dayBarScale = (bars: readonly DayBar[]): number => Math.max(DAY_BAR_MIN_SCALE_XP, ...bars.map((b) => b.xp));

/** The height in dp of a bar of `xp` against `scaleXp`: 0 for a day without XP, at least 4 for any XP, never above the track. */
export const dayBarHeight = (xp: number, scaleXp: number): number => (xp <= 0 ? 0 : Math.min(DAY_BAR_TRACK, Math.max(DAY_BAR_MIN, Math.round((xp / scaleXp) * DAY_BAR_TRACK))));

/**
 * The spoken label of `DayBars`: the days with activity, oldest first ("יום ראשון: 35 XP, 3 שיעורים; …"), or "אין פעילות".
 * Without sessions (`withSessions` false: the learner's own profile has no per-day session counts) only the XP is named.
 */
export function dayBarsLabel(bars: readonly DayBar[], withSessions = true): string {
  const active = bars.filter((b) => b.xp > 0 || b.sessions > 0);
  return active.length === 0 ? copy.profile.dayBarsNone : active
        .map((b) => (withSessions ? copy.profile.dayBarsDay(HE_WEEKDAY_NAME[b.weekday] ?? '', b.xp, b.sessions) : copy.profile.dayBarsDayXp(HE_WEEKDAY_NAME[b.weekday] ?? '', b.xp)))
        .join('; ');
}

/** XP and sessions over the seven bars. */
export const dayBarTotals = (bars: readonly DayBar[]): { xp: number; sessions: number } => ({
  xp: bars.reduce((n, b) => n + b.xp, 0),
  sessions: bars.reduce((n, b) => n + b.sessions, 0),
});

// ---- Last active --------------------------------------------------------------------------------------------------

export type LastActive = { kind: 'none' } | { kind: 'today' } | { kind: 'yesterday' } | { kind: 'days'; n: number } | { kind: 'month' };

export function lastActiveKind(row: Pick<FriendRow, 'lastActiveDay'>, today: string): LastActive {
  if (row.lastActiveDay === null) return { kind: 'none' };
  const n = dayDiff(row.lastActiveDay, today);
  if (n <= 0) return { kind: 'today' };
  if (n === 1) return { kind: 'yesterday' };
  return n <= 30 ? { kind: 'days', n } : { kind: 'month' };
}

/**
 * Most recently active first, people with no activity last, then by name. The same function orders the server's answer
 * and the cache, so the order never jumps between offline and online. Never looks at XP (a row has none).
 */
export function sortFriends<T extends Pick<FriendRow, 'lastActiveDay' | 'displayName'>>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    if (a.lastActiveDay !== b.lastActiveDay) {
      if (a.lastActiveDay === null) return 1;
      if (b.lastActiveDay === null) return -1;
      return a.lastActiveDay < b.lastActiveDay ? 1 : -1;
    }
    return a.displayName.localeCompare(b.displayName, 'he');
  });
}

// ---- Unit and level -----------------------------------------------------------------------------------------------

/** The course index (`course.course` of the bundle): sections in order, each with its units. */
export type CourseIndex = {
  sections: readonly { id: number; units: readonly { id: string; titleHe: string }[] }[];
};

/** `lesson:u07.l3`, `checkpoint:u05` and `unittest:u08` all name a unit. */
export function unitIdOfStep(stepId: string | null): string | null {
  const parsed = stepId ? parseStepId(stepId) : undefined;
  if (!parsed) return null;
  return (parsed.kind === 'lesson' ? unitIdOfLessonId(parsed.lessonId) : parsed.unitId) ?? null;
}

export type UnitInfo = {
  unitId: string;
  /** 0 for the sounds unit of section 0, which is shown by its title alone; later units count from 1. */
  number: number;
  title: string;
};

/** The unit a friend is on, numbered like the learner's own Continue caption. Null when there is no step or the course lacks it. */
export function unitInfoOf(stepId: string | null, course: CourseIndex): UnitInfo | null {
  const unitId = unitIdOfStep(stepId);
  if (!unitId) return null;
  let n = 0;
  for (const s of course.sections) {
    for (const u of s.units) {
      if (s.id !== 0) n += 1;
      if (u.id === unitId) return { unitId, number: s.id === 0 ? 0 : n, title: u.titleHe };
    }
  }
  return null;
}

/** Per empty section: the same default as the learner's `useLevel`; a unit without content counts `plannedLessonsOfUnwrittenUnit`. */
const DEFAULT_EMPTY_SECTION_LESSONS = 20;

/** Planned lessons per course section: the learner's own `plannedSections` (features/learn/useLevel.ts) with the data layer injected. */
export function plannedSectionsOf(course: CourseIndex, lessonCount: (unitId: string) => number | undefined): LevelSection[] {
  return course.sections.map((s) => ({
    id: s.id,
    plannedLessons: s.units.length ? s.units.reduce((n, u) => n + (lessonCount(u.id) ?? plannedLessonsOfUnwrittenUnit(s.id)), 0) : DEFAULT_EMPTY_SECTION_LESSONS,
  }));
}

export type FriendLevel = {
  level: Level;
  nextLevel?: Level;
  /** Scale coordinate, Pre-A1 = 0 ... B2 = 4. */
  position: number;
  /** 0..1 progress from `level` to `nextLevel`. */
  fractionToNext: number;
};

/** The level of someone who finished `completedLessons` lessons: the same `levelEstimate` the learner's own level map uses. */
export function friendLevel(completedLessons: number, sections: readonly LevelSection[]): FriendLevel {
  const est = levelEstimate({ sections, completedLessons, dailyGoalMinutes: 10 });
  return { level: est.level, nextLevel: est.nextLevel, position: est.position, fractionToNext: est.fractionToNext };
}

/** 12340 -> "12,340". */
export const groupDigits = (n: number): string => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
