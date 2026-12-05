import {
  extensionProgress,
  extrasGate,
  goalProgress,
  type CardJson,
  type ExtensionLesson,
  type ExtensionProgress,
  type ExtrasGate,
  type GoalProgress,
  type LineLevel,
  type PathState,
  type PathStep,
} from '@app/core';
import type { CourseBundle } from '@app/content-schema';

import { course } from '../content';
import type { LessonProgress } from '../types';

/*
 * The line of ADR 0036 as the store reads it: the speaking goals' states, every extension lesson's state (ADR 0035 §3) and
 * the gate that makes Continue play one for a level the learner put in the path. Pure over the store fields and the course
 * (core does the work); memoized on them, since every path row and the Continue card ask on each render.
 */

export type PathLineInput = {
  steps: readonly PathStep[];
  path: PathState;
  lessonProgress: Record<string, LessonProgress>;
  cards: Record<string, CardJson>;
  extrasInPath: readonly LineLevel[];
};

export type PathLine = {
  /** The speaking goals in path order, with their states (none when the course has no goals file). */
  goals: GoalProgress[];
  /** Every extension lesson in path order, with its state and the words learned of it. */
  extensions: ExtensionProgress[];
  /** Unit ids in course order (written or not): where a goal or a unit's extension lessons sit. */
  unitOrder: string[];
  gate: ExtrasGate;
};

type CourseLists = { lessons: ExtensionLesson[]; unitOrder: string[] };
const listsCache = new WeakMap<CourseBundle, CourseLists>();

/** The course's extension lessons (units in course order, each unit's `extras` in order) and its unit order, per course object. */
function courseLists(c: CourseBundle): CourseLists {
  let lists = listsCache.get(c);
  if (!lists) {
    const unitOrder = [...new Set(c.course.sections.flatMap((s) => s.units.map((u) => u.id)))];
    const byId = new Map(c.units.map((u) => [u.id, u]));
    const lessons = unitOrder.flatMap((id) =>
      (byId.get(id)?.extrasData ?? []).map((l) => ({ lessonId: l.id, unitId: id, newItems: l.newItems })),
    );
    listsCache.set(c, (lists = { lessons, unitOrder }));
  }
  return lists;
}

let memo: { input: PathLineInput; course: CourseBundle; value: PathLine } | undefined;

export function pathLineState(state: PathLineInput): PathLine {
  const m = memo;
  if (
    m &&
    m.course === course &&
    m.input.steps === state.steps &&
    m.input.path === state.path &&
    m.input.lessonProgress === state.lessonProgress &&
    m.input.cards === state.cards &&
    m.input.extrasInPath === state.extrasInPath
  ) {
    return m.value;
  }
  const { lessons, unitOrder } = courseLists(course);
  const goals = goalProgress({ goals: course.speakingGoals ?? [], steps: state.steps, state: state.path });
  const extensions = extensionProgress({
    lessons,
    steps: state.steps,
    state: state.path,
    played: (id) => state.lessonProgress[id] !== undefined,
    learned: (id) => state.cards[id] !== undefined,
  });
  const gate = extrasGate({ extensions, goals, unitOrder, inPath: new Set(state.extrasInPath) });
  const value = { goals, extensions, unitOrder, gate };
  memo = {
    input: { steps: state.steps, path: state.path, lessonProgress: state.lessonProgress, cards: state.cards, extrasInPath: state.extrasInPath },
    course,
    value,
  };
  return value;
}
