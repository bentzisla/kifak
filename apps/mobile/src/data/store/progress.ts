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
  type StepId,
  type StreakState,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { setAccountOwner } from '../accountOwner';
import { buildPath } from '../content';
import { newId } from '../ids';
import { bootContent } from '../packs/boot';
import { writeSession } from '../persist';
import { defaultPrefs, type LessonProgress } from '../repo';
import { activeStoreId, restoreActiveStore } from '../stores';
import { noteUsage, resetKeepingUsageConsent } from '../usage';
import { clearVoiceRecordings } from '../voice';
import { publishStatus, resetContentSync, settlePath } from './contentSync';
import { afterSaved, getRepo, loadCardSnapshot, today } from './helpers';
import { cardPatch, loadNumbers, loadStoreState } from './load';
import { loadDerivedSignals } from './signals';
import { levelClosedPatch, outcomeOf, type SessionOutcome } from './outcome';
import { catchUpGateState } from './catchUp';
import { pathLineState } from './pathLine';
import { sectionRefreshState } from './refresh';
import { reviewStepState } from './reviewStep';
import { startSyncing, stopSyncing, syncingAs } from './syncRuntime';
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
  /** `false`: a deep-lesson chapter that was not passed grades and earns XP but completes no step (ADR 0026 §4). */
  completes?: boolean;
  /** ADR 0029 §1: the lesson's active time in seconds, when the player measured it from the start. */
  activeSeconds?: number;
  /**
   * ADR 0029 §2: the lesson is noted in the anonymous usage log (only when the build sends it and the learner's switch
   * is on), with the speaking and listening exercises it left out (core `skippedKinds`). Absent: not noted (a deep
   * chapter, the e2e harness).
   */
  usage?: { skipped: Record<string, number> };
};

export type RecordLessonLeftInput = {
  lessonId: string;
  now: Date;
  /** The authored index of the exercise on screen; absent on a warm-up or a remedy card. */
  leftAt?: number;
  activeSeconds?: number;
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
  /** The learner's last measured lesson times in seconds, oldest first (ADR 0029 §1): the level estimate averages them. */
  lessonSeconds: number[];
  /** Sparse XP per local day for the last `XP_HISTORY_DAYS` (idle days omitted). */
  xpHistory: Record<string, number>;
  /** Number of items whose card is due. */
  dueCount: number;
  /**
   * Importance-weighted due count (ADR 0008 §2): the sum of `w / 1.5` over the due items, so a due everyday word counts
   * more than a due rare one (tier 3 counts exactly 1). Computed wherever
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
  /**
   * The section refreshes the learner has finished (ADR 0009 §3): the step id that ends each refreshed section, with
   * when. Derived from the event log (`deriveSectionRefreshes`), so it survives a restart and arrives with a sync.
   * `sectionRefreshState` reads it to keep the next section shut until the refresh is done.
   */
  sectionRefreshes: Record<StepId, string>;

  init(): Promise<void>;
  /**
   * The record actions reject only when NOTHING of the session was saved (the write is one transaction; what follows
   * it only re-reads numbers and never rejects), so calling one again after a rejection cannot count it twice.
   *
   * A finished path lesson: FSRS grades (each card scheduled for its importance tier) + XP v2 + streak day + completes the
   * path step (replays change nothing on the path) + folds the skill outcomes into the challenge state, appends the
   * answer times to the latency history and the lesson's run to `recentLessonRuns` (the "jump ahead" offer). All of it in
   * one transaction. Returns what the learner earned.
   */
  recordLessonResult(input: RecordLessonInput): Promise<SessionOutcome>;
  /**
   * The learner left a lesson through the exit dialog. Nothing of the lesson is saved (its answers are lost, as the
   * dialog says); the only trace is one line in the anonymous usage log (ADR 0029 §2: which lesson, at which exercise),
   * and only when the build sends it and the switch is on. Never rejects.
   */
  recordLessonLeft(input: RecordLessonLeftInput): Promise<void>;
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
  /**
   * The Continue button's destination: the section refresh while its gate is closed (ADR 0009 §3), a review step (ADR
   * 0019 §2), a catch-up lesson the next lesson needs (ADR 0023 §4), an extension lesson of a level the learner put in the
   * path (ADR 0036 §6), else the next path step. Due reviews never come first (ADR 0009 §2, withdrawn); they are on the Practice tab.
   */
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
  lessonSeconds: [],
  xpHistory: {},
  dueCount: 0,
  reviewPressure: 0,
  learnedCount: 0,
  cardStability: {},
  cards: {},
  lessonProgress: {},
  sectionRefreshes: {},

  async init() {
    set({ initError: undefined });
    try {
      // First, so downloaded packs are applied before the path is built from the course.
      await bootContent();
      // Which local store is the active one (the device-level pointer), before anything is read from it.
      await restoreActiveStore();
      const now = new Date();
      set(await loadStoreState(getRepo(), now));
      // Non-blocking: the app is usable at once, the downloads and the sync follow (both no-ops when they are not configured).
      get().scheduleContentRefresh(now);
      void get().syncNow('init');
    } catch (e) {
      console.warn('[init] failed', e);
      set({ initError: (e instanceof Error ? e.message : String(e)) || 'Unknown error' });
    }
  },

  async recordLessonResult({ lessonId, result, now, completes, activeSeconds, usage }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const steps = get().steps;
    const before = get().path;
    const written = await writeSession(r, {
      target: { kind: 'lesson', lessonId },
      result,
      now,
      dayOf: today,
      day,
      eventId: newId(),
      streak,
      steps,
      includeSection0: get().prefs.includeSection0,
      challengeMode: get().prefs.challenge,
      ...(completes === false ? { completes } : {}),
      ...(activeSeconds !== undefined ? { activeSeconds } : {}),
    });
    // Saved: from here on nothing rejects (see `afterSaved`).
    const outcome = { ...outcomeOf(written, get()), ...levelClosedPatch(steps, before, written) };
    set((s) => ({
      streak,
      // `written.nextIndex` is an index into `steps`; a content update may have replaced them meanwhile (settled below).
      ...(s.steps === steps ? { path: { nextIndex: written.nextIndex, newBefore: written.newBefore } } : {}),
      ...(written.challenge ? { challengeState: written.challenge.after } : {}),
      ...(written.latencyHistory ? { latencyHistory: written.latencyHistory } : {}),
      ...(written.lessonRuns ? { recentLessonRuns: written.lessonRuns } : {}),
      ...(written.lessonSeconds ? { lessonSeconds: written.lessonSeconds } : {}),
    }));
    await afterSaved('lesson', async () => {
      const [numbers, progress] = await Promise.all([loadNumbers(r, now, get().prefs.dailyGoalMinutes), r.getLessonProgress()]);
      set({ ...numbers, lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])) });
      if (get().steps !== steps) await settlePath();
    });
    if (usage) {
      await noteUsage(
        r,
        day,
        { type: 'lesson', lessonId, firstTryShare: result.accuracy, ...(activeSeconds !== undefined ? { activeSeconds } : {}), ...(result.latencies ? { latencies: result.latencies } : {}), skipped: usage.skipped },
        get().todayXp >= get().goalXp,
      );
    }
    get().scheduleContentRefresh(now); // the frontier moved: fetch what is now ahead
    get().scheduleSync();
    return outcome;
  },

  async recordLessonLeft({ lessonId, now, leftAt, activeSeconds }) {
    await noteUsage(
      getRepo(),
      today(now),
      { type: 'left', lessonId, ...(leftAt !== undefined ? { leftAt } : {}), ...(activeSeconds !== undefined ? { activeSeconds } : {}) },
      get().todayXp >= get().goalXp,
    );
  },

  async recordCheckpointResult({ unitId, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const steps = get().steps;
    const before = get().path;
    const written = await writeSession(r, {
      target: { kind: 'checkpoint', unitId },
      result,
      now,
      dayOf: today,
      day,
      eventId: newId(),
      streak,
      steps,
      includeSection0: get().prefs.includeSection0,
      challengeMode: get().prefs.challenge,
    });
    // Saved: from here on nothing rejects (see `afterSaved`).
    set((s) => ({ streak, ...(s.steps === steps ? { path: { nextIndex: written.nextIndex, newBefore: written.newBefore } } : {}) }));
    await afterSaved('checkpoint', async () => {
      set(await loadNumbers(r, now, get().prefs.dailyGoalMinutes));
      if (get().steps !== steps) await settlePath();
    });
    get().scheduleContentRefresh(now);
    get().scheduleSync();
    return { ...outcomeOf(written, get()), ...levelClosedPatch(steps, before, written) };
  },

  async refreshDue(now = new Date()) {
    const r = getRepo();
    const [snap, signals] = await Promise.all([loadCardSnapshot(r, now), loadDerivedSignals(r, now)]);
    set({ ...cardPatch(snap), ...signals });
  },

  async refreshDay(now = new Date()) {
    if (!get().ready) return;
    set(await loadNumbers(getRepo(), now, get().prefs.dailyGoalMinutes));
  },

  continueAction(now = new Date()) {
    const state = get();
    return coreContinueAction({
      path: state.steps,
      state: state.path,
      sectionRefresh: sectionRefreshState(state, now).gate,
      reviewStep: reviewStepState(state, now).gate,
      catchUp: catchUpGateState(state),
      extras: pathLineState(state).gate,
    });
  },

  displayedStreak(now = new Date()) {
    return displayStreak(get().streak, today(now));
  },

  async resetProgress() {
    const r = getRepo();
    // A sync on the wire now would answer for the log that is about to go: its cursor in the emptied store would skip
    // the account's whole history for good (audit DATA-01). So syncing stops first (what is in flight is dropped) and
    // starts again, from no cursor, once the store is empty.
    const owner = syncingAs();
    if (owner !== null) await stopSyncing();
    try {
      // Everything goes, the usage log and its analytics id included; only the learner's "off" for usage data stays.
      await resetKeepingUsageConsent(r);
      // The learner's own recordings go with the progress (ADR 0016 §4).
      await clearVoiceRecordings(activeStoreId());
      // `resetAll` also forgot who owns the store. A learner who is signed in stays the owner (the progress is in their
      // account and comes back with the next sync); a guest store, or one whose session expired, is a guest store again.
      if (owner !== null) await setAccountOwner(r, owner);
      resetContentSync();
      set({
        accountOwner: owner,
        lastSyncAt: null,
        lastSyncStats: undefined,
        unsyncedCount: 0,
        rejectedCount: 0,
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
        lessonSeconds: [],
        xpHistory: {},
        dueCount: 0,
        reviewPressure: 0,
        learnedCount: 0,
        cardStability: {},
        cards: {},
        challengeState: emptyChallengeState(),
        latencyHistory: [],
        recentLessonRuns: [],
        reviewLesson: undefined,
        reviewIsExtra: false,
        reviewOrigin: { kind: 'practice' },
        lessonProgress: {},
        sectionRefreshes: {},
        mistakes: [],
        confusionPairs: [],
        introduced: new Set<string>(),
        proven: new Set<string>(),
        spoken: new Set<string>(),
        remedyShown: [],
        remedyRequests: [],
        cardFeedback: [],
        extrasInPath: [],
        levelEndsSeen: [],
      });
      publishStatus();
    } finally {
      if (owner !== null && syncingAs() === null) {
        startSyncing(owner);
        void get().syncNow('manual');
      }
    }
  },
});
