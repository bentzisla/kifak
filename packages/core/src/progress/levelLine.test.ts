import type { LexiconItem, SpeakingGoal } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import {
  extensionAnchors,
  extensionProgress,
  extrasGate,
  goalSayings,
  nextGoal,
  goalOfUnit,
  goalProgress,
  levelClosedBetween,
  levelClosedByStep,
  levelExtras,
  lineLevelOfUnit,
  lineStations,
  type ExtensionLesson,
} from './levelLine';
import { continueAction, continueLabel, type PathStep } from './path';

const lesson = (lessonId: string): PathStep => ({ kind: 'lesson', lessonId });
const checkpoint = (unitId: string): PathStep => ({ kind: 'checkpoint', unitId });

// A1: u15, u16 · A2: u17, u18, u24 · B1: u25 (written), u26 (not written yet).
const steps: PathStep[] = [
  lesson('u15.l1'), // 0
  lesson('u15.l2'), // 1
  lesson('u16.l1'), // 2
  checkpoint('u16'), // 3
  lesson('u17.l1'), // 4
  lesson('u17.l2'), // 5
  lesson('u18.l1'), // 6
  lesson('u18.l2'), // 7
  checkpoint('u18'), // 8
  lesson('u24.l1'), // 9
  checkpoint('u24'), // 10
  lesson('u25.l1'), // 11
  lesson('u25.l2'), // 12
];
const units = ['u15', 'u16', 'u17', 'u18', 'u24', 'u25', 'u26'];
const planned = (unitId: string) => (unitId === 'u26' ? 12 : 0);

const goal = (id: string, level: SpeakingGoal['level'], goalUnits: string[], extra: Partial<SpeakingGoal> = {}): SpeakingGoal => ({
  id,
  level,
  he: id,
  units: goalUnits,
  say: ['c.x'],
  ...extra,
});
const goals: SpeakingGoal[] = [
  goal('a1.greet', 'A1', ['u15', 'u16']),
  goal('a2.yesterday', 'A2', ['u17', 'u18'], { checkpoint: 'u18' }),
  goal('a2.story', 'A2', ['u24']),
  goal('b1.experience', 'B1', ['u25', 'u26']),
];

describe('lineLevelOfUnit (ADR 0036 §1)', () => {
  it('puts each unit under its level, the reading track first and the deepening last', () => {
    expect(['r03', 'u01', 'u16', 'u17', 'u24', 'u25', 'u42', 'u43', 'u62', 'u63', 'u79'].map(lineLevelOfUnit)).toEqual([
      'reading',
      'A1',
      'A1',
      'A2',
      'A2',
      'B1',
      'B1',
      'B2',
      'B2',
      'deep',
      'deep',
    ]);
  });

  it('has no level for the sounds unit or an id that is not a unit', () => {
    expect(lineLevelOfUnit('u00')).toBeUndefined();
    expect(lineLevelOfUnit('checkpoint.u03')).toBeUndefined();
  });
});

describe('lineStations', () => {
  it('folds the levels behind, opens the one that holds the next step, and counts the steps left to its end', () => {
    const stations = lineStations({ units, steps, state: { nextIndex: 6 }, plannedSteps: planned });
    expect(stations.map((s) => [s.level, s.state])).toEqual([
      ['A1', 'done'],
      ['A2', 'current'],
      ['B1', 'ahead'],
    ]);
    expect(stations[1]).toMatchObject({ units: ['u17', 'u18', 'u24'], stepsLeft: 5, estimated: false, unitShares: [1, 0, 0], hasCatchUp: false });
  });

  it('counts the planned steps of a unit not written yet, as an estimate', () => {
    const b1 = lineStations({ units, steps, state: { nextIndex: 6 }, plannedSteps: planned })[2]!;
    expect(b1).toMatchObject({ units: ['u25', 'u26'], stepsLeft: 2 + 12, estimated: true, unitShares: [0, 0] });
  });

  it('fills a unit segment by the share of its steps done', () => {
    const a2 = lineStations({ units, steps, state: { nextIndex: 7 }, plannedSteps: planned })[1]!;
    expect(a2.unitShares).toEqual([1, 1 / 3, 0]);
  });

  it('keeps a level with an open catch-up lesson folded, and says it has one', () => {
    const a1 = lineStations({ units, steps, state: { nextIndex: 6, newBefore: [1] }, plannedSteps: planned })[0]!;
    expect(a1).toMatchObject({ state: 'done', hasCatchUp: true, stepsLeft: 1, unitShares: [0.5, 1] });
  });

  it('at the end of what is written, the level still being written is the current one', () => {
    const stations = lineStations({ units, steps, state: { nextIndex: steps.length }, plannedSteps: planned });
    expect(stations.map((s) => s.state)).toEqual(['done', 'done', 'current']);
    expect(stations[2]).toMatchObject({ stepsLeft: 12, estimated: true });
  });

  it('has no current level once everything is finished', () => {
    const stations = lineStations({ units: ['u15', 'u16'], steps: steps.slice(0, 4), state: { nextIndex: 4 } });
    expect(stations.map((s) => s.state)).toEqual(['done']);
  });

  it('draws the reading track as its own station before A1, and never the sounds unit', () => {
    const withReading: PathStep[] = [lesson('r01.l1'), lesson('u15.l1')];
    const stations = lineStations({ units: ['u00', 'r01', 'u15'], steps: withReading, state: { nextIndex: 0 } });
    expect(stations.map((s) => [s.level, s.state, s.units])).toEqual([
      ['reading', 'current', ['r01']],
      ['A1', 'ahead', ['u15']],
    ]);
  });
});

describe('goalProgress (ADR 0036 §2)', () => {
  it('a goal is reached when every step of its units is done; the first one not reached is next', () => {
    const progress = goalProgress({ goals, steps, state: { nextIndex: 6 } });
    expect(progress.map((g) => [g.goal.id, g.state])).toEqual([
      ['a1.greet', 'reached'],
      ['a2.yesterday', 'next'],
      ['a2.story', 'ahead'],
      ['b1.experience', 'ahead'],
    ]);
  });

  it('counts the steps of its units: done, left and in all, and names its last unit', () => {
    const next = goalProgress({ goals, steps, state: { nextIndex: 6 } })[1]!;
    expect(next).toMatchObject({ lastUnit: 'u18', stepsDone: 2, stepsTotal: 5, stepsLeft: 3, written: true });
  });

  it('a goal whose units are not all written says so', () => {
    const b1 = goalProgress({ goals, steps, state: { nextIndex: 6 } })[3]!;
    expect(b1).toMatchObject({ lastUnit: 'u26', written: false, stepsTotal: 2, stepsLeft: 2 });
  });

  it('an open catch-up lesson in its units counts as a step left, so the goal is not reached', () => {
    const progress = goalProgress({ goals, steps, state: { nextIndex: 6, newBefore: [1] } });
    expect(progress[0]).toMatchObject({ state: 'next', stepsLeft: 1 });
    expect(progress[1]!.state).toBe('ahead');
  });

  it('every goal is reached at the end of the path, except one whose units are not written yet', () => {
    const progress = goalProgress({ goals, steps, state: { nextIndex: steps.length } });
    expect(progress.map((g) => g.state)).toEqual(['reached', 'reached', 'reached', 'next']);
  });
});

describe('goalOfUnit (ADR 0036 §6)', () => {
  const progress = goalProgress({ goals, steps, state: { nextIndex: 6 } });

  it('is the goal that names the unit, or the first goal of its level after it', () => {
    expect(goalOfUnit(progress, 'u17', units)?.goal.id).toBe('a2.yesterday');
    expect(goalOfUnit(progress, 'u18', units)?.goal.id).toBe('a2.yesterday');
    const without18 = goalProgress({ goals: [goal('a2.story', 'A2', ['u18', 'u24'])], steps, state: { nextIndex: 6 } });
    expect(goalOfUnit(without18, 'u17', units)?.goal.id).toBe('a2.story');
  });

  it('is none when no goal of its level comes at or after it', () => {
    const progressWithoutStory = goalProgress({ goals: goals.filter((g) => g.id !== 'a2.story'), steps, state: { nextIndex: 6 } });
    expect(goalOfUnit(progressWithoutStory, 'u24', units)).toBeUndefined();
  });
});

describe('extension lessons (ADR 0035 §3, ADR 0036 §4-§6)', () => {
  const lessons: ExtensionLesson[] = [
    { lessonId: 'u16.l3', unitId: 'u16', newItems: ['w.a', 'w.b'] },
    { lessonId: 'u16.l4', unitId: 'u16', newItems: ['w.c'] },
    { lessonId: 'u17.l3', unitId: 'u17', newItems: ['w.d'] },
    { lessonId: 'u24.l2', unitId: 'u24', newItems: ['w.e'] },
  ];
  const learned = new Set(['w.a', 'w.c']);
  const progressAt = (nextIndex: number, played: string[]) =>
    extensionProgress({ lessons, steps, state: { nextIndex }, played: (id) => played.includes(id), learned: (id) => learned.has(id) });

  it('a unit\'s extension lessons open once its last step is done, one after the other', () => {
    expect(progressAt(6, ['u16.l3']).map((l) => [l.lessonId, l.level, l.state])).toEqual([
      ['u16.l3', 'A1', 'done'],
      ['u16.l4', 'A1', 'open'],
      ['u17.l3', 'A2', 'open'],
      ['u24.l2', 'A2', 'locked'],
    ]);
    expect(progressAt(6, []).map((l) => l.state)).toEqual(['open', 'locked', 'open', 'locked']);
    expect(progressAt(5, []).map((l) => l.state)).toEqual(['open', 'locked', 'locked', 'locked']);
  });

  it('counts the words learned of each lesson', () => {
    expect(progressAt(6, ['u16.l3']).map((l) => l.wordsLearned)).toEqual([1, 1, 0, 0]);
  });

  it('sums up a level: lessons, words, and the lessons by unit', () => {
    const a1 = levelExtras('A1', progressAt(6, ['u16.l3']));
    expect(a1).toMatchObject({ level: 'A1', lessons: 2, lessonsDone: 1, words: 3, wordsLearned: 2 });
    expect(a1?.byUnit.map((g) => [g.unitId, g.lessons.map((l) => l.lessonId)])).toEqual([['u16', ['u16.l3', 'u16.l4']]]);
  });

  it('a level with no extension lesson has none', () => {
    expect(levelExtras('B1', progressAt(6, []))).toBeUndefined();
  });

  describe('the in-path gate', () => {
    const gateAt = (nextIndex: number, inPath: string[], played: string[] = []) =>
      extrasGate({
        extensions: progressAt(nextIndex, played),
        goals: goalProgress({ goals, steps, state: { nextIndex } }),
        unitOrder: units,
        inPath: new Set(inPath as never[]),
      });

    it('plays the first open extension lesson of a level in the path once the goal its unit leads to is reached', () => {
      expect(gateAt(6, ['A1'])).toEqual({ kind: 'extra', lessonId: 'u16.l3' });
      expect(gateAt(6, ['A1'], ['u16.l3'])).toEqual({ kind: 'extra', lessonId: 'u16.l4' });
      expect(gateAt(6, ['A1'], ['u16.l3', 'u16.l4'])).toEqual({ kind: 'open' });
    });

    it('waits for the goal: a unit\'s extension lessons never delay the goal it leads to', () => {
      expect(gateAt(6, ['A2'])).toEqual({ kind: 'open' });
      expect(gateAt(9, ['A2'])).toEqual({ kind: 'extra', lessonId: 'u17.l3' });
    });

    it('is open for a level beside the path (the default)', () => {
      expect(gateAt(9, [])).toEqual({ kind: 'open' });
    });

    it('comes after the catch-up lessons and before the next step in Continue', () => {
      const extras = gateAt(9, ['A2']);
      expect(continueAction({ path: steps, state: { nextIndex: 9 }, extras })).toEqual({ kind: 'extra', lessonId: 'u17.l3' });
      expect(continueAction({ path: steps, state: { nextIndex: 9 }, extras, catchUp: { kind: 'catchUp', lessonId: 'u15.l2' } })).toEqual({
        kind: 'catchUp',
        lessonId: 'u15.l2',
      });
      expect(continueAction({ path: steps, state: { nextIndex: 9 }, extras: { kind: 'open' } })).toEqual({ kind: 'lesson', lessonId: 'u24.l1' });
    });

    it('says what Continue plays', () => {
      expect(continueLabel({ kind: 'extra', lessonId: 'u17.l3' }, { unitNumber: 17, unitTitleHe: 'מה עשית אתמול?' })).toEqual({
        caption: 'מילים נוספות',
        detail: 'יחידה 17 · מה עשית אתמול?',
        accessibilityLabel: 'המשך, מילים נוספות, יחידה 17 · מה עשית אתמול?',
      });
    });
  });
});

describe('levelClosedByStep (ADR 0036 §7)', () => {
  it('is the level whose last unit the step finishes', () => {
    expect(levelClosedByStep(steps, 3)).toBe('A1');
    expect(levelClosedByStep(steps, 10)).toBe('A2');
  });

  it('is none for any other step, a unit that is not a level\'s last, or a level not written to its end', () => {
    expect(levelClosedByStep(steps, 2)).toBeUndefined();
    expect(levelClosedByStep(steps, 8)).toBeUndefined();
    expect(levelClosedByStep(steps, 12)).toBeUndefined();
    expect(levelClosedByStep(steps, 99)).toBeUndefined();
  });
});

describe('levelClosedBetween (ADR 0036 §7)', () => {
  it('is the level whose closing step a session completed', () => {
    expect(levelClosedBetween(steps, { nextIndex: 3 }, { nextIndex: 4 })).toBe('A1');
    expect(levelClosedBetween(steps, { nextIndex: 10 }, { nextIndex: 11 })).toBe('A2');
  });

  it('a unit test that jumps past the closing step closes the level too', () => {
    expect(levelClosedBetween(steps, { nextIndex: 9 }, { nextIndex: 11 })).toBe('A2');
  });

  it('is none for a replay, a step that is not a closing one, or a closing step still ahead', () => {
    expect(levelClosedBetween(steps, { nextIndex: 4 }, { nextIndex: 4 })).toBeUndefined();
    expect(levelClosedBetween(steps, { nextIndex: 5 }, { nextIndex: 6 })).toBeUndefined();
    expect(levelClosedBetween(steps, { nextIndex: 2 }, { nextIndex: 3 })).toBeUndefined();
  });
});

describe('nextGoal (ADR 0036 §3)', () => {
  it('is the next goal while its units are written and the path goes on', () => {
    expect(nextGoal(goalProgress({ goals, steps, state: { nextIndex: 6 } }))?.goal.id).toBe('a2.yesterday');
  });

  it('is none when the next goal\'s units are not written yet', () => {
    expect(nextGoal(goalProgress({ goals, steps, state: { nextIndex: steps.length } }))).toBeUndefined();
  });

  it('is none when every goal is reached', () => {
    expect(nextGoal(goalProgress({ goals: goals.slice(0, 3), steps, state: { nextIndex: steps.length } }))).toBeUndefined();
  });
});

describe('goalSayings', () => {
  const item = (id: string, extra: Partial<LexiconItem>): LexiconItem =>
    ({ id, kind: 'chunk', he: ['מה עשית אתמול?'], reviewStatus: 'draft', introducedIn: 'u17.l1', audio: [], text: { ar: 'شو عملت مبارح؟', heTranslit: 'שוּ עמלת מבּארח?' }, ...extra }) as LexiconItem;
  const lexicon: Record<string, LexiconItem> = {
    'c.yesterday': item('c.yesterday', {
      he: ['מה {עשית|עשית} אתמול?'],
      text: { ar: 'شو عملت مبارح؟', heTranslit: 'שוּ עמִלת מבּארח?', byGender: { f: { ar: 'شو عملتي مبارح؟', heTranslit: 'שוּ עמִלתי מבּארח?' } } },
    }),
    'c.not_yet': item('c.not_yet', { he: ['עוד לא אכלתי'], text: { ar: 'لسّا ما أكلت', heTranslit: 'לסּא מא אכלת' } }),
  };
  const yesterday = goal('a2.yesterday', 'A2', ['u17'], { say: ['c.yesterday', 'c.not_yet', 'c.missing'] as never });

  it('gives each sentence in the learner\'s form, with its meaning; an unknown item is left out', () => {
    expect(goalSayings(yesterday, lexicon, 'f')).toEqual([
      { itemId: 'c.yesterday', ar: 'شو عملتي مبارح؟', heTranslit: 'שוּ עמִלתי מבּארח?', he: 'מה עשית אתמול?' },
      { itemId: 'c.not_yet', ar: 'لسّا ما أكلت', heTranslit: 'לסּא מא אכלת', he: 'עוד לא אכלתי' },
    ]);
    expect(goalSayings(yesterday, lexicon, 'm')[0]!.ar).toBe('شو عملت مبارح؟');
  });
});

describe('extensionAnchors (ADR 0036 §6)', () => {
  it('puts a unit\'s extension lessons after the goal it leads to, or after the unit when it leads to none', () => {
    const lessons: ExtensionLesson[] = [
      { lessonId: 'u16.l3', unitId: 'u16', newItems: [] },
      { lessonId: 'u17.l3', unitId: 'u17', newItems: [] },
      { lessonId: 'u18.l3', unitId: 'u18', newItems: [] },
      { lessonId: 'u24.l2', unitId: 'u24', newItems: [] },
    ];
    const extensions = extensionProgress({ lessons, steps, state: { nextIndex: 6 }, played: () => false, learned: () => false });
    const progress = goalProgress({ goals: goals.filter((g) => g.id !== 'a2.story'), steps, state: { nextIndex: 6 } });
    const anchors = extensionAnchors(extensions, progress, units);
    expect([...anchors].map(([key, ls]) => [key, ls.map((l) => l.lessonId)])).toEqual([
      ['goal:a1.greet', ['u16.l3']],
      ['goal:a2.yesterday', ['u17.l3', 'u18.l3']],
      ['unit:u24', ['u24.l2']],
    ]);
  });
});
