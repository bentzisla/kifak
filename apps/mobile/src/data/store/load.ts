import { ACCOUNT_PREF_KEYS } from '@app/core';

import { getAccountOwner } from '../accountOwner';
import { buildPath } from '../content';
import { loadAudioSpeed, loadChallengeState, loadExtrasInPath, loadHintCostSeen, loadLatencyHistory, loadStoryTapSeen, loadLevelEndsSeen, loadNudgePrefs } from '../deviceState';
import { newId } from '../ids';
import { rescheduleIfOutdated } from '../schedule';
import { effectiveIncludeSection0 } from '../readingTrack';
import { loadUsageConsent } from '../usage';
import { ensureBaseline, loadLessonRuns, loadLessonSeconds, loadPathState, loadSectionRefreshes } from '../persist';
import type { ProgressRepo, UserPrefs } from '../types';
import { loadContentState, settlePath } from './contentSync';
import { goalFor, loadCardSnapshot, loadRecentXpDays, loadXpHistory, today, type CardSnapshot } from './helpers';
import { loadDerivedSignals, loadSignals } from './signals';
import type { AppState } from './types';

/*
 * Reading the store's state back from the active store: the whole of it (`loadStoreState`: app start, and a switch of
 * the active store) and what a sync that brought changes can have touched (`reloadAfterSync`).
 */

/** The store fields that follow from one read of the cards. */
export function cardPatch(snap: CardSnapshot): Pick<AppState, 'cards' | 'dueCount' | 'reviewPressure' | 'learnedCount' | 'cardStability'> {
  const { cards, dueCount, reviewPressure, learnedCount, cardStability } = snap;
  return { cards, dueCount, reviewPressure, learnedCount, cardStability };
}

/** The numbers every finished session re-reads from the repo (and `init` / `refreshDay` too). */
export async function loadNumbers(r: ProgressRepo, now: Date, dailyGoalMinutes: UserPrefs['dailyGoalMinutes']) {
  const [todayXp, totalXp, recentXpDays, xpHistory, goalXp, snap, signals] = await Promise.all([
    r.xpOnDay(today(now)),
    r.totalXp(),
    loadRecentXpDays(r, now),
    loadXpHistory(r, now),
    goalFor(r, dailyGoalMinutes, now),
    loadCardSnapshot(r, now),
    // ADR 0018: the mistakes and confusion pairs come from the same event log as the cards, so they are re-read with them.
    loadDerivedSignals(r, now),
  ]);
  return { todayXp, totalXp, recentXpDays, xpHistory, goalXp, ...cardPatch(snap), ...signals };
}

/**
 * ADR 0025 §3: an `includeSection0` stored before the reading units existed is turned off, once and on this device only,
 * for a learner already past the start of U01 (`effectiveIncludeSection0`), so Continue never sends them back to r01.
 */
async function legacyReadingTrackOff(r: ProgressRepo, prefs: UserPrefs): Promise<UserPrefs> {
  if (!prefs.includeSection0) return prefs;
  if (effectiveIncludeSection0(true, (await r.getCompletedSteps()).keys())) return prefs;
  const off = { ...prefs, includeSection0: false };
  await r.savePrefs(off);
  return off;
}

/**
 * Everything the store holds that comes from the active store, as one patch (`ready: true`): prefs, the path (from the
 * completed step ids, for the path of the prefs' Section 0 choice, never from the legacy path row), streak, XP, cards,
 * lesson progress, the challenge state, the recent lesson plays of the test-out offer, the device settings of the downloaded content, who owns the store and when it
 * last synced. First writes the one-time baseline of an install that predates the event log. A failure throws and
 * changes nothing (the caller shows the retry screen, or leaves the old store active).
 */
export async function loadStoreState(r: ProgressRepo, now: Date): Promise<Partial<AppState>> {
  const prefs = await legacyReadingTrackOff(r, await r.loadPrefs());
  const steps = buildPath(prefs.includeSection0);
  // A failure stops init (retry screen), because playing without a baseline would leave the pre-sync progress out of the log for good.
  const baseline = await ensureBaseline(r, steps, now, newId);
  if (baseline.dropped.length > 0) console.warn('[init] baseline left out values the server would reject', baseline.dropped);
  // Once after an update that replays the log differently (SCHEDULE_VERSION): the cards follow the new rules too.
  await rescheduleIfOutdated(r);
  const path = await loadPathState(r, steps);
  const [
    streak,
    progress,
    challengeState,
    latencyHistory,
    recentLessonRuns,
    lessonSeconds,
    content,
    accountOwner,
    syncState,
    numbers,
    nudgePrefs,
    sectionRefreshes,
    hintCostSeen,
    audioSpeed,
    usageConsent,
    extrasInPath,
    levelEndsSeen,
    storyTapSeen,
  ] = await Promise.all([
    r.getStreak(),
    r.getLessonProgress(),
    loadChallengeState(r),
    loadLatencyHistory(r),
    loadLessonRuns(r),
    loadLessonSeconds(r),
    loadContentState(r),
    getAccountOwner(r),
    r.getSyncState(),
    loadNumbers(r, now, prefs.dailyGoalMinutes),
    loadNudgePrefs(r),
    loadSectionRefreshes(r),
    loadHintCostSeen(r),
    loadAudioSpeed(r),
    loadUsageConsent(r),
    loadExtrasInPath(r),
    loadLevelEndsSeen(r),
    loadStoryTapSeen(r),
  ]);
  const signals = await loadSignals(r, now);
  return {
    ready: true,
    ...signals,
    nudgePrefs,
    hintCostSeen,
    audioSpeed,
    usageConsent,
    extrasInPath,
    levelEndsSeen,
    storyTapSeen,
    ...numbers,
    prefs,
    steps,
    path,
    sectionRefreshes,
    streak,
    challengeState,
    latencyHistory,
    recentLessonRuns,
    lessonSeconds,
    lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
    ...content,
    accountOwner,
    lastSyncAt: syncState.lastSyncAt,
    reviewLesson: undefined,
    reviewIsExtra: false,
    reviewOrigin: { kind: 'practice' },
  };
}

type Api = {
  set(partial: Partial<AppState> | ((state: AppState) => Partial<AppState>)): void;
  get(): AppState;
};

/**
 * A sync brought changes (events of another device, or caches the rebuild corrected): re-reads what they can have
 * touched, which is nearly everything: cards, due counts, lesson progress, streak, XP and goal, the account prefs, the
 * path (Section 0 may have changed, which swaps the steps), and where the learner stands on it.
 *
 * A device whose learner has not been through onboarding but whose account has history (or prefs) is onboarded: the
 * account already answered those questions on another device. Device prefs (theme, audio, reminder) are not touched.
 * Does nothing when `r` is no longer the active store's repo (a store switch happened meanwhile).
 */
export async function reloadAfterSync(r: ProgressRepo, { set, get }: Api, now: Date, stillActive: () => boolean): Promise<void> {
  const loaded = await legacyReadingTrackOff(r, await r.loadPrefs());
  const onboardedByHistory = !loaded.onboarded && (await r.listEvents({ limit: 1 })).length > 0;
  if (onboardedByHistory) await r.savePrefs({ ...loaded, onboarded: true });

  const current = get().prefs;
  const prefs: UserPrefs = { ...current, ...(onboardedByHistory ? { onboarded: true } : {}) };
  for (const key of ACCOUNT_PREF_KEYS) (prefs as Record<string, unknown>)[key] = loaded[key];

  const steps = prefs.includeSection0 === current.includeSection0 ? get().steps : buildPath(prefs.includeSection0);
  const [path, streak, progress, numbers, sectionRefreshes] = await Promise.all([
    loadPathState(r, steps),
    r.getStreak(),
    r.getLessonProgress(),
    loadNumbers(r, now, prefs.dailyGoalMinutes),
    loadSectionRefreshes(r),
  ]);
  if (!stillActive()) return;
  set({
    prefs,
    steps,
    path,
    sectionRefreshes,
    streak,
    lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
    ...numbers,
  });
  if (get().steps !== steps) await settlePath(); // a content update swapped the steps meanwhile
}

