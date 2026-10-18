import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { newCard } from '../srs/fsrs';
import type { ReviewEntry, SessionEvent } from '../sync/types';
import { buildReviewLesson } from '../practice/review';
import { generateContrastExercise } from '../practice/generate';
import { deriveConfusionPairs, deriveMistakes, partnersOf, type ConfusionPair } from './pairs';
import { explainCardAt, pickRemedy, remedyCardsOf, type PickRemedyInput } from './remedy';
import { hardItems } from './hard';

const NOW = new Date('2026-10-18T12:00:00Z');
const daysAgo = (n: number, hour = 12) => new Date(NOW.getTime() - n * 86_400_000 + (hour - 12) * 3_600_000).toISOString();
const dayOf = (iso: string) => iso.slice(0, 10);

let n = 0;
function session(at: string, reviews: Omit<ReviewEntry, 'at'>[], stepId?: string): SessionEvent {
  return {
    id: `e${n++}`,
    type: 'session',
    createdAt: at,
    sessionKind: 'lesson',
    completedStep: true,
    localDay: dayOf(at),
    xp: 10,
    accuracy: 1,
    reviews: reviews.map((r) => ({ ...r, at })),
    ...(stepId ? { stepId } : {}),
  };
}
const confused = (itemId: string, otherItemId: string): Omit<ReviewEntry, 'at'> => ({ itemId, grade: 'again', mistake: { type: 'confusion', otherItemId } });
const contrastRight = (itemId: string, contrast: string): Omit<ReviewEntry, 'at'> => ({ itemId, grade: 'good', contrast });

describe('deriveConfusionPairs (ADR 0018 §3)', () => {
  it('two confusions in 30 days, in either direction, make an active pair', () => {
    const events = [session(daysAgo(10), [confused('w.b', 'w.a')]), session(daysAgo(2), [confused('w.a', 'w.b')])];
    expect(deriveConfusionPairs(events, NOW)).toEqual([{ a: 'w.a', b: 'w.b', confusions: 2, lastAt: daysAgo(2) }]);
  });

  it('one confusion, or two with one older than 30 days, is not a pair', () => {
    expect(deriveConfusionPairs([session(daysAgo(1), [confused('w.a', 'w.b')])], NOW)).toEqual([]);
    expect(deriveConfusionPairs([session(daysAgo(31), [confused('w.a', 'w.b')]), session(daysAgo(1), [confused('w.a', 'w.b')])], NOW)).toEqual([]);
  });

  it('a duplicated event counts once', () => {
    const e = session(daysAgo(1), [confused('w.a', 'w.b')]);
    expect(deriveConfusionPairs([e, e], NOW)).toEqual([]);
  });

  it('is retired after right contrast answers on 3 different local days after the last confusion', () => {
    const base = [session(daysAgo(10), [confused('w.a', 'w.b')]), session(daysAgo(9), [confused('w.a', 'w.b')])];
    const twoDays = [...base, session(daysAgo(5), [contrastRight('w.a', 'w.b')]), session(daysAgo(4), [contrastRight('w.b', 'w.a')])];
    expect(deriveConfusionPairs(twoDays, NOW)).toHaveLength(1);
    // Two right answers on the same day are one day.
    expect(deriveConfusionPairs([...twoDays, session(daysAgo(4, 18), [contrastRight('w.a', 'w.b')])], NOW)).toHaveLength(1);
    expect(deriveConfusionPairs([...twoDays, session(daysAgo(3), [contrastRight('w.a', 'w.b')])], NOW)).toEqual([]);
    // A contrast graded again does not count, and one before the last confusion does not either.
    expect(deriveConfusionPairs([...twoDays, session(daysAgo(3), [{ itemId: 'w.a', grade: 'again', contrast: 'w.b' }])], NOW)).toHaveLength(1);
    const early = [session(daysAgo(20), [contrastRight('w.a', 'w.b')]), ...twoDays];
    expect(deriveConfusionPairs(early, NOW)).toHaveLength(1);
  });

  it('a new confusion after retirement starts the count again', () => {
    const retired = [
      session(daysAgo(10), [confused('w.a', 'w.b')]),
      session(daysAgo(9), [confused('w.a', 'w.b')]),
      session(daysAgo(6), [contrastRight('w.a', 'w.b')]),
      session(daysAgo(5), [contrastRight('w.a', 'w.b')]),
      session(daysAgo(4), [contrastRight('w.a', 'w.b')]),
    ];
    expect(deriveConfusionPairs(retired, NOW)).toEqual([]);
    expect(deriveConfusionPairs([...retired, session(daysAgo(1), [confused('w.b', 'w.a')])], NOW)).toMatchObject([{ a: 'w.a', b: 'w.b', confusions: 3 }]);
  });

  it('ranks by confusions, then the latest; partnersOf lists both directions', () => {
    const events = [
      session(daysAgo(8), [confused('w.a', 'w.b'), confused('w.c', 'w.d')]),
      session(daysAgo(7), [confused('w.a', 'w.b'), confused('w.c', 'w.d')]),
      session(daysAgo(6), [confused('w.c', 'w.d')]),
      session(daysAgo(5), [confused('w.a', 'w.e')]),
      session(daysAgo(4), [confused('w.e', 'w.a')]),
    ];
    const pairs = deriveConfusionPairs(events, NOW);
    expect(pairs.map((p) => `${p.a}-${p.b}`)).toEqual(['w.c-w.d', 'w.a-w.e', 'w.a-w.b']);
    expect(partnersOf(pairs)['w.a']).toEqual(['w.e', 'w.b']);
    expect(partnersOf(pairs)['w.d']).toEqual(['w.c']);
  });

  it('deriveMistakes keeps the type, step and day, oldest first', () => {
    const events = [session(daysAgo(1), [{ itemId: 'w.x', grade: 'again', mistake: { type: 'gender' } }], 'lesson:u22.l1'), session(daysAgo(3), [confused('w.a', 'w.b')])];
    expect(deriveMistakes(events)).toEqual([
      { itemId: 'w.a', type: 'confusion', otherItemId: 'w.b', at: daysAgo(3), localDay: dayOf(daysAgo(3)) },
      { itemId: 'w.x', type: 'gender', at: daysAgo(1), localDay: dayOf(daysAgo(1)), stepId: 'lesson:u22.l1' },
    ]);
  });
});

describe('pickRemedy (ADR 0018 §4-§5)', () => {
  const tip = (title: string, remedyFor?: NonNullable<Extract<Exercise, { kind: 'tip_card' }>['remedyFor']>): Exercise => ({
    kind: 'tip_card',
    titleHe: title,
    bodyHe: 'גוף',
    ...(remedyFor ? { remedyFor } : {}),
  });
  const lessons: Lesson[] = [
    { id: 'u22.l1', type: 'frame', newItems: [], reviewItems: [], exercises: [tip('א', { items: ['c.kunt'] }), tip('בלי קישור')] },
    { id: 'u22.l2', type: 'frame', newItems: [], reviewItems: [], exercises: [{ kind: 'intro_card', item: 'c.kaan' }, tip('ב', { mistakes: ['gender'] })] },
  ];
  const cards = remedyCardsOf(lessons);
  const base: PickRemedyInput = { cards, leeches: new Set(), pairs: [], mistakes: [], sectionSteps: new Set(['lesson:u22.l1', 'lesson:u22.l2']), shown: [], now: NOW };
  const genderMistakes = (k: number, stepId = 'lesson:u22.l2') =>
    Array.from({ length: k }, (_, i) => ({ itemId: `w.${i}`, type: 'gender' as const, at: daysAgo(1), localDay: dayOf(daysAgo(1)), stepId }));

  it('lists only cards with remedyFor, keyed by lesson and index', () => {
    expect(cards.map((c) => c.key)).toEqual(['u22.l1#0', 'u22.l2#1']);
  });

  it('nothing fires: no card', () => {
    expect(pickRemedy(base)).toBeUndefined();
  });

  it('a listed item that is a leech or in an active pair fires', () => {
    expect(pickRemedy({ ...base, leeches: new Set(['c.kunt']) })).toMatchObject({ card: { key: 'u22.l1#0' }, reason: 'items', score: 1 });
    const pair: ConfusionPair = { a: 'c.kaan', b: 'c.kunt', confusions: 2, lastAt: daysAgo(1) };
    expect(pickRemedy({ ...base, pairs: [pair] })).toMatchObject({ card: { key: 'u22.l1#0' }, reason: 'items' });
  });

  it('3 mistakes of a listed type in the current section fire; 2, or 3 outside it, do not', () => {
    expect(pickRemedy({ ...base, mistakes: genderMistakes(2) })).toBeUndefined();
    expect(pickRemedy({ ...base, mistakes: genderMistakes(3, 'lesson:u05.l1') })).toBeUndefined();
    expect(pickRemedy({ ...base, mistakes: genderMistakes(3) })).toMatchObject({ card: { key: 'u22.l2#1' }, reason: 'mistakes', score: 3 });
  });

  it('the trigger with more mistakes wins, then course order', () => {
    const both = { ...base, leeches: new Set(['c.kunt']), mistakes: genderMistakes(3) };
    expect(pickRemedy(both)?.card.key).toBe('u22.l2#1');
    const kuntMistakes = Array.from({ length: 4 }, () => ({ itemId: 'c.kunt', type: 'other' as const, at: daysAgo(2), localDay: dayOf(daysAgo(2)) }));
    expect(pickRemedy({ ...both, mistakes: [...both.mistakes, ...kuntMistakes] })?.card.key).toBe('u22.l1#0');
    const tie = { ...both, mistakes: [...both.mistakes, ...kuntMistakes.slice(0, 3)] };
    expect(pickRemedy(tie)?.card.key).toBe('u22.l1#0');
  });

  it('a card is shown automatically at most twice, at least 7 days apart', () => {
    const fires = { ...base, leeches: new Set(['c.kunt']) };
    expect(pickRemedy({ ...fires, shown: [{ key: 'u22.l1#0', at: daysAgo(6) }] })).toBeUndefined();
    expect(pickRemedy({ ...fires, shown: [{ key: 'u22.l1#0', at: daysAgo(7) }] })).toBeDefined();
    expect(pickRemedy({ ...fires, shown: [{ key: 'u22.l1#0', at: daysAgo(20) }, { key: 'u22.l1#0', at: daysAgo(10) }] })).toBeUndefined();
    // A show the learner asked for ("לא הבנתי") does not use up the automatic ones.
    expect(pickRemedy({ ...fires, shown: [{ key: 'u22.l1#0', at: daysAgo(20), requested: true }, { key: 'u22.l1#0', at: daysAgo(10) }] })).toBeDefined();
  });

  it('a "לא הבנתי" request comes first, and a card of the lesson about to start is never picked', () => {
    const asked = explainCardAt({ ...lessons[0]!, exercises: [{ kind: 'speak', target: { ar: 'كنت', heTranslit: 'כֻּנְת' }, explainHe: 'למה כך' }] }, 0)!;
    expect(asked.exercise).toMatchObject({ kind: 'tip_card', bodyHe: 'למה כך' });
    expect(pickRemedy({ ...base, mistakes: genderMistakes(3), requested: [asked] })).toMatchObject({ card: { key: 'u22.l1#0#explain' }, reason: 'requested' });
    expect(pickRemedy({ ...base, leeches: new Set(['c.kunt']), lessonId: 'u22.l1' })).toBeUndefined();
  });
});

describe('contrast exercises (ADR 0018 §3)', () => {
  const item = (id: string, ar: string, he: string): LexiconItem => ({ id, kind: 'word', text: { ar, heTranslit: ar }, he: [he], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' });
  const lexicon = Object.fromEntries(
    [item('w.a', 'بيت', 'בית'), item('w.b', 'بنت', 'בת'), item('w.c', 'كلب', 'כלב'), item('w.d', 'قطة', 'חתולה'), item('w.e', 'باب', 'דלת'), item('w.f', 'شمس', 'שמש')].map((i) => [i.id, i]),
  );
  const learned = new Set(Object.keys(lexicon));

  it('always puts the partner among the options, recombining lexicon text only', () => {
    for (const seed of ['s1', 's2', 's3', 's4']) {
      const ex = generateContrastExercise({ itemId: 'w.a', partnerId: 'w.b', lexicon, learned, seed })!;
      expect(['translate_select', 'listen_select']).toContain(ex.kind);
      if (ex.kind === 'translate_select') {
        expect(ex.options.map((o) => o.ar)).toContain('بنت');
        expect(ex.options[ex.answer]!.ar).toBe('بيت');
      } else if (ex.kind === 'listen_select') {
        expect(ex.options).toContain('בת');
        expect(ex.options[ex.answer]).toBe('בית');
      }
    }
  });

  it('needs a learned partner and an enabled select kind', () => {
    expect(generateContrastExercise({ itemId: 'w.a', partnerId: 'w.b', lexicon, learned: new Set(['w.a', 'w.c', 'w.d']), seed: 's' })).toBeUndefined();
    expect(generateContrastExercise({ itemId: 'w.a', partnerId: 'w.b', lexicon, learned, seed: 's', enabledKinds: ['type_ar'] })).toBeUndefined();
  });

  it('a review opens with one contrast exercise per active pair among the picked items', () => {
    const review = buildReviewLesson({
      items: ['w.a', 'w.b', 'w.c'],
      lessons: [],
      lexicon,
      seedOrNow: 'seed',
      generate: { learned },
      contrasts: partnersOf([{ a: 'w.a', b: 'w.b', confusions: 2, lastAt: daysAgo(1) }]),
    });
    const withBoth = review.exercises.filter((e) => {
      const texts = e.kind === 'translate_select' ? e.options.map((o) => o.ar) : e.kind === 'listen_select' ? e.options : [];
      return (texts.includes('بيت') || texts.includes('בית')) && (texts.includes('بنت') || texts.includes('בת'));
    });
    expect(withBoth.length).toBeGreaterThanOrEqual(1);
    // w.a's contrast covers it, w.b and w.c still get their own exercise.
    expect(review.exercises).toHaveLength(3);
  });
});

describe('hardItems', () => {
  it('leeches by lapses and the pairs whose two items are learned', () => {
    const card = (lapses: number) => ({ ...newCard(NOW), lapses });
    const cards = { 'w.a': card(5), 'w.b': card(4), 'w.c': card(1) };
    const pairs: ConfusionPair[] = [
      { a: 'w.a', b: 'w.c', confusions: 2, lastAt: daysAgo(1) },
      { a: 'w.c', b: 'w.z', confusions: 2, lastAt: daysAgo(1) },
    ];
    expect(hardItems(cards, pairs)).toEqual({ leeches: ['w.a', 'w.b'], pairs: [pairs[0]] });
  });
});
