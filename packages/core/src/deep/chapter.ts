import type { DeepBeat, DeepChapter, Exercise, Lesson } from '@app/content-schema';
import type { PathStep } from '../progress/path';
import type { SessionState } from '../engine/session';

/*
 * Deep lesson (ADR 0026). A chapter is played by the ordinary engine: `buildChapterLesson` turns it into a lesson whose
 * teaching beats are `tip_card` slots (ungraded cards the player draws from `beats`), followed by its practice and its
 * check. The player must create the session with `authoredOrder: true`, so the beats stay where the tutor put them.
 */

export const DEEP_LESSON_PREFIX = 'deep.';

/** `u03.d1` -> `deep.u03.d1`. */
export function deepLessonId(chapterId: string): string {
  return `${DEEP_LESSON_PREFIX}${chapterId}`;
}

export function isDeepLessonId(id: string): boolean {
  return id.startsWith(DEEP_LESSON_PREFIX);
}

/** How the learner is doing (`challenge` levels): a beat with `for` is shown only to that learner. */
export type DeepLevel = 'struggling' | 'normal' | 'challenge';

/** A teaching beat the player draws instead of the placeholder `tip_card` at the same index. */
export type DeepCardBeat = Exclude<DeepBeat, { kind: 'exercise' }>;

export interface ChapterLesson {
  /** The lesson the engine plays: id `deep.<chapter id>`, the covered lesson's type and items. */
  lesson: Lesson;
  /** Index in `lesson.exercises` -> the beat to draw there (only teaching beats; exercises have none). */
  beats: Readonly<Record<number, DeepCardBeat>>;
  /** `lesson.exercises` from this index on are the check (`chapterPassed`). */
  checkStart: number;
  /** The path lesson a pass completes. */
  covers: string;
}

function placeholder(beat: DeepCardBeat): Exercise {
  const titleHe = beat.kind === 'predict' ? '' : (beat.titleHe ?? '');
  const bodyHe = beat.kind === 'predict' ? beat.promptHe : beat.bodyHe;
  return { kind: 'tip_card', titleHe, bodyHe };
}

/**
 * The lesson for one chapter. `covered` is the path lesson the chapter teaches (`chapter.covers`): its `newItems` are the
 * chapter's, so the session event introduces them (`deriveIntroduced`) and a pass completes its step. Beats meant for
 * another level are left out.
 */
export function buildChapterLesson(chapter: DeepChapter, covered: Lesson, level: DeepLevel = 'normal'): ChapterLesson {
  if (covered.id !== chapter.covers) throw new Error(`chapter ${chapter.id} covers ${chapter.covers}, not ${covered.id}`);
  const exercises: Exercise[] = [];
  const beats: Record<number, DeepCardBeat> = {};
  for (const beat of chapter.steps) {
    if (beat.kind === 'exercise') {
      exercises.push(beat.exercise);
      continue;
    }
    if (beat.kind === 'insight' && beat.for && beat.for !== level) continue;
    beats[exercises.length] = beat;
    exercises.push(placeholder(beat));
  }
  const checkStart = exercises.length;
  exercises.push(...chapter.check);
  return {
    lesson: {
      id: deepLessonId(chapter.id),
      type: covered.type,
      titleHe: chapter.titleHe,
      newItems: [...covered.newItems],
      reviewItems: [...covered.reviewItems],
      exercises,
    },
    beats,
    checkStart,
    covers: chapter.covers,
  };
}

/** Share of the check answered right on the first try, without a hint, that passes a chapter. */
export const DEEP_PASS_RATIO = 0.8;

/**
 * Whether the chapter's check was passed (ADR 0026 §4): at least `DEEP_PASS_RATIO` of the check slots that were asked
 * were right on the first try (`almost` counts) without a hint. When the learner's settings dropped every check slot
 * (speaking and listening off), the whole session's first tries decide by the same ratio.
 */
export function chapterPassed(state: SessionState, checkStart: number): boolean {
  const slots = state.exercises
    .map((e, slot) => ({ e, slot }))
    .filter(({ e, slot }) => e.authoredIndex >= checkStart && state.firstTry[slot] !== undefined);
  const pool = slots.length > 0 ? slots.map((s) => s.slot) : Object.keys(state.firstTry).map(Number);
  if (pool.length === 0) return true;
  const right = pool.filter((slot) => state.firstTry[slot] !== 'wrong' && !state.firstTryInfo[slot]?.hinted).length;
  return right / pool.length >= DEEP_PASS_RATIO;
}

export interface DeepPlan {
  chapters: DeepChapter[];
  minutes: number;
}

/**
 * The chapters for a deep lesson of `minutes` (20, 40 or 60): the chapters of the path lessons from the learner's next
 * step on, in path order, while they fit (10% over is allowed; the first chapter is always taken). It stops at the first
 * step with no chapter (a lesson without one, or a checkpoint): a chapter beyond it could not complete its lesson
 * (`writeSession` completes only the step at the frontier). Empty when the next step has no chapter.
 */
export function planDeepLesson(
  minutes: number,
  steps: readonly PathStep[],
  nextIndex: number,
  chapterOf: (lessonId: string) => DeepChapter | undefined,
): DeepPlan {
  const budget = minutes * 1.1;
  const chapters: DeepChapter[] = [];
  let total = 0;
  for (let i = Math.max(0, nextIndex); i < steps.length; i++) {
    const step = steps[i]!;
    const chapter = step.kind === 'lesson' ? chapterOf(step.lessonId) : undefined;
    if (!chapter) break;
    if (chapters.length > 0 && total + chapter.minutes > budget) break;
    chapters.push(chapter);
    total += chapter.minutes;
  }
  return { chapters, minutes: total };
}
