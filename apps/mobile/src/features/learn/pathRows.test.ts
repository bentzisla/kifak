import type { ExtensionProgress, GoalProgress, LineStation } from '@app/core';
import { describe, expect, it } from 'vitest';

import { pathRows, type PathRow } from './pathRows';

/* ADR 0036 §1, §2, §4, §6: the Path tab's line as rows, in order, each behind the learner, at the frontier or ahead. */

const station = (level: LineStation['level'], units: string[], state: LineStation['state'], extra: Partial<LineStation> = {}): LineStation => ({
  level,
  units,
  state,
  stepsLeft: 0,
  estimated: false,
  unitShares: units.map(() => 0),
  hasCatchUp: false,
  ...extra,
});

const goal = (id: string, level: 'A1' | 'A2' | 'B1', lastUnit: string, state: GoalProgress['state']): GoalProgress => ({
  goal: { id, level, he: id, units: [lastUnit], say: ['c.x'] },
  state,
  lastUnit,
  stepsDone: 0,
  stepsTotal: 3,
  stepsLeft: 3,
  written: true,
});

const ext = (lessonId: string, state: ExtensionProgress['state']): ExtensionProgress => ({
  lessonId,
  unitId: lessonId.split('.')[0]!,
  newItems: ['w.a'],
  level: 'A2',
  state,
  wordsLearned: 0,
});

const stations = [station('A1', ['u15', 'u16'], 'done'), station('A2', ['u17', 'u18', 'u24'], 'current'), station('B1', ['u25', 'u26'], 'ahead')];
const goals = [goal('a1.end', 'A1', 'u16', 'reached'), goal('a2.yesterday', 'A2', 'u17', 'reached'), goal('a2.plans', 'A2', 'u18', 'next'), goal('a2.story', 'A2', 'u24', 'ahead')];
const unitOrder = ['u15', 'u16', 'u17', 'u18', 'u24', 'u25', 'u26'];
const written = new Set(['u15', 'u16', 'u17', 'u18', 'u24', 'u25']);
const base = {
  stations,
  goals,
  extensions: [] as ExtensionProgress[],
  unitOrder,
  inPath: new Set<never>(),
  sectionEnds: new Map([['u16', 2], ['u24', 3]]),
  frontierUnit: 'u18',
  writtenUnits: written,
  toggled: new Map(),
};

const shape = (rows: PathRow[]) =>
  rows.map((r) => {
    switch (r.kind) {
      case 'station':
        return `${r.station.level}${r.open ? '' : ' (folded)'}:${r.phase}`;
      case 'unit':
        return `${r.unitId}:${r.phase}`;
      case 'goal':
        return `goal ${r.goal.goal.id}:${r.phase}`;
      case 'refresh':
        return `refresh ${r.sectionId}:${r.phase}`;
      case 'extras':
        return `extras ${r.unitId} [${r.lessons.map((l) => l.lessonId).join(' ')}]:${r.phase}`;
      case 'spur':
        return `spur ${r.level}:${r.phase}`;
    }
  });

describe('pathRows', () => {
  it('folds a finished level and a level ahead, opens the current one, and draws each goal after its last unit', () => {
    expect(shape(pathRows(base))).toEqual([
      'A1 (folded):behind',
      'A2:behind',
      'u17:behind',
      'goal a2.yesterday:behind',
      'u18:frontier',
      'goal a2.plans:ahead',
      'u24:ahead',
      'goal a2.story:ahead',
      'refresh 3:ahead',
      'B1 (folded):ahead',
    ]);
  });

  it('opens a level the learner unfolded, and keeps a finished level open while it holds a catch-up lesson', () => {
    const rows = shape(pathRows({ ...base, toggled: new Map([['B1', true]]) }));
    expect(rows.slice(-3)).toEqual(['B1:ahead', 'u25:ahead', 'u26:ahead']);
    const catchUp = shape(pathRows({ ...base, stations: [station('A1', ['u15', 'u16'], 'done', { hasCatchUp: true }), ...stations.slice(1)] }));
    expect(catchUp.slice(0, 6)).toEqual(['A1:behind', 'u15:behind', 'u16:behind', 'goal a1.end:behind', 'refresh 2:behind', 'A2:behind']);
  });

  it('draws the spur of a level with extension lessons beside the path: after a folded finished level, and at the end of the current one', () => {
    const extensions = [{ ...ext('u15.l9', 'open'), level: 'A1' as const }, ext('u17.l9', 'open')];
    const rows = shape(pathRows({ ...base, extensions }));
    expect(rows.slice(0, 2)).toEqual(['A1 (folded):behind', 'spur A1:behind']);
    expect(rows.slice(-2)).toEqual(['spur A2:ahead', 'B1 (folded):ahead']);
  });

  it('a level in the path draws its extension lessons after the goal their unit leads to, by unit, and no spur', () => {
    const extensions = [ext('u17.l9', 'done'), ext('u17.l10', 'open'), ext('u18.l9', 'locked')];
    const rows = shape(pathRows({ ...base, extensions, inPath: new Set(['A2'] as const) }));
    expect(rows).toEqual([
      'A1 (folded):behind',
      'A2:behind',
      'u17:behind',
      'goal a2.yesterday:behind',
      'extras u17 [u17.l9 u17.l10]:behind',
      'u18:frontier',
      'goal a2.plans:ahead',
      'extras u18 [u18.l9]:ahead',
      'u24:ahead',
      'goal a2.story:ahead',
      'refresh 3:ahead',
      'B1 (folded):ahead',
    ]);
  });

  it('a finished level in the path stays open while one of its extension lessons is open', () => {
    const extensions = [{ ...ext('u16.l9', 'open'), level: 'A1' as const }];
    const rows = shape(pathRows({ ...base, extensions, inPath: new Set(['A1'] as const) }));
    expect(rows.slice(0, 6)).toEqual(['A1:behind', 'u15:behind', 'u16:behind', 'goal a1.end:behind', 'refresh 2:behind', 'extras u16 [u16.l9]:behind']);
  });

  it('a finished path is behind up to its last written unit; units not written yet are ahead', () => {
    const rows = shape(pathRows({ ...base, frontierUnit: undefined, toggled: new Map([['B1', true]]) }));
    expect(rows.slice(-3)).toEqual(['B1:behind', 'u25:behind', 'u26:ahead']);
  });
});
