import { levelEstimate } from '@app/core';
import { describe, expect, it } from 'vitest';

import { course, getUnit } from '@/data/content';

import { initialsOf } from '../account/avatar';
import { agoHe } from './ago';
import {
  activeDayCount,
  activityDays,
  DAY_BAR_TRACK,
  dayBarHeight,
  dayBarScale,
  dayBarsLabel,
  dayBarTotals,
  friendLevel,
  friendStreakNow,
  friendWeek,
  groupDigits,
  lastActiveKind,
  NO_NAME,
  personInitialSource,
  personName,
  plannedSectionsOf,
  recentDayBars,
  sortFriends,
  unitIdOfStep,
  unitInfoOf,
  viewerSunday,
  type CourseIndex,
} from './display';
import { friendRow, requestRow, SUNDAY, TODAY, uid } from './testing/harness';

const states = (w: ReturnType<typeof friendWeek>) => w.days.map((d) => d.state[0]).join('');
const todayIndex = (w: ReturnType<typeof friendWeek>) => w.days.findIndex((d) => d.today);

describe('friendWeek', () => {
  it("reads bit i of the mask as day i of the friend's week, Sunday first", () => {
    // 2026-10-14 is a Wednesday. Active: Sunday, Monday, Wednesday (today).
    const w = friendWeek(friendRow(1, { weekDaysMask: 0b0001011, weekStart: SUNDAY }), TODAY);
    expect(states(w)).toBe('aamafff');
    expect(w.activeCount).toBe(3);
    expect(todayIndex(w)).toBe(3);
    expect(w.stale).toBe(false);
    expect(w.strengthened).toBe(5);
  });

  it('marks days up to today without a bit as missed and later days as future', () => {
    const w = friendWeek(friendRow(1, { weekDaysMask: 0b0000001 }), TODAY);
    expect(states(w)).toBe('ammmfff'); // Sun active, Mon..Wed missed (Wed is today, not yet active), Thu..Sat future
  });

  it('treats a weekStart earlier than the viewer\'s current Sunday as an empty week', () => {
    const w = friendWeek(friendRow(1, { weekStart: '2026-10-04', weekDaysMask: 0b1111111, strengthenedWeek: 12 }), TODAY);
    expect(w.stale).toBe(true);
    expect(w.activeCount).toBe(0);
    expect(w.strengthened).toBe(0);
    expect(todayIndex(w)).toBe(3); // the viewer's own week frame, with today marked
    expect(states(w)).toBe('mmmmfff');
  });

  it('rolls over on the viewer\'s Sunday: last week\'s data goes empty, a friend already on the new week shows', () => {
    const sunday = '2026-10-18';
    expect(viewerSunday(sunday)).toBe(sunday);
    const stale = friendWeek(friendRow(1, { weekStart: SUNDAY, weekDaysMask: 0b0111111 }), sunday);
    expect(stale.stale).toBe(true);
    expect(stale.activeCount).toBe(0);
    expect(states(stale)).toBe('mffffff');
    expect(todayIndex(stale)).toBe(0);

    const fresh = friendWeek(friendRow(1, { weekStart: sunday, weekDaysMask: 0b0000001, lastActiveDay: sunday }), sunday);
    expect(fresh.stale).toBe(false);
    expect(states(fresh)).toBe('affffff');
    expect(fresh.activeCount).toBe(1);
  });

  it('keeps a week that is a day ahead (the friend is east of the viewer) and marks no today', () => {
    // The viewer is on Saturday 2026-10-17; the friend's clock already says Sunday 2026-10-18.
    const w = friendWeek(friendRow(1, { weekStart: '2026-10-18', weekDaysMask: 0b0000001 }), '2026-10-17');
    expect(w.stale).toBe(false);
    expect(states(w)).toBe('affffff');
    expect(todayIndex(w)).toBe(-1);
  });

  it('counts a full week', () => {
    const w = friendWeek(friendRow(1, { weekDaysMask: 127 }), '2026-10-17');
    expect(w.activeCount).toBe(7);
    expect(todayIndex(w)).toBe(6);
  });
});

describe('friendStreakNow', () => {
  it('is alive through yesterday and 0 after that', () => {
    expect(friendStreakNow({ streakCurrent: 12, lastActiveDay: TODAY }, TODAY)).toBe(12);
    expect(friendStreakNow({ streakCurrent: 12, lastActiveDay: '2026-10-13' }, TODAY)).toBe(12);
    expect(friendStreakNow({ streakCurrent: 12, lastActiveDay: '2026-10-12' }, TODAY)).toBe(0);
    expect(friendStreakNow({ streakCurrent: 12, lastActiveDay: '2026-10-15' }, TODAY)).toBe(12); // friend is a day ahead
    expect(friendStreakNow({ streakCurrent: 0, lastActiveDay: null }, TODAY)).toBe(0);
  });
});

describe('lastActiveKind', () => {
  const at = (day: string | null) => lastActiveKind({ lastActiveDay: day }, TODAY);
  it('says today, yesterday, N days, a month, or none', () => {
    expect(at(TODAY)).toEqual({ kind: 'today' });
    expect(at('2026-10-15')).toEqual({ kind: 'today' });
    expect(at('2026-10-13')).toEqual({ kind: 'yesterday' });
    expect(at('2026-10-12')).toEqual({ kind: 'days', n: 2 });
    expect(at('2026-09-14')).toEqual({ kind: 'days', n: 30 });
    expect(at('2026-09-13')).toEqual({ kind: 'month' });
    expect(at(null)).toEqual({ kind: 'none' });
  });
});

describe('sortFriends', () => {
  it('orders by recent activity, people with none last, then by name, and never by anything else', () => {
    const rows = [
      friendRow(1, { displayName: 'Dana', lastActiveDay: '2026-10-10' }),
      friendRow(2, { displayName: 'Noa', lastActiveDay: null }),
      friendRow(3, { displayName: 'Ben', lastActiveDay: TODAY, streakCurrent: 0 }),
      friendRow(4, { displayName: 'Alon', lastActiveDay: TODAY, streakCurrent: 99, completedLessons: 400 }),
      friendRow(5, { displayName: 'דנה', lastActiveDay: '2026-10-13' }),
    ];
    expect(sortFriends(rows).map((r) => r.displayName)).toEqual(['Alon', 'Ben', 'דנה', 'Dana', 'Noa']);
  });

  it('does not change its input and is stable for equal rows', () => {
    const rows = [friendRow(1, { displayName: 'A' }), friendRow(2, { displayName: 'A' })];
    const copy = [...rows];
    expect(sortFriends(rows).map((r) => r.id)).toEqual([rows[0]!.id, rows[1]!.id]);
    expect(rows).toEqual(copy);
  });

  it('has no XP field to sort by', () => {
    expect('totalXp' in friendRow(1)).toBe(false);
  });
});

describe('the current unit', () => {
  const index: CourseIndex = {
    sections: [
      { id: 0, units: [{ id: 'u00', titleHe: 'צלילים' }] },
      { id: 1, units: [{ id: 'u01', titleHe: 'שלום' }, { id: 'u02', titleHe: 'נעים להכיר' }] },
      { id: 2, units: [{ id: 'u09', titleHe: 'אוכל' }] },
    ],
  };

  it('takes the unit id from any kind of step', () => {
    expect(unitIdOfStep('lesson:u07.l3')).toBe('u07');
    expect(unitIdOfStep('checkpoint:u05')).toBe('u05');
    expect(unitIdOfStep('unittest:u08')).toBe('u08');
    expect(unitIdOfStep(null)).toBeNull();
    expect(unitIdOfStep('garbage')).toBeNull();
  });

  it('numbers units across sections, section 0 as 0', () => {
    expect(unitInfoOf('lesson:u00.l1', index)).toEqual({ unitId: 'u00', number: 0, title: 'צלילים' });
    expect(unitInfoOf('lesson:u01.l2', index)).toEqual({ unitId: 'u01', number: 1, title: 'שלום' });
    expect(unitInfoOf('checkpoint:u02', index)).toEqual({ unitId: 'u02', number: 2, title: 'נעים להכיר' });
    expect(unitInfoOf('lesson:u09.l1', index)).toEqual({ unitId: 'u09', number: 3, title: 'אוכל' });
  });

  it('is null without a step or for a unit the course does not have', () => {
    expect(unitInfoOf(null, index)).toBeNull();
    expect(unitInfoOf('lesson:u99.l1', index)).toBeNull();
  });

  it('agrees with the learner\'s own numbering on the real course', () => {
    expect(unitInfoOf('lesson:u00.l1', course.course)).toMatchObject({ number: 0, title: 'צלילים' });
    expect(unitInfoOf('lesson:u01.l1', course.course)).toMatchObject({ number: 1, title: 'שלום! מה נשמע?' });
    expect(unitInfoOf('lesson:u09.l1', course.course)).toMatchObject({ number: 9, title: 'אוכל ושתייה' });
  });
});

describe('friendLevel', () => {
  const index: CourseIndex = {
    sections: [
      { id: 0, units: [{ id: 'u00', titleHe: 'a' }] },
      { id: 1, units: [{ id: 'u01', titleHe: 'b' }, { id: 'u02', titleHe: 'c' }] },
      { id: 2, units: [{ id: 'u03', titleHe: 'd' }] },
      { id: 3, units: [] },
    ],
  };
  const lessons: Record<string, number> = { u00: 3, u01: 5, u02: 5 };
  const sections = plannedSectionsOf(index, (id) => lessons[id]);

  it('plans lessons per section like the learner\'s level map (authored count, 5 when unknown, 20 for an empty section)', () => {
    expect(sections).toEqual([
      { id: 0, plannedLessons: 3 },
      { id: 1, plannedLessons: 10 },
      { id: 2, plannedLessons: 5 },
      { id: 3, plannedLessons: 20 },
    ]);
  });

  it('is Pre-A1 at the start and climbs with completed lessons', () => {
    expect(friendLevel(0, sections)).toMatchObject({ level: 'Pre-A1', nextLevel: 'A1', position: 0 });
    expect(friendLevel(5, sections).level).toBe('Pre-A1');
    expect(friendLevel(10, sections)).toMatchObject({ level: 'Pre-A1', position: 0.5 }); // ADR 0027: Section 1 is half of A1
    expect(friendLevel(15, sections)).toMatchObject({ level: 'A1' });
    expect(friendLevel(35, sections).level).toBe('A2');
  });

  it('is the very same estimate the learner sees', () => {
    const real = plannedSectionsOf(course.course, (id) => getUnit(id)?.lessonsData.length);
    for (const done of [0, 7, 20, 40, 80]) {
      const own = levelEstimate({ sections: real, completedLessons: done, dailyGoalMinutes: 20 });
      expect(friendLevel(done, real)).toEqual({ level: own.level, nextLevel: own.nextLevel, position: own.position, fractionToNext: own.fractionToNext });
    }
  });
});

describe('agoHe', () => {
  const t = 1_000_000_000_000;
  it('keeps the boundaries of docs/screens/account.md', () => {
    expect(agoHe(t, t)).toBe('עכשיו');
    expect(agoHe(t, t + 59_000)).toBe('עכשיו');
    expect(agoHe(t, t + 60_000)).toBe('לפני דקה');
    expect(agoHe(t, t + 2 * 60_000)).toBe("לפני 2 דק'");
    expect(agoHe(t, t + 59 * 60_000 + 59_000)).toBe("לפני 59 דק'");
    expect(agoHe(t, t + 3_600_000)).toBe('לפני שעה');
    expect(agoHe(t, t + 2 * 3_600_000)).toBe('לפני שעתיים');
    expect(agoHe(t, t + 23 * 3_600_000 + 59 * 60_000)).toBe('לפני 23 שעות');
    expect(agoHe(t, t + 24 * 3_600_000)).toBe('לפני יום');
    expect(agoHe(t, t + 48 * 3_600_000)).toBe('לפני יומיים');
    expect(agoHe(t, t + 5 * 86_400_000)).toBe('לפני 5 ימים');
  });
  it('reads a clock that runs behind as now', () => {
    expect(agoHe(t + 10 * 60_000, t)).toBe('עכשיו');
  });
});

describe('personName: a new account may have no display name', () => {
  it('shows the name when there is one, trimmed', () => {
    expect(personName({ displayName: 'דנה כהן', handle: 'dana_k' })).toBe('דנה כהן');
    expect(personName({ displayName: '  Dana  ', handle: null })).toBe('Dana');
    expect(personInitialSource({ displayName: 'דנה כהן', handle: 'dana_k' })).toBe('דנה כהן');
  });

  it('falls back to @handle (as a left-to-right isolate) for an empty name, then to "ללא שם"', () => {
    expect(personName({ displayName: '', handle: 'dana_k' })).toBe('⁦@dana_k⁩');
    expect(personName({ displayName: '', handle: null })).toBe('ללא שם');
    expect(personName({ displayName: '', handle: '' })).toBe(NO_NAME);
    expect(personName({ displayName: '', handle: '   ' })).toBe(NO_NAME);
    expect(personName({ displayName: '' })).toBe(NO_NAME);
    expect(NO_NAME).toBe('ללא שם');
  });

  it('treats a name with nothing visible in it as empty (blanks, zero-width and direction marks)', () => {
    for (const blank of [' ', '   ', '\t\n', '​', '‏‎', '‮', ' ⁦⁩ ', '﻿']) {
      expect(personName({ displayName: blank, handle: 'ron' }), JSON.stringify(blank)).toBe('⁦@ron⁩');
      expect(personName({ displayName: blank, handle: null }), JSON.stringify(blank)).toBe(NO_NAME);
    }
    // A name that merely contains such characters stays a name.
    expect(personName({ displayName: '‏רון', handle: 'ron' })).toBe('‏רון');
  });

  it('gives the avatar the name, else the handle without the @, else nothing', () => {
    expect(personInitialSource({ displayName: '', handle: 'dana_k' })).toBe('dana_k');
    expect(personInitialSource({ displayName: ' ​ ', handle: 'dana_k' })).toBe('dana_k');
    expect(personInitialSource({ displayName: '', handle: null })).toBe('');
    expect(initialsOf(personInitialSource({ displayName: '', handle: 'dana_k' }))).toBe('D');
    expect(initialsOf(personInitialSource({ displayName: '', handle: null }))).toBe('?');
  });

  it('is what every person row is named by: the same answer for a friend, a request, a follower and a blocked person', () => {
    const noName = { displayName: '', handle: 'yael' };
    for (const row of [friendRow(1, noName), requestRow(2, noName), { id: uid(3), displayName: '', handle: 'yael', avatarUrl: null }]) {
      expect(personName(row)).toBe('⁦@yael⁩');
    }
  });
});

describe('activityDays: the 7- and 30-day chart', () => {
  // 2026-10-14 is a Wednesday.
  const summary = { activity30: ['2026-09-15', '2026-10-08', '2026-10-12', '2026-10-14'] };

  it('is the last N days ending on the viewer\'s today, oldest first, each active when the friend had a session', () => {
    const week = activityDays(summary, TODAY, 7)!;
    expect(week.map((d) => d.day)).toEqual(['2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14']);
    expect(week.map((d) => (d.active ? 'x' : '.')).join('')).toBe('x...x.x');
    expect(week.map((d) => d.today)).toEqual([false, false, false, false, false, false, true]);
    expect(week.map((d) => d.weekday)).toEqual([4, 5, 6, 0, 1, 2, 3]); // Thursday .. Wednesday, Sunday = 0
    expect(activeDayCount(week)).toBe(3);

    const month = activityDays(summary, TODAY, 30)!;
    expect(month).toHaveLength(30);
    expect(month[0]!.day).toBe('2026-09-15'); // 29 days back, the oldest the server holds, is inside
    expect(month[0]!.active).toBe(true);
    expect(month.at(-1)).toMatchObject({ day: TODAY, today: true, active: true });
    expect(activeDayCount(month)).toBe(4);
    expect(month.filter((d) => d.today)).toHaveLength(1);
  });

  it('shows days after the friend\'s last active day as inactive, and a friend away for weeks as an empty chart', () => {
    const away = activityDays({ activity30: ['2026-09-01', '2026-09-03'] }, TODAY, 30)!; // last seen six weeks ago
    expect(activeDayCount(away)).toBe(0);
    expect(activeDayCount(activityDays({ activity30: [] }, TODAY, 7)!)).toBe(0);
  });

  it('works across a month and a year boundary', () => {
    const week = activityDays({ activity30: ['2026-12-31', '2027-01-02'] }, '2027-01-03', 7)!;
    expect(week.map((d) => d.day)).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(week.map((d) => (d.active ? 'x' : '.')).join('')).toBe('...x.x.');
  });

  it('is null when the server sent no list, so the screen keeps the week dots and its note', () => {
    expect(activityDays({}, TODAY, 7)).toBeNull();
    expect(activityDays({ activity30: undefined }, TODAY, 30)).toBeNull();
  });

  it('carries no XP at all', () => {
    const day = activityDays({ activity30: [TODAY] }, TODAY, 7)!.at(-1)!;
    expect(Object.keys(day).sort()).toEqual(['active', 'day', 'today', 'weekday']);
  });
});

describe('groupDigits', () => {
  it('adds thousands separators', () => {
    expect(groupDigits(12340)).toBe('12,340');
    expect(groupDigits(999)).toBe('999');
    expect(groupDigits(1000000)).toBe('1,000,000');
  });
});

describe('recentDayBars: sessions and XP of the last 7 days (ADR 0010)', () => {
  const recent = [
    { d: '2026-10-12', xp: 35, n: 3 },
    { d: '2026-10-14', xp: 20, n: 1 },
  ];

  it("is the seven local days that end on the viewer's today, oldest first", () => {
    const bars = recentDayBars(recent, TODAY, TODAY);
    expect(bars.map((b) => b.day)).toEqual(['2026-10-08', '2026-10-09', '2026-10-10', '2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14']);
    expect(bars.map((b) => b.weekday)).toEqual([4, 5, 6, 0, 1, 2, 3]);
    expect(bars.map((b) => b.today)).toEqual([false, false, false, false, false, false, true]);
    expect(bars.every((b) => b.known)).toBe(true);
  });

  it('takes xp and sessions from the list and is 0 for a day that is not in it', () => {
    const bars = recentDayBars(recent, TODAY, TODAY);
    expect(bars.map((b) => b.xp)).toEqual([0, 0, 0, 0, 35, 0, 20]);
    expect(bars.map((b) => b.sessions)).toEqual([0, 0, 0, 0, 3, 0, 1]);
    expect(dayBarTotals(bars)).toEqual({ xp: 55, sessions: 4 });
  });

  it("is 0 after the friend's last active day, even for a day the list names (clock skew)", () => {
    const bars = recentDayBars(recent, '2026-10-12', TODAY);
    expect(bars.map((b) => b.xp)).toEqual([0, 0, 0, 0, 35, 0, 0]);
    expect(bars.map((b) => b.sessions)).toEqual([0, 0, 0, 0, 3, 0, 0]);
  });

  it('is all zero, but known, for a friend who was last active ten days ago', () => {
    const away = [{ d: '2026-10-04', xp: 50, n: 2 }];
    const bars = recentDayBars(away, '2026-10-04', TODAY);
    expect(bars.map((b) => b.xp)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(bars.every((b) => b.known)).toBe(true);
    expect(recentDayBars([], null, TODAY).every((b) => b.known && b.xp === 0 && b.sessions === 0)).toBe(true);
  });

  it('is unknown for every day when the server sent no list (an older server)', () => {
    const bars = recentDayBars(undefined, TODAY, TODAY);
    expect(bars).toHaveLength(7);
    expect(bars.some((b) => b.known)).toBe(false);
    expect(bars.every((b) => b.xp === 0 && b.sessions === 0)).toBe(true);
  });

  it('works across a month and a year boundary', () => {
    const bars = recentDayBars([{ d: '2026-12-31', xp: 10, n: 1 }], '2026-12-31', '2027-01-02');
    expect(bars.map((b) => b.day)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(bars.map((b) => b.xp)).toEqual([0, 0, 0, 0, 10, 0, 0]);
  });
});

describe('dayBarsLabel: the one spoken label of the day bars', () => {
  it('lists the days with activity, oldest first', () => {
    const bars = recentDayBars([{ d: '2026-10-11', xp: 35, n: 3 }, { d: '2026-10-13', xp: 5, n: 1 }], TODAY, TODAY);
    expect(dayBarsLabel(bars)).toBe('יום ראשון: 35 XP, 3 שיעורים; יום שלישי: 5 XP, שיעור אחד');
  });

  it('names only the XP when the sessions are not known (the own profile)', () => {
    const bars = recentDayBars([{ d: '2026-10-11', xp: 35, n: 3 }], TODAY, TODAY);
    expect(dayBarsLabel(bars, false)).toBe('יום ראשון: 35 XP');
  });

  it('says there was no activity when every day is 0', () => {
    expect(dayBarsLabel(recentDayBars([], null, TODAY))).toBe('אין פעילות');
  });
});

describe('the height of a day bar', () => {
  it('scales against the largest day, but never zooms in below 20 XP', () => {
    const bars = (xps: number[]) => xps.map((xp, i) => ({ day: `2026-10-0${i + 1}`, weekday: i, xp, sessions: 0, today: false, known: true }));
    expect(dayBarScale(bars([0, 5, 0, 3, 0, 0, 0]))).toBe(20);
    expect(dayBarScale(bars([0, 5, 80, 3, 0, 0, 0]))).toBe(80);
    expect(dayBarHeight(80, 80)).toBe(DAY_BAR_TRACK);
    expect(dayBarHeight(40, 80)).toBe(DAY_BAR_TRACK / 2);
    expect(dayBarHeight(5, 20)).toBe(18);
  });

  it('is 0 without XP, at least 4 dp with any, and never above the track', () => {
    expect(dayBarHeight(0, 20)).toBe(0);
    expect(dayBarHeight(1, 400)).toBe(4);
    expect(dayBarHeight(500, 400)).toBe(DAY_BAR_TRACK);
  });
});
