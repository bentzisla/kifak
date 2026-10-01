import {
  completeStep,
  continueAction as coreContinueAction,
  displayStreak,
  emptyStreak,
  newCard,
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

import { buildPath } from './content';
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

export type RecordLessonInput = {
  lessonId: string;
  /** Index of the lesson in `steps` (the path step being played). */
  stepIndex: number;
  result: SessionSummary;
  now: Date;
};

type AppState = {
  ready: boolean;
  prefs: UserPrefs;
  /** Linear path steps for the current prefs. */
  steps: PathStep[];
  path: PathState;
  /** Raw streak; use `displayedStreak()` for the value to show today. */
  streak: StreakState;
  todayXp: number;
  dueCount: number;
  lessonProgress: Record<string, LessonProgress>;

  init(): Promise<void>;
  completeOnboarding(prefs: Partial<UserPrefs>): Promise<void>;
  updatePrefs(partial: Partial<UserPrefs>): Promise<void>;
  recordLessonResult(input: RecordLessonInput): Promise<void>;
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

async function gradeItems(r: ProgressRepo, result: SessionSummary, now: Date): Promise<void> {
  if (result.itemGrades.length === 0) return;
  const cards = await r.getCards();
  const updates = result.itemGrades.map(({ itemId, grade }) => {
    const base: CardJson = cards[itemId] ?? newCard(now);
    return { itemId, card: review(base, grade, now) };
  });
  await r.upsertCards(updates);
}

export const useAppStore = create<AppState>((set, get) => ({
  ready: false,
  prefs: { ...defaultPrefs },
  steps: buildPath(defaultPrefs.includeSection0),
  path: { nextIndex: 0 },
  streak: emptyStreak,
  todayXp: 0,
  dueCount: 0,
  lessonProgress: {},

  async init() {
    const r = getRepo();
    const now = new Date();
    const [prefs, storedPath, streak, todayXp, dueCount, progress] = await Promise.all([
      r.loadPrefs(),
      r.getPath(),
      r.getStreak(),
      r.xpOnDay(today(now)),
      r.countDue(now),
      r.getLessonProgress(),
    ]);
    set({
      ready: true,
      prefs,
      steps: buildPath(storedPath.includeSection0),
      path: { nextIndex: storedPath.nextIndex },
      streak,
      todayXp,
      dueCount,
      lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
    });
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
    set({ prefs });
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

    const [todayXp, dueCount, progress] = await Promise.all([r.xpOnDay(day), r.countDue(now), r.getLessonProgress()]);
    set({
      streak,
      path,
      todayXp,
      dueCount,
      lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])),
    });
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
      dueCount: 0,
      lessonProgress: {},
    });
  },
}));
