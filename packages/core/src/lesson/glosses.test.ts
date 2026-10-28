import type { Exercise, LexiconItem } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { exerciseGlosses, glossTap, hintSubmitOptions, type GlossWhere } from './glosses';
import type { WordGloss } from '../text/word-gloss';

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text' | 'he'>): LexiconItem {
  return { kind: 'word', audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}

const kunt = item({ id: 'w.kunt', text: { ar: 'كنت', heTranslit: 'כֻּנְת' }, he: ['הייתי'] });
const hon = item({ id: 'w.hon', text: { ar: 'هون', heTranslit: 'הוֹן' }, he: ['פה'] });
const lexicon: Record<string, LexiconItem> = { [kunt.id]: kunt, [hon.id]: hon };
const introducedIds = new Set(Object.keys(lexicon));
const base = { gender: 'm' as const, lexicon, introducedIds, lessonOrder: ['u01.l1'] };

const typeAr: Exercise = { kind: 'type_ar', promptHe: 'הייתי פה', answers: ['كنت هون'] };
const translate: Exercise = {
  kind: 'translate_select',
  promptHe: 'פה',
  options: [{ ar: 'هون', heTranslit: 'הוֹן' }, { ar: 'كنت', heTranslit: 'כֻּנְת' }],
  answer: 0,
};
const he = (words: string[], index: number): GlossWhere => ({ lang: 'he', group: 'prompt', words, index });
const g = (ar: string, he: string, itemId: string): WordGloss => ({ itemId, ar, he, heTranslit: '' }) as WordGloss;

describe('exerciseGlosses (ADR 0020, audit ARC-08)', () => {
  it('a gloss is a hint only before the check', () => {
    expect(exerciseGlosses({ ...base, exercise: translate, answered: false }).hintMode).toBe('exercise');
    expect(exerciseGlosses({ ...base, exercise: typeAr, answered: false }).hintMode).toBe('items');
    expect(exerciseGlosses({ ...base, exercise: typeAr, answered: true }).hintMode).toBe('none');
    expect(exerciseGlosses({ ...base, exercise: undefined, answered: false }).hintMode).toBe('none');
  });

  it('a Hebrew prompt word of a production exercise opens the Arabic of the answer, as a hint', () => {
    const t = exerciseGlosses({ ...base, exercise: typeAr, answered: false }).tap(he(['הייתי', 'פה'], 1));
    expect(t?.words.map((w) => w.ar)).toEqual(['هون']);
    expect(t?.hint).toBe(true);
  });

  it('a fixed meaning wins over the lookup', () => {
    const fixed = g('x', 'y', 'w.x');
    expect(exerciseGlosses({ ...base, exercise: typeAr, answered: false }).glossesOf('هون', fixed)).toEqual({ glosses: [fixed] });
  });
});

describe('glossTap', () => {
  const hint = { words: [g('هون', 'פה', 'w.hon')], hint: true };
  const where = he(['הייתי', 'פה'], 1);
  const tap = (over: Partial<Parameters<typeof glossTap>[0]>) =>
    glossTap({ open: null, id: 'a', glosses: hint.words, tap: hint, where, hintMode: 'items', hinted: false, hintCostSeen: false, ...over });

  it('offers the hint first: the tap opens it without taking it', () => {
    const r = tap({});
    expect(r.open?.hint).toBe(true);
    expect(r.takesHint).toBe(false);
    expect(r.revealed).toBeUndefined();
  });

  it('a learner who knows the cost takes it with the tap, and the production hint is recorded', () => {
    const r = tap({ hintCostSeen: true });
    expect(r.takesHint).toBe(true);
    expect(r.revealed).toMatchObject({ ar: 'هون', itemId: 'w.hon', group: 'prompt', from: 1, to: 1 });
  });

  it('after a hint in this showing, the next one is recorded without being taken again', () => {
    const r = tap({ hinted: true });
    expect(r.takesHint).toBe(false);
    expect(r.revealed?.ar).toBe('هون');
  });

  it('a recognition hint reveals no item, and the same word again closes the popup', () => {
    expect(tap({ hintMode: 'exercise', hintCostSeen: true }).revealed).toBeUndefined();
    expect(tap({ open: tap({}).open }).open).toBeNull();
  });
});

describe('hintSubmitOptions (ADR 0020 §3, §5)', () => {
  const ctx = { lexicon, addressGender: 'm' as const };
  it('a recognition exercise is hinted as a whole', () => {
    expect(hintSubmitOptions({ exercise: translate, hinted: true, revealed: [], ctx })).toEqual({ hinted: true });
  });
  it('a production exercise costs the items its hints showed', () => {
    const revealed = [{ ar: 'هون', he: 'פה', itemId: 'w.hon', group: 'prompt', from: 1, to: 1 }];
    expect(hintSubmitOptions({ exercise: typeAr, hinted: true, revealed, ctx })).toEqual({ hintedItems: ['w.hon'] });
    expect(hintSubmitOptions({ exercise: typeAr, hinted: false, revealed: [], ctx })).toEqual({});
  });
});
