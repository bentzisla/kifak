import { CHECKPOINT_LESSON_PREFIX, isCheckpointLessonId } from '../engine/checkpoint';
import { isReviewLessonId } from '../practice/review';
import { isUnitTestLessonId, unitIdOfUnitTest } from '../engine/unittest';
import type { SectionRefreshGate } from './sectionRefresh';

export type PathStep =
  | { kind: 'lesson'; lessonId: string }
  | { kind: 'checkpoint'; unitId: string };

/** Single index into the linear path (ADR 0003). */
export type PathState = { nextIndex: number };
export type StepStatus = 'done' | 'current' | 'locked';

/** ADR 0003: Continue starts a review once this many items are due. The app no longer passes due counts (ADR 0009 §2, withdrawn). */
export const REVIEW_DUE_THRESHOLD = 10;

export type ContinueAction =
  | { kind: 'review' }
  /** The section refresh that has to be finished before the next step (ADR 0009 §3): `count` items to refresh. */
  | { kind: 'refresh'; sectionId: number; count: number }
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

/** Unit of a lesson id: `u05.l3`, `checkpoint.u05` and `unittest.u05` → `u05`; reviews (`review.<day>`) and anything else → undefined. */
export function unitIdOfLessonId(lessonId: string): string | undefined {
  if (isCheckpointLessonId(lessonId)) return lessonId.slice(CHECKPOINT_LESSON_PREFIX.length);
  if (isUnitTestLessonId(lessonId)) return unitIdOfUnitTest(lessonId);
  if (isReviewLessonId(lessonId)) return undefined;
  const m = /^(u\d+)\.l\d+$/i.exec(lessonId);
  return m ? m[1] : undefined;
}

/**
 * Copy for the single Continue control (ADR 0003). `null` when the path is finished
 * and there is no due review — the button should be hidden.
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
    case 'review':
      return { caption: 'חזרה קצרה', accessibilityLabel: 'המשך, חזרה קצרה' };
    case 'refresh': {
      const detail = `${action.count} מילים שלא תרגלתם מזמן`;
      return { caption: 'רענון סוף הסקשן', detail, accessibilityLabel: `המשך, רענון סוף הסקשן, ${detail}` };
    }
    case 'checkpoint': {
      const detail = unitDetail(meta.unitNumber, meta.unitTitleHe);
      return {
        caption: 'אתגר דיבור',
        ...(detail ? { detail } : {}),
        accessibilityLabel: detail ? `המשך, אתגר דיבור, ${detail}` : 'המשך, אתגר דיבור',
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

export function stepStatus(state: PathState, index: number): StepStatus {
  if (index < state.nextIndex) return 'done';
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
  dueReviewCount: number;
  /**
   * Importance-weighted due count (`reviewPressure` in srs, ADR 0008 §2). When present it is compared with
   * `REVIEW_DUE_THRESHOLD` instead of `dueReviewCount`.
   */
  reviewPressure?: number;
  /**
   * The section refresh gate (`sectionRefreshGate`, ADR 0009 §3). While it is closed, Continue starts the refresh
   * instead of the next step (and instead of "finished" at the end of the path). Absent: open.
   */
  sectionRefresh?: SectionRefreshGate;
}): ContinueAction {
  const { path, state, dueReviewCount } = input;
  if ((input.reviewPressure ?? dueReviewCount) >= REVIEW_DUE_THRESHOLD) return { kind: 'review' };
  const gate = input.sectionRefresh;
  if (gate && gate.kind === 'refresh') return { kind: 'refresh', sectionId: gate.sectionId, count: gate.count };
  const step = path[state.nextIndex];
  if (!step) return { kind: 'finished' };
  return step.kind === 'lesson'
    ? { kind: 'lesson', lessonId: step.lessonId }
    : { kind: 'checkpoint', unitId: step.unitId };
}
