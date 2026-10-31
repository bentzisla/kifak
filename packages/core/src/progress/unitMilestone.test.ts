import { describe, expect, it } from 'vitest';
import type { CourseBundle, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import type { PathStep } from './path';
import {
  UNIT_MILESTONE_CAN_DO_MAX,
  unitBestSentence,
  unitCanDoHeadingHe,
  unitFinishedByStep,
  unitFinishedTitleHe,
  unitMilestoneCanDo,
} from './unitMilestone';

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const units = bundle.units;

/** The guided path as the app builds it (apps/mobile/src/data/content.ts `buildPath`): lessons, then the checkpoint if any. */
const path: PathStep[] = bundle.course.sections.flatMap((s) =>
  s.units.flatMap((cu) => {
    const unit = units.find((u) => u.id === cu.id);
    if (!unit) return [];
    return [
      ...unit.lessonsData.map((l): PathStep => ({ kind: 'lesson', lessonId: l.id })),
      ...(unit.checkpoint ? [{ kind: 'checkpoint', unitId: unit.id } as PathStep] : []),
    ];
  }),
);

const lessonStep = (lessonId: string): PathStep => ({ kind: 'lesson', lessonId });
const unitOfPathStep = (s: PathStep): string => (s.kind === 'checkpoint' ? s.unitId : s.lessonId.split('.')[0]!);

describe('unitFinishedByStep', () => {
  it('finishes a unit with its checkpoint, not with its last lesson', () => {
    const steps = [lessonStep('u01.l1'), lessonStep('u01.l2'), { kind: 'checkpoint', unitId: 'u01' } as PathStep, lessonStep('u02.l1')];
    expect(unitFinishedByStep(steps, 0)).toBeUndefined();
    expect(unitFinishedByStep(steps, 1)).toBeUndefined();
    expect(unitFinishedByStep(steps, 2)).toEqual({ unitId: 'u01', by: 'checkpoint' });
    expect(unitFinishedByStep(steps, 3)).toEqual({ unitId: 'u02', by: 'lesson' });
  });

  it('finishes a unit without a checkpoint with its last lesson', () => {
    const steps = [lessonStep('u05.l1'), lessonStep('u05.l2'), lessonStep('u06.l1')];
    expect(unitFinishedByStep(steps, 1)).toEqual({ unitId: 'u05', by: 'lesson' });
  });

  it('is undefined outside the path', () => {
    const steps = [lessonStep('u01.l1')];
    expect(unitFinishedByStep(steps, -1)).toBeUndefined();
    expect(unitFinishedByStep(steps, 1)).toBeUndefined();
    expect(unitFinishedByStep([], 0)).toBeUndefined();
  });

  it('finishes exactly one step of every unit of the real course, the last one on the path', () => {
    const finishers = path.flatMap((_, i) => {
      const f = unitFinishedByStep(path, i);
      return f ? [{ i, ...f }] : [];
    });
    const unitsOnPath = units.filter((u) => u.lessonsData.length > 0);
    expect(finishers.map((f) => f.unitId)).toEqual(unitsOnPath.map((u) => u.id));
    for (const f of finishers) {
      const unit = units.find((u) => u.id === f.unitId)!;
      expect(f.by).toBe(unit.checkpoint ? 'checkpoint' : 'lesson');
      const step = path[f.i]!;
      if (unit.checkpoint) expect(step).toEqual({ kind: 'checkpoint', unitId: unit.id });
      else expect(step).toEqual({ kind: 'lesson', lessonId: unit.lessonsData.at(-1)!.id });
      // Nothing of the unit comes after it.
      expect(path.slice(f.i + 1).some((s) => unitOfPathStep(s) === unit.id)).toBe(false);
    }
  });
});

describe('unitBestSentence on the real course', () => {
  for (const gender of ['m', 'f'] as const) {
    it(`gives every unit a playable sentence for ${gender}, from its finishing step`, () => {
      const missing: string[] = [];
      for (const unit of units) {
        // Section 0 (u00) is off the guided path: no milestone, and its sound lessons have no sentence to say.
        if (unit.lessonsData.length === 0 || unit.section === 0) continue;
        const by = unit.checkpoint ? 'checkpoint' : 'lesson';
        const s = unitBestSentence(unit, by, lexicon, gender);
        if (!s || !s.text.ar || !s.source.ar) missing.push(unit.id);
        else if (by === 'checkpoint') {
          const firstUserTurn = unit.checkpoint!.turns.find((l) => l.speaker === 'user' && l.userTask)!;
          expect(s.source).toEqual(firstUserTurn.text);
        }
      }
      expect(missing).toEqual([]);
    });
  }
});

describe('unitBestSentence on authored lessons', () => {
  const ar = (text: string) => ({ ar: text, heTranslit: text });
  const lesson = (id: string, exercises: Lesson['exercises']): Lesson => ({ id, type: 'real_life', newItems: [], reviewItems: [], exercises });
  const speak = lesson('u99.l2', [{ kind: 'speak', target: ar('مرحبا'), promptHe: 'אמרו: שלום' }]);
  const silent = lesson('u99.l3', [{ kind: 'read_select', prompt: ar('مرحبا'), options: ['a', 'b'], answer: 0 }]);

  it('falls back to the latest earlier lesson that has a speaking exercise', () => {
    const s = unitBestSentence({ lessonsData: [speak, silent] }, 'lesson', {}, 'm');
    expect(s?.text.ar).toBe('مرحبا');
    expect(s?.he).toBe('שלום');
  });

  it('is null when nothing in the unit is spoken, and for a checkpoint with no spoken turn', () => {
    expect(unitBestSentence({ lessonsData: [silent] }, 'lesson', {}, 'm')).toBeNull();
    const turns = [{ speaker: 'abu', text: ar('اهلا') }];
    expect(unitBestSentence({ lessonsData: [silent], checkpoint: { promptHe: '', rubricHe: [], turns } }, 'checkpoint', {}, 'f')).toBeNull();
  });

  it('uses the checkpoint hint as the situation when the lexicon has no meaning', () => {
    const turns = [{ speaker: 'user', text: { ...ar('شو'), byGender: { m: ar('شو'), f: ar('شوو') } }, userTask: 'speak' as const, hintHe: 'ברכו {אותו|אותה}' }];
    const s = unitBestSentence({ lessonsData: [], checkpoint: { promptHe: '', rubricHe: [], turns } }, 'checkpoint', {}, 'f');
    expect(s?.text.ar).toBe('شوو');
    expect(s?.situationHe).toBe('ברכו אותה');
    expect(s?.he).toBeUndefined();
  });
});

describe('milestone copy', () => {
  it('names the unit', () => {
    expect(unitFinishedTitleHe(3, 'בית קפה')).toBe('סיימת את יחידה 3 · בית קפה');
    expect(unitFinishedTitleHe(undefined, 'בית קפה')).toBe('סיימת את יחידה · בית קפה');
  });

  it('addresses the learner in their gender', () => {
    expect(unitCanDoHeadingHe('m')).toBe('עכשיו אתה יכול:');
    expect(unitCanDoHeadingHe('f')).toBe('עכשיו את יכולה:');
  });

  it('shows at most three can-do lines, shortened and gendered, and none when the unit has none', () => {
    const unit = { canDoHe: ['a', 'b', 'c', 'd', '{אתה|את} e'] };
    expect(unitMilestoneCanDo(unit, 'm', (l) => l.toUpperCase())).toEqual(['A', 'B', 'C']);
    expect(UNIT_MILESTONE_CAN_DO_MAX).toBe(3);
    expect(unitMilestoneCanDo({ canDoHe: ['{אתה|את} שואל'] }, 'f')).toEqual(['את שואל']);
    expect(unitMilestoneCanDo({}, 'm')).toEqual([]);
  });

  it('every real unit has can-do lines to show', () => {
    const none = units.filter((u) => u.lessonsData.length > 0 && unitMilestoneCanDo(u, 'm').length === 0).map((u) => u.id);
    expect(none).toEqual([]);
  });
});
