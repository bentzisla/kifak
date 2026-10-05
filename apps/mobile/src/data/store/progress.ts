import {
  continueAction as coreContinueAction,
  dailyGoalXp,
  displayStreak,
  emptyStreak,
  PACE_LOOKBACK_DAYS,
  recordActivity,
  type ContinueAction,
  type PathState,
  type PathStep,
  type SessionSummary,
  type StreakState,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { buildPath } from '../content';
import { newId } from '../ids';
import { ensureBaseline, loadNextIndex, writeSession } from '../persist';
import { defaultPrefs, type LessonProgress } from '../repo';
import { getRepo, goalFor, loadRecentXpDays, loadXpHistory, today } from './helpers';
import type { AppState } from './types';

export type RecordCheckpointInput = {
  unitId: string;
  /** Not read any more: the step is identified by `unitId` (kept so callers do not change). */
  stepIndex: number;
  result: SessionSummary;
  now: Date;
};

export type RecordLessonInput = {
  lessonId: string;
  /** Not read any more: the step is identified by `lessonId` (kept so callers do not change). */
  stepIndex: number;
  result: SessionSummary;
  now: Date;
};

/** Path, streak, XP and lesson progress: what the learner has done and the numbers derived from it. */
export type ProgressSlice = {
  ready: boolean;
  /** Why `init()` failed (cleared when it is retried); the app shows a retry screen while this is set. */
  initError?: string;
  /** Linear path steps for the current prefs. */
  steps: PathStep[];
  /** Where the learner is on `steps`: derived from the completed step ids, never stored as an index. */
  path: PathState;
  /** Raw streak; use `displayedStreak()` for the value to show today. */
  streak: StreakState;
  todayXp: number;
  /** Today's goal in XP, adapted to recent days. */
  goalXp: number;
  /** Sum of the whole xp_log. */
  totalXp: number;
  /**
   * XP totals for each of the last `PACE_LOOKBACK_DAYS` calendar days before today (oldest → newest).
   * Idle days are 0. Used for pace-based time-to-B2.
   */
  recentXpDays: number[];
  /** Sparse XP per local day for the last `XP_HISTORY_DAYS` (idle days omitted). */
  xpHistory: Record<string, number>;
  dueCount: number;
  /** Number of items with an FSRS card, i.e. learned (null until first computed). */
  learnedCount: number;
  lessonProgress: Record<string, LessonProgress>;

  init(): Promise<void>;
  recordLessonResult(input: RecordLessonInput): Promise<void>;
  /** Unit checkpoint: FSRS grades + XP + streak day + completes the path step (replays change nothing on the path). */
  recordCheckpointResult(input: RecordCheckpointInput): Promise<void>;
  /** Recomputes dueCount / learnedCount from the repo. */
  refreshDue(now?: Date): Promise<void>;
  /**
   * Recomputes everything that depends on the current day (today's XP and goal, pace and history windows, due and
   * learned counts) from the repo. Called when the app returns to the foreground and when the local day changes;
   * the displayed streak follows because `displayedStreak` is read against the clock on every store update.
   */
  refreshDay(now?: Date): Promise<void>;
  continueAction(now?: Date): ContinueAction;
  /** Streak to display now (0 once a full day was missed). */
  displayedStreak(now?: Date): number;
  resetProgress(): Promise<void>;
};

export const createProgressSlice: StateCreator<AppState, [], [], ProgressSlice> = (set, get) => ({
  ready: false,
  initError: undefined,
  steps: buildPath(defaultPrefs.includeSection0),
  path: { nextIndex: 0 },
  streak: emptyStreak,
  todayXp: 0,
  goalXp: dailyGoalXp(defaultPrefs.dailyGoalMinutes),
  totalXp: 0,
  recentXpDays: Array.from({ length: PACE_LOOKBACK_DAYS }, () => 0),
  xpHistory: {},
  dueCount: 0,
  learnedCount: 0,
  lessonProgress: {},

  async init() {
    set({ initError: undefined });
    try {
      const r = getRepo();
      const now = new Date();
      const storedPath = await r.getPath();
      const steps = buildPath(storedPath.includeSection0);
      // First launch after the event log shipped: snapshot the legacy tables once. A failure stops init (retry
      // screen), because playing without a baseline would leave the pre-sync progress out of the log for good.
      const baseline = await ensureBaseline(r, steps, now, newId);
      if (baseline.dropped.length > 0) console.warn('[init] baseline left out values the server would reject', baseline.dropped);
      const nextIndex = await loadNextIndex(r, steps);
      const [prefs, streak, todayXp, totalXp, dueCount, progress, recentXpDays, xpHistory] = await Promise.all([
        r.loadPrefs(),
        r.getStreak(),
        r.xpOnDay(today(now)),
        r.totalXp(),
        r.countDue(now),
        r.getLessonProgress(),
        loadRecentXpDays(r, now),
        loadXpHistory(r, now),
      ]);
      const learnedCount = await r.countCards();
      const goalXp = await goalFor(r, prefs.dailyGoalMinutes, now);
      set({
        ready: true,
        goalXp,
        learnedCount,
        prefs,
        steps,
        path: { nextIndex },
        streak,
        todayXp,
        totalXp,
        recentXpDays,
        xpHistory,
        dueCount,
        lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
      });
    } catch (e) {
      console.warn('[init] failed', e);
      set({ initError: (e instanceof Error ? e.message : String(e)) || 'Unknown error' });
    }
  },

  async recordLessonResult({ lessonId, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const { nextIndex } = await writeSession(r, {
      target: { kind: 'lesson', lessonId },
      result,
      now,
      day,
      eventId: newId(),
      streak,
      steps: get().steps,
      includeSection0: get().prefs.includeSection0,
    });
    const path = { nextIndex };

    const [todayXp, totalXp, dueCount, progress, learnedCount, recentXpDays, xpHistory] = await Promise.all([
      r.xpOnDay(day),
      r.totalXp(),
      r.countDue(now),
      r.getLessonProgress(),
      r.countCards(),
      loadRecentXpDays(r, now),
      loadXpHistory(r, now),
    ]);
    const goalXp = await goalFor(r, get().prefs.dailyGoalMinutes, now);
    set({
      streak,
      path,
      todayXp,
      goalXp,
      totalXp,
      recentXpDays,
      xpHistory,
      dueCount,
      learnedCount,
      lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
    });
  },

  async recordCheckpointResult({ unitId, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const { nextIndex } = await writeSession(r, {
      target: { kind: 'checkpoint', unitId },
      result,
      now,
      day,
      eventId: newId(),
      streak,
      steps: get().steps,
      includeSection0: get().prefs.includeSection0,
    });
    const path = { nextIndex };
    const [todayXp, totalXp, dueCount, learnedCount, recentXpDays, xpHistory] = await Promise.all([
      r.xpOnDay(day),
      r.totalXp(),
      r.countDue(now),
      r.countCards(),
      loadRecentXpDays(r, now),
      loadXpHistory(r, now),
    ]);
    set({
      streak,
      path,
      todayXp,
      totalXp,
      recentXpDays,
      xpHistory,
      dueCount,
      learnedCount,
      goalXp: await goalFor(r, get().prefs.dailyGoalMinutes, now),
    });
  },

  async refreshDue(now = new Date()) {
    const r = getRepo();
    const [dueCount, learnedCount] = await Promise.all([r.countDue(now), r.countCards()]);
    set({ dueCount, learnedCount });
  },

  async refreshDay(now = new Date()) {
    if (!get().ready) return;
    const r = getRepo();
    const [todayXp, goalXp, recentXpDays, xpHistory, dueCount, learnedCount] = await Promise.all([
      r.xpOnDay(today(now)),
      goalFor(r, get().prefs.dailyGoalMinutes, now),
      loadRecentXpDays(r, now),
      loadXpHistory(r, now),
      r.countDue(now),
      r.countCards(),
    ]);
    set({ todayXp, goalXp, recentXpDays, xpHistory, dueCount, learnedCount });
  },

  continueAction() {
    const { steps, path, dueCount } = get();
    return coreContinueAction({ path: steps, state: path, dueReviewCount: dueCount });
  },

  displayedStreak(now = new Date()) {
    return displayStreak(get().streak, today(now));
  },

  async resetProgress() {
    await getRepo().resetAll();
    set({
      prefs: { ...defaultPrefs },
      steps: buildPath(defaultPrefs.includeSection0),
      path: { nextIndex: 0 },
      streak: emptyStreak,
      todayXp: 0,
      goalXp: dailyGoalXp(defaultPrefs.dailyGoalMinutes),
      totalXp: 0,
      recentXpDays: Array.from({ length: PACE_LOOKBACK_DAYS }, () => 0),
      xpHistory: {},
      dueCount: 0,
      learnedCount: 0,
      reviewLesson: undefined,
      reviewIsExtra: false,
      lessonProgress: {},
    });
  },
});
