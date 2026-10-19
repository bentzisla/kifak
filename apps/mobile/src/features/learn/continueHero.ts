import { dailyGoalProgress, lessonNameHe, lessonTypeTagHe, type ContinueAction, type LessonTypeHe } from '@app/core';

/**
 * Minutes shown on the Continue hero. A rough, honest estimate per kind of step, not measured: a lesson is 12-16
 * exercises, the end-of-section refresh is a short mixed set, a speaking checkpoint is longer.
 */
export const LESSON_MINUTES = 5;
export const REVIEW_MINUTES = 3;
export const CHECKPOINT_MINUTES = 8;

/** What Continue will start: the path action, or the section refresh that has to come first (ADR 0009 §3). */
export type HeroStep = ContinueAction['kind'];

export function heroMinutes(step: HeroStep): number {
  switch (step) {
    case 'checkpoint':
      return CHECKPOINT_MINUTES;
    case 'refresh':
    case 'review':
      return REVIEW_MINUTES;
    default:
      return LESSON_MINUTES;
  }
}

/** "השיעור הבא" for the card's small caption. */
export const HERO_CAPTION = 'השיעור הבא';

/**
 * The card's headline: "שיעור 3 · מילים חדשות", "אתגר דיבור" or "רענון סוף הסקשן" (the `refresh` action,
 * or `opts.refresh` for a caller that decided the refresh comes first itself).
 */
export function heroTitle(action: ContinueAction, opts: { refresh?: boolean; lessonType?: LessonTypeHe } = {}): string {
  if (opts.refresh) return 'רענון סוף הסקשן';
  switch (action.kind) {
    case 'lesson': {
      return [lessonNameHe(action.lessonId, opts.lessonType), lessonTypeTagHe(opts.lessonType)].filter(Boolean).join(' · ');
    }
    case 'checkpoint':
      return 'אתגר דיבור';
    case 'refresh':
      return 'רענון סוף הסקשן';
    case 'review':
      return 'חזרה';
    case 'finished':
      return '';
  }
}

/** The line under the headline: "יחידה 2 · כ-5 דק׳" (a refresh names its word count instead of a unit). */
export function heroSubtitle(step: HeroStep, opts: { unitNumber?: number; refreshCount?: number }): string {
  const minutes = `כ-${heroMinutes(step)} דק׳`;
  const first =
    step === 'review' && opts.refreshCount !== undefined
      ? opts.refreshCount === 1
        ? 'מילה אחת שדוהה'
        : `${opts.refreshCount} מילים שדוהות`
      : step === 'refresh' && opts.refreshCount !== undefined
      ? opts.refreshCount === 1
        ? 'מילה אחת שלא תרגלתם מזמן'
        : `${opts.refreshCount} מילים שלא תרגלתם מזמן`
      : opts.unitNumber !== undefined
        ? `יחידה ${opts.unitNumber}`
        : undefined;
  return first ? `${first} · ${minutes}` : minutes;
}

/** What Continue starts, as the end of the waiting line ("ואז השיעור הבא") and after "ממשיכים" ("ממשיכים לשיעור הבא"). */
const NEXT_STEP_HE: Record<Exclude<HeroStep, 'finished'>, { then: string; to: string }> = {
  lesson: { then: 'השיעור הבא', to: 'לשיעור הבא' },
  checkpoint: { then: 'אתגר הדיבור', to: 'לאתגר הדיבור' },
  refresh: { then: 'רענון סוף הסקשן', to: 'לרענון סוף הסקשן' },
  review: { then: 'חזרה קצרה', to: 'לחזרה קצרה' },
};

/**
 * The line under the goal ring that says in words what is waiting (ADR 0016 §3): the items due for review (the store's
 * `dueCount`, reviewed in Practice) and then the step Continue starts. "12 מילים לחזרה בתרגול, ואז השיעור הבא";
 * nothing due: "אין מילים לחזרה, ממשיכים לשיעור הבא". Null when the path is finished (the card is not shown).
 */
export function waitingLine(step: HeroStep, dueCount: number): string | null {
  if (step === 'finished') return null;
  const next = NEXT_STEP_HE[step];
  if (dueCount <= 0) return `אין מילים לחזרה, ממשיכים ${next.to}`;
  const due = dueCount === 1 ? 'מילה אחת לחזרה בתרגול' : `${dueCount} מילים לחזרה בתרגול`;
  return `${due}, ואז ${next.then}`;
}

/** The goal ring: the filled share (0..1) and whether the goal is reached. */
export function ringState(todayXp: number, goalXp: number): { fraction: number; reached: boolean; done: number; goal: number } {
  const g = dailyGoalProgress(todayXp, goalXp);
  return { fraction: g.fraction, reached: g.reached, done: g.done, goal: g.goal };
}
