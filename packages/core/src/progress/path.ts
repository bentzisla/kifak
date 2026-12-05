import { CHECKPOINT_LESSON_PREFIX, isCheckpointLessonId } from '../engine/checkpoint';
import { isReviewLessonId } from '../practice/review';
import { isUnitTestLessonId, unitIdOfUnitTest } from '../engine/unittest';
import type { ReviewStepGate } from './reviewStep';
import type { CatchUpGate } from './catchUp';
import type { SectionRefreshGate } from './sectionRefresh';
import type { ExtrasGate } from './levelLine';

export type PathStep =
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'checkpoint'; unitId: string };

/**
 * Single index into the linear path (ADR 0003), and the indices below it a content update inserted that were never
 * completed (`derivePath`'s `newBefore`: catch-up lessons, ADR 0023). Absent `newBefore`: none.
 */
export type PathState = { nextIndex: number; newBefore?: readonly number[] };
/** `new`: behind the frontier but never completed (a catch-up lesson, ADR 0023); playable, never drawn as done. */
export type StepStatus = 'done' | 'new' | 'current' | 'locked';

export type ContinueAction =
  /** The section refresh that has to be finished before the next step (ADR 0009 §3): `count` items to refresh. */
  | { kind: 'refresh'; sectionId: number; count: number }
  /** A review step inside a unit (ADR 0019 §2): `count` due items, after the lesson `stepId`. */
  | { kind: 'review'; unitId: string; stepId: string; count: number }
  /** A catch-up lesson the next lesson needs (ADR 0023 §4): played before it. */
  | { kind: 'catchUp'; lessonId: string }
  /** An extension lesson of a level the learner put in the path, whose goal is reached (ADR 0036 §6): before the next step. */
  | { kind: 'extra'; lessonId: string }
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'checkpoint'; unitId: string }
  | { kind: 'finished' };

/** Typical lesson length in the course (12–16 exercises). Used only in Continue copy. */
export const CONTINUE_LESSON_MINUTES = 5;

export const LESSON_TYPE_HE = {
  intro: 'מילים חדשות',
  frame: 'תבניות',
  listening: 'שמיעה',
  grammar: 'דקדוק',
  real_life: 'מהחיים',
  story: 'סיפור',
} as const;

export type LessonTypeHe = keyof typeof LESSON_TYPE_HE;

/** Hebrew lines shown under Learn "המשך", matching `continueAction` so the destination is obvious. */
export type ContinueLabel = {
  /** `heSmall` line: what tapping does. */
  caption: string;
  /** Optional unit line under the caption. */
  detail?: string;
  accessibilityLabel: string;
};

/**
 * How a lesson is named in a title: "שיעור 3", or "סיפור" for a story lesson (ADR 0013). It goes by the lesson's `type`,
 * never by its number. Without a number and a type: "השיעור הבא".
 */
export function lessonNameHe(lessonId: string, lessonType?: LessonTypeHe): string {
  if (lessonType === 'story') return LESSON_TYPE_HE.story;
  const n = lessonOrdinal(lessonId);
  return n !== undefined ? `שיעור ${n}` : 'השיעור הבא';
}

/** The type tag that follows the name ("שיעור 3 · מילים חדשות"); none for a story, whose name already says it. */
export function lessonTypeTagHe(lessonType?: LessonTypeHe): string | undefined {
  return lessonType && lessonType !== 'story' ? LESSON_TYPE_HE[lessonType] : undefined;
}

/** Lesson index from ids like `u01.l3` → 3. */
export function lessonOrdinal(lessonId: string): number | undefined {
  const m = /\.l(\d+)$/i.exec(lessonId);
  if (!m) return undefined;
  const n = Number.parseInt(m[1]!, 10);
  return Number.isFinite(n) ? n : undefined;
}

/** Unit of a lesson id: `u05.l3`, `checkpoint.u05` and `unittest.u05` → `u05` (a reading unit's `r01.l2` → `r01`, ADR 0025); reviews (`review.<day>`) and anything else → undefined. */
export function unitIdOfLessonId(lessonId: string): string | undefined {
  if (isCheckpointLessonId(lessonId)) return lessonId.slice(CHECKPOINT_LESSON_PREFIX.length);
  if (isUnitTestLessonId(lessonId)) return unitIdOfUnitTest(lessonId);
  if (isReviewLessonId(lessonId)) return undefined;
  const m = /^([ur]\d+)\.l\d+$/i.exec(lessonId);
  return m ? m[1] : undefined;
}

/** A reading unit of Section 0 (`r01`–`r06`, ADR 0025), as opposed to the sounds unit `u00` and the course units. */
export function isReadingUnitId(unitId: string | undefined): boolean {
  return unitId !== undefined && /^r\d+$/i.test(unitId);
}

/** The unit a path step belongs to: `u05.l3` -> `u05`, a checkpoint -> its unit. */
export function unitOfStep(step: PathStep): string | undefined {
  return step.kind === 'checkpoint' ? step.unitId : unitIdOfLessonId(step.lessonId);
}

/**
 * Copy for the single Continue control (ADR 0003). `null` when the path is finished
 * — the button should be hidden.
 */
export function continueLabel(
  action: ContinueAction,
  meta: {
    lessonType?: LessonTypeHe;
    unitTitleHe?: string;
    unitNumber?: number;
  } = {},
): ContinueLabel | null {
  switch (action.kind) {
    case 'finished':
      return null;
    case 'review': {
      const detail = action.count === 1 ? 'מילה אחת לרענון' : `${action.count} מילים לרענון`;
      return { caption: 'חזרה', detail, accessibilityLabel: `המשך, חזרה, ${detail}` };
    }
    case 'refresh': {
      const detail = action.count === 1 ? 'מילה אחת לרענון' : `${action.count} מילים לרענון`;
      return { caption: 'רענון סוף החלק', detail, accessibilityLabel: `המשך, רענון סוף החלק, ${detail}` };
    }
    case 'extra': {
      // ADR 0036 §6: words of the unit's topic, chosen into the path; never before the goal the unit leads to.
      const detail = unitDetail(meta.unitNumber, meta.unitTitleHe);
      return {
        caption: 'מילים נוספות',
        ...(detail ? { detail } : {}),
        accessibilityLabel: detail ? `המשך, מילים נוספות, ${detail}` : 'המשך, מילים נוספות',
      };
    }
    case 'catchUp': {
      // ADR 0023 §4: the next lesson uses words of this lesson, which the learner has not played yet.
      const detail = unitDetail(meta.unitNumber, meta.unitTitleHe);
      return {
        caption: 'קודם שיעור השלמה קצר',
        ...(detail ? { detail } : {}),
        accessibilityLabel: detail ? `המשך, קודם שיעור השלמה קצר, ${detail}` : 'המשך, קודם שיעור השלמה קצר',
      };
    }
    case 'checkpoint': {
      const detail = unitDetail(meta.unitNumber, meta.unitTitleHe);
      return {
        caption: 'נקודת ביקורת',
        ...(detail ? { detail } : {}),
        accessibilityLabel: detail ? `המשך, נקודת ביקורת, ${detail}` : 'המשך, נקודת ביקורת',
      };
    }
    case 'lesson': {
      const parts = [
        lessonNameHe(action.lessonId, meta.lessonType),
        lessonTypeTagHe(meta.lessonType),
        `כ-${CONTINUE_LESSON_MINUTES} דק'`,
      ].filter(Boolean);
      const caption = parts.join(' · ');
      const detail = unitDetail(meta.unitNumber, meta.unitTitleHe);
      return {
        caption,
        ...(detail ? { detail } : {}),
        accessibilityLabel: detail ? `המשך, ${caption}, ${detail}` : `המשך, ${caption}`,
      };
    }
  }
}

function unitDetail(unitNumber: number | undefined, unitTitleHe: string | undefined): string | undefined {
  if (unitNumber !== undefined && unitTitleHe) return `יחידה ${unitNumber} · ${unitTitleHe}`;
  if (unitTitleHe) return unitTitleHe;
  if (unitNumber !== undefined) return `יחידה ${unitNumber}`;
  return undefined;
}

/**
 * The lessons the learner has finished: the lesson steps behind the frontier, except the ones a content update put there
 * and that were never played (`newBefore`, catch-up lessons, ADR 0023), plus `played` (lesson ids with progress: a replay,
 * a catch-up lesson played since). Checkpoint steps are not lessons. What the learned-words list counts (audit UX-01).
 */
export function completedPathLessonIds(steps: readonly PathStep[], state: PathState, played: Iterable<string> = []): string[] {
  const ids = new Set<string>();
  const notPlayed = new Set(state.newBefore ?? []);
  steps.forEach((step, i) => {
    if (i < state.nextIndex && step.kind === 'lesson' && !notPlayed.has(i)) ids.add(step.lessonId);
  });
  for (const id of played) ids.add(id);
  return [...ids];
}

export function stepStatus(state: PathState, index: number): StepStatus {
  if (index < state.nextIndex) return state.newBefore?.includes(index) ? 'new' : 'done';
  return index === state.nextIndex ? 'current' : 'locked';
}

/** Advances only when `index` is the current step; replaying done steps changes nothing. */
export function completeStep(state: PathState, index: number, path: readonly PathStep[]): PathState {
  if (index !== state.nextIndex || index >= path.length) return state;
  return { nextIndex: index + 1 };
}

export function continueAction(input: {
  path: readonly PathStep[];
  state: PathState;
  /**
   * The section refresh gate (`sectionRefreshGate`, ADR 0009 §3). While it is closed, Continue starts the refresh
   * instead of the next step (and instead of "finished" at the end of the path). Absent: open.
   */
  sectionRefresh?: SectionRefreshGate;
  /** A review step inside a unit (`reviewStepGate`, ADR 0019 §2): while it stands, Continue starts it. Absent: none. */
  reviewStep?: ReviewStepGate;
  /** A catch-up lesson the next lesson needs (`catchUpGate`, ADR 0023 §4): Continue plays it first. Absent: open. */
  catchUp?: CatchUpGate;
  /** An extension lesson of a level in the path (`extrasGate`, ADR 0036 §6): after the catch-up lessons. Absent: open. */
  extras?: ExtrasGate;
}): ContinueAction {
  const { path, state } = input;
  const gate = input.sectionRefresh;
  if (gate && gate.kind === 'refresh') return { kind: 'refresh', sectionId: gate.sectionId, count: gate.count };
  const review = input.reviewStep;
  if (review && review.kind === 'review') return { kind: 'review', unitId: review.unitId, stepId: review.stepId, count: review.count };
  if (input.catchUp?.kind === 'catchUp') return { kind: 'catchUp', lessonId: input.catchUp.lessonId };
  if (input.extras?.kind === 'extra') return { kind: 'extra', lessonId: input.extras.lessonId };
  const step = path[state.nextIndex];
  if (!step) return { kind: 'finished' };
  return step.kind === 'lesson'
    ? { kind: 'lesson', lessonId: step.lessonId }
    : { kind: 'checkpoint', unitId: step.unitId };
}
