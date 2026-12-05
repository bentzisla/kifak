import { dailyGoalProgress, lessonNameHe, type ContinueAction, type LessonTypeHe } from '@app/core';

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

/**
 * The card's headline: the lesson's own name ("בבית הקפה", else "שיעור 3", a story "סיפור"), "נקודת ביקורת",
 * a catch-up lesson's own name too (ADR 0023 §4, its caption says "שיעור השלמה"), an extension lesson's too (ADR 0036 §6, "מילים נוספות"), "רענון סוף החלק" (the `refresh` action, or `opts.refresh` for a caller that decided the refresh comes first itself)
 * or "חזרה קצרה".
 */
export function heroTitle(action: ContinueAction, opts: { refresh?: boolean; lessonType?: LessonTypeHe; lessonTitle?: string } = {}): string {
  if (opts.refresh) return 'רענון סוף החלק';
  switch (action.kind) {
    case 'lesson':
      return opts.lessonTitle?.trim() || lessonNameHe(action.lessonId, opts.lessonType);
    case 'catchUp':
    case 'extra':
      return opts.lessonTitle?.trim() || lessonNameHe(action.lessonId, opts.lessonType);
    case 'checkpoint':
      return 'נקודת ביקורת';
    case 'refresh':
      return 'רענון סוף החלק';
    case 'review':
      return 'חזרה קצרה';
    case 'finished':
      return '';
  }
}

/** The small line above the headline, one plain phrase: "השיעור הבא, כ-5 דקות", "12 מילים לרענון, כ-3 דקות". */
export function heroSubtitle(step: HeroStep, opts: { refreshCount?: number }): string {
  const minutes = `כ-${heroMinutes(step)} דקות`;
  if ((step === 'review' || step === 'refresh') && opts.refreshCount !== undefined) {
    const words = opts.refreshCount === 1 ? 'מילה אחת לרענון' : `${opts.refreshCount} מילים לרענון`;
    return `${words}, ${minutes}`;
  }
  const what =
    step === 'checkpoint'
      ? 'סוף היחידה'
      : step === 'lesson'
        ? 'השיעור הבא'
        : step === 'catchUp'
          ? 'קודם שיעור השלמה'
          : step === 'extra'
            ? 'מילים נוספות'
            : undefined;
  return what ? `${what}, ${minutes}` : minutes;
}

/**
 * The hero's short caption, the mockup's `.k`: what comes next, the unit, the minutes, joined by dots
 * ("השיעור הבא · יחידה 3 · 6 דק׳"). The long sentence (`heroSubtitle`) stays the accessibility label.
 */
export function heroDetail(step: HeroStep, opts: { refreshCount?: number; unitLabel?: string }): string {
  // A no-break space: "5" and "דק׳" never part across lines (Ben's report, 2026-11-16).
  const minutes = `${heroMinutes(step)}\u00A0דק׳`;
  const what =
    (step === 'review' || step === 'refresh') && opts.refreshCount !== undefined
      ? opts.refreshCount === 1
        ? 'מילה אחת לרענון'
        : `${opts.refreshCount} מילים לרענון`
      : step === 'checkpoint'
        ? 'סוף היחידה'
        : step === 'lesson'
          ? 'השיעור הבא'
          : step === 'catchUp'
            ? 'שיעור השלמה'
            : step === 'extra'
              ? 'מילים נוספות'
              : undefined;
  return [what, opts.unitLabel, minutes].filter(Boolean).join(' · ');
}

/**
 * The line under the headline that says what is waiting in Practice (ADR 0016 §3): "12 מילים מחכות לחזרה בתרגול".
 * Null when nothing is due or the path is finished (the card then says nothing about it).
 */
export function waitingLine(step: HeroStep, dueCount: number): string | null {
  if (step === 'finished' || dueCount <= 0) return null;
  return dueCount === 1 ? 'מילה אחת מחכה לחזרה בתרגול' : `${dueCount} מילים מחכות לחזרה בתרגול`;
}

/**
 * The line under a catch-up lesson's name (ADR 0023 §3 as amended 2026-11-15): how many are left and where Continue
 * goes after them. `left` counts this one; `nextUnitLabel` is the unit of the path's next new step ("יחידה 31").
 */
export function catchUpLine(left: number, nextUnitLabel: string | undefined): string {
  const count = left === 1 ? 'זה שיעור ההשלמה האחרון' : `נשארו ${left} שיעורי השלמה`;
  return nextUnitLabel ? `${count}, ואז ממשיכים ב${nextUnitLabel}` : count;
}

/** The goal ring: the filled share (0..1) and whether the goal is reached. */
export function ringState(todayXp: number, goalXp: number): { fraction: number; reached: boolean; done: number; goal: number } {
  const g = dailyGoalProgress(todayXp, goalXp);
  return { fraction: g.fraction, reached: g.reached, done: g.done, goal: g.goal };
}
