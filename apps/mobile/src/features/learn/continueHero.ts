import { LESSON_TYPE_HE, dailyGoalProgress, lessonOrdinal, type ContinueAction, type LessonTypeHe } from '@app/core';

/**
 * Minutes shown on the Continue hero. A rough, honest estimate per kind of step, not measured: a lesson is 12-16
 * exercises, a review or the end-of-section refresh is a short mixed set, a speaking checkpoint is longer.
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
    case 'review':
    case 'refresh':
      return REVIEW_MINUTES;
    default:
      return LESSON_MINUTES;
  }
}

/** "השיעור הבא" for the card's small caption. */
export const HERO_CAPTION = 'השיעור הבא';

/**
 * The card's headline: "שיעור 3 · מילים חדשות", "אתגר דיבור", "חזרה קצרה" or "רענון סוף הסקשן" (the `refresh` action,
 * or `opts.refresh` for a caller that decided the refresh comes first itself).
 */
export function heroTitle(action: ContinueAction, opts: { refresh?: boolean; lessonType?: LessonTypeHe } = {}): string {
  if (opts.refresh) return 'רענון סוף הסקשן';
  switch (action.kind) {
    case 'lesson': {
      const n = lessonOrdinal(action.lessonId);
      const typeHe = opts.lessonType ? LESSON_TYPE_HE[opts.lessonType] : undefined;
      return [n !== undefined ? `שיעור ${n}` : 'השיעור הבא', typeHe].filter(Boolean).join(' · ');
    }
    case 'checkpoint':
      return 'אתגר דיבור';
    case 'review':
      return 'חזרה קצרה';
    case 'refresh':
      return 'רענון סוף הסקשן';
    case 'finished':
      return '';
  }
}

/** The line under the headline: "יחידה 2 · כ-5 דק׳" (a refresh names its word count instead of a unit). */
export function heroSubtitle(step: HeroStep, opts: { unitNumber?: number; refreshCount?: number }): string {
  const minutes = `כ-${heroMinutes(step)} דק׳`;
  const first =
    step === 'refresh' && opts.refreshCount !== undefined
      ? `${opts.refreshCount} מילים שלא תרגלתם מזמן`
      : opts.unitNumber !== undefined
        ? `יחידה ${opts.unitNumber}`
        : undefined;
  return first ? `${first} · ${minutes}` : minutes;
}

/** The goal ring: the filled share (0..1) and whether the goal is reached. */
export function ringState(todayXp: number, goalXp: number): { fraction: number; reached: boolean; done: number; goal: number } {
  const g = dailyGoalProgress(todayXp, goalXp);
  return { fraction: g.fraction, reached: g.reached, done: g.done, goal: g.goal };
}
