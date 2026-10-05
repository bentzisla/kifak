import { lessonOrder, type Lesson } from '@app/content-schema';
import {
  buildReviewLesson,
  completeStep,
  dueItems,
  pickExtraPracticeItems,
  pickPracticeItems,
  reviewXp,
  continueAction as coreContinueAction,
  ADAPTIVE_GOAL_DAYS,
  XP_HISTORY_DAYS,
  adaptiveGoalXp,
  addLocalDays,
  dailyGoalXp,
  daysEndingOn,
  displayStreak,
  lessonXp,
  emptyStreak,
  newCard,
  PACE_LOOKBACK_DAYS,
  recordActivity,
  review,
  toLocalDay,
  type CardJson,
  type ContinueAction,
  type PathState,
  type PathStep,
  type SessionSummary,
  type StreakState,
} from '@app/core';
import { getCalendars } from 'expo-localization';
import { create } from 'zustand';

import { buildPath, course, lexicon, setContentGender } from './content';
import { createRepo, defaultPrefs, type LessonProgress, type ProgressRepo, type UserPrefs } from './repo';

const FALLBACK_TIME_ZONE = 'Asia/Jerusalem';

/** Device time zone (IANA), falling back to Asia/Jerusalem. */
export function deviceTimeZone(): string {
  try {
    return getCalendars()[0]?.timeZone ?? FALLBACK_TIME_ZONE;
  } catch {
    return FALLBACK_TIME_ZONE;
  }
}

export type RecordReviewInput = {
  lessonId: string;
  result: SessionSummary;
  now: Date;
};

/** Every lesson of the course as it reads now: `course` is rebuilt when the learner's gender changes, so never cache this. */
const allLessons = (): Lesson[] => course.units.flatMap((u) => u.lessonsData);

export type RecordCheckpointInput = {
  unitId: string;
  stepIndex: number;
  result: SessionSummary;
  now: Date;
};

export type RecordLessonInput = {
  lessonId: string;
  /** Index of the lesson in `steps` (the path step being played). */
  stepIndex: number;
  result: SessionSummary;
  now: Date;
};

type AppState = {
  ready: boolean;
  /** Why `init()` failed (cleared when it is retried); the app shows a retry screen while this is set. */
  initError?: string;
  prefs: UserPrefs;
  /** Linear path steps for the current prefs. */
  steps: PathStep[];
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
  /** The synthetic lesson of the review in progress (set by `startReview`). */
  reviewLesson?: Lesson;
  /** True when the current review is "extra practice" (nothing was due). */
  reviewIsExtra: boolean;
  lessonProgress: Record<string, LessonProgress>;

  init(): Promise<void>;
  completeOnboarding(prefs: Partial<UserPrefs>): Promise<void>;
  updatePrefs(partial: Partial<UserPrefs>): Promise<void>;
  recordLessonResult(input: RecordLessonInput): Promise<void>;
  /** Unit checkpoint: FSRS grades + XP + streak day + completes the path step (replays change nothing on the path). */
  recordCheckpointResult(input: RecordCheckpointInput): Promise<void>;
  /**
   * Builds the review session: the most overdue due items (<= 15); when nothing is due but items were learned,
   * "extra practice" on the weakest learned items. Only items the learner has learned, tested in lessons they have
   * played. Returns undefined when nothing is learned (or no exercise exists).
   */
  startReview(now: Date): Promise<Lesson | undefined>;
  /** FSRS grades + review XP + streak day. Never advances the path. */
  recordReviewResult(input: RecordReviewInput): Promise<void>;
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

let repo: ProgressRepo | null = null;
function getRepo(): ProgressRepo {
  return (repo ??= createRepo());
}

const today = (now: Date): string => toLocalDay(now, deviceTimeZone());

/** Local days before today, oldest → newest, length `count`. Calendar arithmetic, so a 23 h or 25 h DST day is not skipped. */
function daysBefore(now: Date, count: number): string[] {
  return daysEndingOn(addLocalDays(today(now), -1), count);
}

/** Sparse XP totals for the profile graph window (idle days are filled with 0 in core). */
async function loadXpHistory(r: ProgressRepo, now: Date): Promise<Record<string, number>> {
  return r.xpByDay(addLocalDays(today(now), -(XP_HISTORY_DAYS - 1)));
}

/** Today's goal in XP: the chosen minutes, adapted to the XP of the last days (see `adaptiveGoalXp`). */
async function goalFor(r: ProgressRepo, minutes: UserPrefs['dailyGoalMinutes'], now: Date): Promise<number> {
  const days = daysBefore(now, ADAPTIVE_GOAL_DAYS);
  const byDay = await r.xpByDay(days[0]!);
  return adaptiveGoalXp(minutes, days.map((d) => byDay[d] ?? 0));
}

/** XP per day for the pace lookback window (oldest → newest). */
async function loadRecentXpDays(r: ProgressRepo, now: Date): Promise<number[]> {
  const days = daysBefore(now, PACE_LOOKBACK_DAYS);
  const byDay = await r.xpByDay(days[0]!);
  return days.map((d) => byDay[d] ?? 0);
}

/** Lessons the learner has played: path lessons before the current step, plus replays (any lesson with progress). */
function playedLessons(steps: readonly PathStep[], nextIndex: number, progress: Record<string, LessonProgress>): Lesson[] {
  const ids = new Set(Object.keys(progress));
  steps.forEach((step, i) => {
    if (i < nextIndex && step.kind === 'lesson') ids.add(step.lessonId);
  });
  return allLessons().filter((l) => ids.has(l.id));
}

/**
 * Applies the session's FSRS grades. `existingOnly` (reviews) skips items that have no card yet, so a review never
 * starts tracking something the learner was not taught; lessons and checkpoints create cards as they go.
 */
async function gradeItems(
  r: ProgressRepo,
  result: SessionSummary,
  now: Date,
  { existingOnly = false }: { existingOnly?: boolean } = {},
): Promise<void> {
  if (result.itemGrades.length === 0) return;
  const cards = await r.getCards([...new Set(result.itemGrades.map((g) => g.itemId))]);
  const grades = existingOnly ? result.itemGrades.filter(({ itemId }) => cards[itemId]) : result.itemGrades;
  const updates = grades.map(({ itemId, grade }) => {
    const base: CardJson = cards[itemId] ?? newCard(now);
    return { itemId, card: review(base, grade, now) };
  });
  if (updates.length > 0) await r.upsertCards(updates);
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  initError: undefined,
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

  async init() {
    set({ initError: undefined });
    try {
      const r = getRepo();
      const now = new Date();
      const [prefs, storedPath, streak, todayXp, totalXp, dueCount, progress, recentXpDays, xpHistory] = await Promise.all([
        r.loadPrefs(),
        r.getPath(),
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
        steps: buildPath(storedPath.includeSection0),
        path: { nextIndex: storedPath.nextIndex },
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

  async completeOnboarding(partial) {
    const prefs: UserPrefs = { ...get().prefs, ...partial, onboarded: true };
    const r = getRepo();
    await r.savePrefs(prefs);
    await r.setPath({ nextIndex: 0, includeSection0: prefs.includeSection0 });
    set({ prefs, steps: buildPath(prefs.includeSection0), path: { nextIndex: 0 } });
  },

  async updatePrefs(partial) {
    const prefs: UserPrefs = { ...get().prefs, ...partial };
    await getRepo().savePrefs(prefs);
    set({ prefs, goalXp: await goalFor(getRepo(), prefs.dailyGoalMinutes, new Date()) });
  },

  async recordLessonResult({ lessonId, stepIndex, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const path = completeStep(get().path, stepIndex, get().steps);

    await r.recordLessonCompletion({ lessonId, accuracy: result.accuracy, now });
    await r.appendXp({ amount: result.xp, source: 'lesson', localDay: day });
    await r.setStreak(streak);
    await gradeItems(r, result, now);
    await r.setPath({ nextIndex: path.nextIndex, includeSection0: get().prefs.includeSection0 });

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

  async recordCheckpointResult({ stepIndex, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const path = completeStep(get().path, stepIndex, get().steps);
    await r.appendXp({ amount: lessonXp({ accuracy: result.accuracy, speakCount: 0 }), source: 'lesson', localDay: day });
    await r.setStreak(streak);
    await gradeItems(r, result, now);
    await r.setPath({ nextIndex: path.nextIndex, includeSection0: get().prefs.includeSection0 });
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

  async startReview(now) {
    const r = getRepo();
    const cards = await r.getCards();
    const states = Object.entries(cards).map(([itemId, card]) => ({ itemId, card }));
    // Clear any earlier review so a failed build can never replay a stale one.
    if (states.length === 0) {
      set({ reviewLesson: undefined });
      return undefined;
    }
    const due = pickPracticeItems(states, now);
    const extra = due.length === 0;
    const picked = extra ? pickExtraPracticeItems(states) : due;
    const { steps, path, lessonProgress } = get();
    const lesson = buildReviewLesson({
      items: picked.map((p) => p.itemId),
      lessons: playedLessons(steps, path.nextIndex, lessonProgress),
      learned: new Set(Object.keys(cards)),
      lexicon,
      lessonOrder: lessonOrder(course),
      seedOrNow: now,
      day: today(now),
      enabledKinds: course.course.enabledExerciseKinds,
    });
    if (lesson.exercises.length === 0) {
      set({ reviewLesson: undefined });
      return undefined;
    }
    set({ reviewLesson: lesson, reviewIsExtra: extra, dueCount: dueItems(states, now).length, learnedCount: states.length });
    return lesson;
  },

  async recordReviewResult({ result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    await r.appendXp({ amount: reviewXp(), source: 'review', localDay: day });
    await r.setStreak(streak);
    await gradeItems(r, result, now, { existingOnly: true });
    set({ streak });
    await get().refreshDue(now);
    const [todayXp, totalXp, recentXpDays, xpHistory, goalXp] = await Promise.all([
      r.xpOnDay(day),
      r.totalXp(),
      loadRecentXpDays(r, now),
      loadXpHistory(r, now),
      goalFor(r, get().prefs.dailyGoalMinutes, now),
    ]);
    set({ todayXp, totalXp, recentXpDays, xpHistory, goalXp });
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
}));

// Learner-gendered Hebrew in content follows the saved gender (ADR 0004).
setContentGender(useAppStore.getState().prefs.addressGender);
useAppStore.subscribe((s) => setContentGender(s.prefs.addressGender));
