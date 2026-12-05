import type { Gender, LexiconItem, SpeakingGoal } from '@app/content-schema';

import { resolveGender } from '../engine/answers';
import { heG } from '../text/gendered';
import { LEVEL_LAST_UNIT } from './catchUp';
import { stepStatus, unitOfStep, type PathState, type PathStep } from './path';
import { unitFinishedByStep } from './unitMilestone';

/*
 * The path as one line by level (ADR 0036): its stations, the speaking goals on it, the extension lessons beside it
 * (ADR 0035 §3) and the gate that plays them for a level the learner put in the path. Pure: the app passes the path, the
 * goals and what the learner played.
 */

/** A stop of the line: Section 0's reading track, the CEFR levels, and the deepening units past B2 (ADR 0027 §6). */
export type LineLevel = 'reading' | 'A1' | 'A2' | 'B1' | 'B2' | 'deep';
/** The line's levels, in order. */
export const LINE_LEVELS: readonly LineLevel[] = ['reading', 'A1', 'A2', 'B1', 'B2', 'deep'];
/** The CEFR levels of the line, in order (`LEVEL_LAST_UNIT` gives where each ends). */
export const LINE_CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export type LineCefrLevel = (typeof LINE_CEFR_LEVELS)[number];

const unitNumber = (unitId: string, prefix: 'u' | 'r'): number | undefined => {
  const m = (prefix === 'u' ? /^u(\d+)$/ : /^r(\d+)$/).exec(unitId);
  return m ? Number(m[1]) : undefined;
};

/** The station a unit is drawn under: r01 -> reading, u01–u16 -> A1, …, u63 on -> deep. None for u00 (sounds, in Practice). */
export function lineLevelOfUnit(unitId: string): LineLevel | undefined {
  if (unitNumber(unitId, 'r') !== undefined) return 'reading';
  const n = unitNumber(unitId, 'u');
  if (n === undefined || n === 0) return undefined;
  for (const level of LINE_CEFR_LEVELS) if (n <= unitNumber(LEVEL_LAST_UNIT[level]!, 'u')!) return level;
  return 'deep';
}

/** Each unit's step indices on the path, in path order. */
function stepsByUnit(steps: readonly PathStep[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  steps.forEach((step, i) => {
    const unit = unitOfStep(step);
    if (!unit) return;
    const list = out.get(unit);
    if (list) list.push(i);
    else out.set(unit, [i]);
  });
  return out;
}

const isDone = (state: PathState, index: number) => stepStatus(state, index) === 'done';

export type StationState = 'done' | 'current' | 'ahead';

export type LineStation = {
  level: LineLevel;
  /** Its units in course order, written or not. */
  units: string[];
  /** `current`: it holds the next step (at the end of what is written: the first level not finished). Behind it: `done`. */
  state: StationState;
  /** Steps of its units not done yet (open catch-up lessons included), plus the planned steps of its units not written yet. */
  stepsLeft: number;
  /** `stepsLeft` counts units that are not written yet. */
  estimated: boolean;
  /** Per unit, the share of its steps done (0 for a unit not written yet): the station's segments. */
  unitShares: number[];
  /** One of its steps is a catch-up lesson (behind the frontier, never played, ADR 0023). */
  hasCatchUp: boolean;
};

/**
 * The line's stations (ADR 0036 §1), in course order: one per level that has a unit in `units` (course order, as the line
 * shows them: the reading units only when they are on the path).
 */
export function lineStations(input: {
  units: readonly string[];
  steps: readonly PathStep[];
  state: PathState;
  /** Steps a unit that is not written yet will have (the plan by its section). Absent: 0. */
  plannedSteps?: (unitId: string) => number;
}): LineStation[] {
  const { steps, state } = input;
  const byUnit = stepsByUnit(steps);
  const levels: { level: LineLevel; units: string[] }[] = [];
  for (const unit of input.units) {
    const level = lineLevelOfUnit(unit);
    if (!level) continue;
    const last = levels.at(-1);
    if (last?.level === level) last.units.push(unit);
    else levels.push({ level, units: [unit] });
  }
  const stations = levels.map(({ level, units }) => {
    let stepsLeft = 0;
    let estimated = false;
    let hasCatchUp = false;
    let finished = true;
    const unitShares = units.map((unit) => {
      const indices = byUnit.get(unit);
      if (!indices?.length) {
        finished = false;
        const plan = input.plannedSteps?.(unit) ?? 0;
        stepsLeft += plan;
        if (plan > 0) estimated = true;
        return 0;
      }
      const done = indices.filter((i) => isDone(state, i)).length;
      if (done < indices.length) finished = false;
      stepsLeft += indices.length - done;
      if (indices.some((i) => stepStatus(state, i) === 'new')) hasCatchUp = true;
      return done / indices.length;
    });
    return { level, units, stepsLeft, estimated, unitShares, hasCatchUp, finished };
  });
  const frontierUnit = state.nextIndex < steps.length ? unitOfStep(steps[state.nextIndex]!) : undefined;
  const frontierLevel = frontierUnit !== undefined ? lineLevelOfUnit(frontierUnit) : undefined;
  let current = frontierLevel !== undefined ? stations.findIndex((s) => s.level === frontierLevel) : -1;
  if (current < 0 && frontierUnit === undefined) current = stations.findIndex((s) => !s.finished && !s.hasCatchUp);
  return stations.map(({ finished: _finished, ...s }, i) => ({
    ...s,
    state: current < 0 || i < current ? 'done' : i === current ? 'current' : 'ahead',
  }));
}

export type GoalState = 'reached' | 'next' | 'ahead';

export type GoalProgress = {
  goal: SpeakingGoal;
  /** `reached`: every step of its units is done. `next`: the first goal not reached. */
  state: GoalState;
  /** The unit the path draws it after. */
  lastUnit: string;
  /** Steps of its written units: done, in all, and left (open catch-up lessons count as left). */
  stepsDone: number;
  stepsTotal: number;
  stepsLeft: number;
  /** Every unit it names has lessons. */
  written: boolean;
};

/** The speaking goals' states on the path (ADR 0036 §2), in the goals' order (path order by their last unit). */
export function goalProgress(input: { goals: readonly SpeakingGoal[]; steps: readonly PathStep[]; state: PathState }): GoalProgress[] {
  const byUnit = stepsByUnit(input.steps);
  let nextFound = false;
  return input.goals.map((goal) => {
    const indices = goal.units.flatMap((u) => byUnit.get(u) ?? []);
    const written = goal.units.every((u) => (byUnit.get(u)?.length ?? 0) > 0);
    const stepsDone = indices.filter((i) => isDone(input.state, i)).length;
    const reached = written && stepsDone === indices.length;
    const state: GoalState = reached ? 'reached' : nextFound ? 'ahead' : 'next';
    if (!reached) nextFound = true;
    return {
      goal,
      state,
      lastUnit: goal.units.at(-1)!,
      stepsDone,
      stepsTotal: indices.length,
      stepsLeft: indices.length - stepsDone,
      written,
    };
  });
}

/**
 * The goal Today shows under Continue (ADR 0036 §3): the next goal, when its units are written. None when every goal is
 * reached or the next one waits for units that are not written yet.
 */
export function nextGoal(goals: readonly GoalProgress[]): GoalProgress | undefined {
  const next = goals.find((g) => g.state === 'next');
  return next?.written ? next : undefined;
}

/** One sentence that does a goal's task: the learner's form of a `say` item and its meaning. */
export type GoalSaying = { itemId: string; ar: string; heTranslit: string; he?: string };

/** A goal's sentences (`say`), each in the learner's form, with its first meaning; an item the lexicon lacks is left out. */
export function goalSayings(goal: Pick<SpeakingGoal, 'say'>, lexicon: Record<string, LexiconItem>, gender: Gender): GoalSaying[] {
  return goal.say.flatMap((itemId) => {
    const item = lexicon[itemId];
    if (!item) return [];
    const text = resolveGender(item.text, gender);
    const he = item.he[0];
    return [{ itemId, ar: text.ar, heTranslit: text.heTranslit, ...(he ? { he: heG(he, gender) } : {}) }];
  });
}

/**
 * The goal a unit leads to (ADR 0036 §6): the first goal of the unit's level whose last unit is at or after it in `unitOrder`
 * (course order). None when no goal of its level comes at or after it.
 */
export function goalOfUnit(goals: readonly GoalProgress[], unitId: string, unitOrder: readonly string[]): GoalProgress | undefined {
  const at = unitOrder.indexOf(unitId);
  const level = lineLevelOfUnit(unitId);
  if (at < 0 || !level) return undefined;
  return goals.find((g) => g.goal.level === level && unitOrder.indexOf(g.lastUnit) >= at);
}

/** An extension lesson (ADR 0035 §3): a lesson of a unit's `extras`. */
export type ExtensionLesson = { lessonId: string; unitId: string; newItems: readonly string[] };
/** `open`: its unit's last step is done and the unit's extension lessons before it were played. */
export type ExtensionState = 'done' | 'open' | 'locked';
export type ExtensionProgress = ExtensionLesson & { level: LineLevel; state: ExtensionState; wordsLearned: number };

/**
 * Every extension lesson with its state and the words learned of it. `lessons` in path order (the units in course order, each
 * unit's `extras` in order). A unit's extension lessons open once its last step is done (ADR 0036 §5), one after the other:
 * each may use the words of the ones before it (the validator's rule).
 */
export function extensionProgress(input: {
  lessons: readonly ExtensionLesson[];
  steps: readonly PathStep[];
  state: PathState;
  played: (lessonId: string) => boolean;
  learned: (itemId: string) => boolean;
}): ExtensionProgress[] {
  const byUnit = stepsByUnit(input.steps);
  const blocked = new Set<string>();
  const out: ExtensionProgress[] = [];
  for (const l of input.lessons) {
    const level = lineLevelOfUnit(l.unitId);
    if (!level) continue;
    const last = byUnit.get(l.unitId)?.at(-1);
    const unitDone = last !== undefined && isDone(input.state, last);
    const played = input.played(l.lessonId);
    const state: ExtensionState = played ? 'done' : unitDone && !blocked.has(l.unitId) ? 'open' : 'locked';
    if (!played) blocked.add(l.unitId);
    out.push({ ...l, level, state, wordsLearned: l.newItems.filter((id) => input.learned(id)).length });
  }
  return out;
}

export type LevelExtras = {
  level: LineLevel;
  lessons: number;
  lessonsDone: number;
  /** Words the level's extension lessons teach, and how many of them the learner has learned. */
  words: number;
  wordsLearned: number;
  /** The lessons by unit, in path order. */
  byUnit: { unitId: string; lessons: ExtensionProgress[] }[];
};

/** A level's extension area (ADR 0036 §4, §5): the extension lessons of its units. Undefined when it has none (no spur). */
export function levelExtras(level: LineLevel, extensions: readonly ExtensionProgress[]): LevelExtras | undefined {
  const mine = extensions.filter((e) => e.level === level);
  if (mine.length === 0) return undefined;
  const words = new Set<string>();
  const byUnit: LevelExtras['byUnit'] = [];
  for (const e of mine) {
    const group = byUnit.at(-1);
    if (group?.unitId === e.unitId) group.lessons.push(e);
    else byUnit.push({ unitId: e.unitId, lessons: [e] });
    for (const id of e.newItems) words.add(id);
  }
  return {
    level,
    lessons: mine.length,
    lessonsDone: mine.filter((e) => e.state === 'done').length,
    words: words.size,
    // An item is the new item of one lesson only (`introducedIn`, the validator's T5), so the lessons' counts add up.
    wordsLearned: mine.reduce((n, e) => n + e.wordsLearned, 0),
    byUnit,
  };
}

/**
 * Where a level in the path draws each extension lesson (ADR 0036 §6): after the goal its unit leads to (`goal:<id>`), or
 * after its unit when it leads to none (`unit:<id>`). In path order, each group in path order.
 */
export function extensionAnchors(
  extensions: readonly ExtensionProgress[],
  goals: readonly GoalProgress[],
  unitOrder: readonly string[],
): Map<string, ExtensionProgress[]> {
  const out = new Map<string, ExtensionProgress[]>();
  for (const e of extensions) {
    const goal = goalOfUnit(goals, e.unitId, unitOrder);
    const key = goal ? `goal:${goal.goal.id}` : `unit:${e.unitId}`;
    const list = out.get(key);
    if (list) list.push(e);
    else out.set(key, [e]);
  }
  return out;
}

/** ADR 0036 §6: the extension lesson Continue plays for a level the learner put in the path, else open. */
export type ExtrasGate = { kind: 'open' } | { kind: 'extra'; lessonId: string };

/**
 * The first open extension lesson of a level in the path (`inPath`) whose unit's goal is reached (`goalOfUnit`; a unit that
 * leads to no goal: once the unit is done, which `open` already says). Extension lessons never delay a goal.
 */
export function extrasGate(input: {
  extensions: readonly ExtensionProgress[];
  goals: readonly GoalProgress[];
  unitOrder: readonly string[];
  inPath: ReadonlySet<LineLevel>;
}): ExtrasGate {
  for (const e of input.extensions) {
    if (e.state !== 'open' || !input.inPath.has(e.level)) continue;
    const goal = goalOfUnit(input.goals, e.unitId, input.unitOrder);
    if (!goal || goal.state === 'reached') return { kind: 'extra', lessonId: e.lessonId };
  }
  return { kind: 'open' };
}

/**
 * The level whose material the step at `index` finishes (ADR 0036 §7): the step is the last one of its level's last unit
 * (`LEVEL_LAST_UNIT`), its checkpoint when it has one. Undefined for any other step.
 */
export function levelClosedByStep(steps: readonly PathStep[], index: number): LineCefrLevel | undefined {
  const finish = unitFinishedByStep(steps, index);
  if (!finish) return undefined;
  return LINE_CEFR_LEVELS.find((level) => LEVEL_LAST_UNIT[level] === finish.unitId);
}

/**
 * The level a session closed (ADR 0036 §7): the last step of its last unit (`levelClosedByStep`) was not done in `before`
 * and is done in `after`. A replay closes nothing; a unit test that jumps past the step closes it too.
 */
export function levelClosedBetween(steps: readonly PathStep[], before: PathState, after: PathState): LineCefrLevel | undefined {
  const byUnit = stepsByUnit(steps);
  return LINE_CEFR_LEVELS.find((level) => {
    const closing = byUnit.get(LEVEL_LAST_UNIT[level]!)?.at(-1);
    return closing !== undefined && !isDone(before, closing) && isDone(after, closing);
  });
}
