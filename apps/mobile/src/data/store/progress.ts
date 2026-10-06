import {
  continueAction as coreContinueAction,
  dailyGoalXp,
  displayStreak,
  emptyChallengeState,
  emptyStreak,
  PACE_LOOKBACK_DAYS,
  recordActivity,
  type CardJson,
  type ContinueAction,
  type PathState,
  type PathStep,
  type SessionSummary,
  type StreakState,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { buildPath } from '../content';
import { loadChallengeState, loadLatencyHistory } from '../deviceState';
import { newId } from '../ids';
import { bootContent } from '../packs/boot';
import { ensureBaseline, loadNextIndex, writeSession } from '../persist';
import { defaultPrefs, type LessonProgress, type ProgressRepo, type UserPrefs } from '../repo';
import { loadContentState, publishStatus, resetContentSync, settlePath } from './contentSync';
import { getRepo, goalFor, loadCardSnapshot, loadRecentXpDays, loadXpHistory, today, type CardSnapshot } from './helpers';
import { outcomeOf, type SessionOutcome } from './outcome';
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
  /** Number of items whose card is due. */
  dueCount: number;
  /**
   * Importance-weighted due count (ADR 0008 §2): the sum of `w / 1.5` over the due items, so a due everyday word counts
   * more than a due rare one (tier 3 counts exactly 1). `continueAction()` starts a review at 10. Computed wherever
   * `dueCount` is.
   */
  reviewPressure: number;
  /** Number of items with an FSRS card, i.e. learned (null until first computed). */
  learnedCount: number;
  /**
   * FSRS stability in days per learned item (items without a card are absent). Transliteration fading (ADR 0008 §4): when
   * the global setting is "auto" (`prefs.translit === null`) an item's transliteration is hidden once
   * `(cardStability[id] ?? 0) >= TRANSLIT_FADE_STABILITY_DAYS` (21, from core); a tap reveals it, and an explicit
   * on or off setting always wins. `shouldHideTranslit(card, translit)` in core is the same rule on a card.
   */
  cardStability: Record<string, number>;
  /**
   * Every card by item id, from the same read as the numbers above. Internal: `sessionOptionsFor` builds the warm-up
   * from it. Screens should select `cardStability`, `dueCount` or `reviewPressure`, not this.
   */
  cards: Record<string, CardJson>;
  lessonProgress: Record<string, LessonProgress>;

  init(): Promise<void>;
  /**
   * A finished path lesson: FSRS grades (each card scheduled for its importance tier) + XP v2 + streak day + completes the
   * path step (replays change nothing on the path) + folds the skill outcomes into the challenge state and appends the
   * answer times to the latency history. All of it in one transaction. Returns what the learner earned.
   */
  recordLessonResult(input: RecordLessonInput): Promise<SessionOutcome>;
  /**
   * A finished unit checkpoint: FSRS grades + XP (15 for a pass, 5 for a try that failed, ADR 0008 §5) + streak day.
   * The path step is completed, and the path advances, ONLY when `result.checkpoint.passed` (>= 70%); a failed try
   * leaves the path where it was and can be repeated without limit. The outcome carries the `checkpoint` verdict, whose
   * `missedItems` feed `startTargetedReview`.
   */
  recordCheckpointResult(input: RecordCheckpointInput): Promise<SessionOutcome>;
  /** Recomputes dueCount / reviewPressure / learnedCount / cardStability from the repo. */
  refreshDue(now?: Date): Promise<void>;
  /**
   * Recomputes everything that depends on the current day (today's XP and goal, pace and history windows, due and
   * learned counts) from the repo. Called when the app returns to the foreground and when the local day changes;
   * the displayed streak follows because `displayedStreak` is read against the clock on every store update.
   */
  refreshDay(now?: Date): Promise<void>;
  /** The Continue button's destination. A review starts when `reviewPressure` (not the raw `dueCount`) reaches 10. */
  continueAction(now?: Date): ContinueAction;
  /** Streak to display now (0 once a full day was missed). */
  displayedStreak(now?: Date): number;
  resetProgress(): Promise<void>;
};

/** The store fields that follow from one read of the cards. */
function cardPatch(snap: CardSnapshot) {
  const { cards, dueCount, reviewPressure, learnedCount, cardStability } = snap;
  return { cards, dueCount, reviewPressure, learnedCount, cardStability };
}

/** The numbers every finished session re-reads from the repo (and `init` / `refreshDay` too). */
async function loadNumbers(r: ProgressRepo, now: Date, dailyGoalMinutes: UserPrefs['dailyGoalMinutes']) {
  const [todayXp, totalXp, recentXpDays, xpHistory, goalXp, snap] = await Promise.all([
    r.xpOnDay(today(now)),
    r.totalXp(),
    loadRecentXpDays(r, now),
    loadXpHistory(r, now),
    goalFor(r, dailyGoalMinutes, now),
    loadCardSnapshot(r, now),
  ]);
  return { todayXp, totalXp, recentXpDays, xpHistory, goalXp, ...cardPatch(snap) };
}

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
  reviewPressure: 0,
  learnedCount: 0,
  cardStability: {},
  cards: {},
  lessonProgress: {},

  async init() {
    set({ initError: undefined });
    try {
      // First, so downloaded packs are applied before the path is built from the course.
      await bootContent();
      const r = getRepo();
      const now = new Date();
      const storedPath = await r.getPath();
      const steps = buildPath(storedPath.includeSection0);
      // First launch after the event log shipped: snapshot the legacy tables once. A failure stops init (retry
      // screen), because playing without a baseline would leave the pre-sync progress out of the log for good.
      const baseline = await ensureBaseline(r, steps, now, newId);
      if (baseline.dropped.length > 0) console.warn('[init] baseline left out values the server would reject', baseline.dropped);
      const nextIndex = await loadNextIndex(r, steps);
      const [prefs, streak, progress, challengeState, latencyHistory, content] = await Promise.all([
        r.loadPrefs(),
        r.getStreak(),
        r.getLessonProgress(),
        loadChallengeState(r),
        loadLatencyHistory(r),
        loadContentState(r),
      ]);
      set({
        ready: true,
        ...(await loadNumbers(r, now, prefs.dailyGoalMinutes)),
        prefs,
        steps,
        path: { nextIndex },
        streak,
        challengeState,
        latencyHistory,
        lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
        ...content,
      });
      // Non-blocking: the app is usable at once, the downloads follow (a no-op without an apiBaseUrl, on web, offline).
      get().scheduleContentRefresh(now);
    } catch (e) {
      console.warn('[init] failed', e);
      set({ initError: (e instanceof Error ? e.message : String(e)) || 'Unknown error' });
    }
  },

  async recordLessonResult({ lessonId, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const steps = get().steps;
    const written = await writeSession(r, {
      target: { kind: 'lesson', lessonId },
      result,
      now,
      day,
      eventId: newId(),
      streak,
      steps,
      includeSection0: get().prefs.includeSection0,
      challengeMode: get().prefs.challenge,
    });
    const outcome = outcomeOf(written, get());

    const [numbers, progress] = await Promise.all([loadNumbers(r, now, get().prefs.dailyGoalMinutes), r.getLessonProgress()]);
    set((s) => ({
      streak,
      // `written.nextIndex` is an index into `steps`; a content update may have replaced them meanwhile (settled below).
      ...(s.steps === steps ? { path: { nextIndex: written.nextIndex } } : {}),
      ...numbers,
      lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
      ...(written.challenge ? { challengeState: written.challenge.after } : {}),
      ...(written.latencyHistory ? { latencyHistory: written.latencyHistory } : {}),
    }));
    if (get().steps !== steps) await settlePath();
    get().scheduleContentRefresh(now); // the frontier moved: fetch what is now ahead
    return outcome;
  },

  async recordCheckpointResult({ unitId, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const steps = get().steps;
    const written = await writeSession(r, {
      target: { kind: 'checkpoint', unitId },
      result,
      now,
      day,
      eventId: newId(),
      streak,
      steps,
      includeSection0: get().prefs.includeSection0,
      challengeMode: get().prefs.challenge,
    });
    const numbers = await loadNumbers(r, now, get().prefs.dailyGoalMinutes);
    set((s) => ({ streak, ...(s.steps === steps ? { path: { nextIndex: written.nextIndex } } : {}), ...numbers }));
    if (get().steps !== steps) await settlePath();
    get().scheduleContentRefresh(now);
    return outcomeOf(written, get());
  },

  async refreshDue(now = new Date()) {
    set(cardPatch(await loadCardSnapshot(getRepo(), now)));
  },

  async refreshDay(now = new Date()) {
    if (!get().ready) return;
    set(await loadNumbers(getRepo(), now, get().prefs.dailyGoalMinutes));
  },

  continueAction() {
    const { steps, path, dueCount, reviewPressure } = get();
    return coreContinueAction({ path: steps, state: path, dueReviewCount: dueCount, reviewPressure });
  },

  displayedStreak(now = new Date()) {
    return displayStreak(get().streak, today(now));
  },

  async resetProgress() {
    await getRepo().resetAll();
    resetContentSync();
    set({
      removedUnits: [],
      downloadOnCellular: false,
      contentKeep: {},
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
      reviewPressure: 0,
      learnedCount: 0,
      cardStability: {},
      cards: {},
      challengeState: emptyChallengeState(),
      latencyHistory: [],
      reviewLesson: undefined,
      reviewIsExtra: false,
      lessonProgress: {},
    });
    publishStatus();
  },
});
