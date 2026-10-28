import { describe, expect, it } from 'vitest';
import { bundle, intro, item, read, speak, unit } from './fixture';
import {
  CORE_FRAME_BONUS,
  arabicStringsOf,
  computeUsage,
  draftImportance,
  finalTier,
  levelsFromVocab,
  matchesPattern,
  patternsFor,
  tierForRank,
} from './score';

const line = (speaker: string, ar: string, userTask?: 'speak') => ({
  speaker,
  text: { ar, heTranslit: 'x' },
  ...(userTask ? { userTask } : {}),
});

describe('patternsFor / matchesPattern', () => {
  it('matches whole words only', () => {
    const [pattern] = patternsFor(item('w.bayt', 'بَيت', 'u01.l1'));
    expect(matchesPattern(['بيت', 'كبير'], pattern!)).toBe(true);
    expect(matchesPattern(['بيتي', 'كبير'], pattern!)).toBe(false);
  });

  it('matches a frame by its fixed words as a contiguous run, blank ignored', () => {
    const [pattern] = patternsFor(item('f.keefak', 'كيفك يا ___؟', 'u01.l2'));
    expect(matchesPattern(['كيفك', 'يا', 'سمير'], pattern!)).toBe(true);
    expect(matchesPattern(['شو', 'كيفك', 'يا', 'سمير'], pattern!)).toBe(true);
    expect(matchesPattern(['كيفك', 'سمير', 'يا'], pattern!)).toBe(false);
  });

  it('needs every fixed segment of a frame with several blanks, in order', () => {
    const [pattern] = patternsFor(item('f.pair', 'بدي ___ مع ___', 'u01.l2'));
    expect(matchesPattern(['بدي', 'قهوة', 'مع', 'حليب'], pattern!)).toBe(true);
    expect(matchesPattern(['بدي', 'قهوة'], pattern!)).toBe(false);
    expect(matchesPattern(['مع', 'حليب', 'بدي'], pattern!)).toBe(false);
  });

  it('treats each "/" alternative and each gender form as its own pattern', () => {
    const slash = patternsFor(item('f.w_inta', '___، وإنتَ؟ / وإنتِ؟', 'u01.l4'));
    expect(slash).toHaveLength(1); // both alternatives normalize to the same word
    expect(matchesPattern(['منيح', 'وانت'], slash[0]!)).toBe(true);

    const gendered = patternsFor(
      item('w.this', 'هاد', 'u07.l1', { text: { ar: 'هاد', heTranslit: 'x', byGender: { f: { ar: 'هاي', heTranslit: 'x' } } } }),
    );
    expect(gendered).toHaveLength(2);
  });

  it('gives a frame with no fixed words no pattern', () => {
    expect(patternsFor(item('f.empty', '___', 'u01.l1'))).toHaveLength(0);
  });
});

describe('arabicStringsOf', () => {
  it('collects ArText in prompts, options, pairs and dialogue lines, and plain typed answers', () => {
    expect(arabicStringsOf({ kind: 'read_select', prompt: { ar: 'أ', heTranslit: 'x' }, options: ['b'], answer: 0 })).toEqual(['أ']);
    expect(
      arabicStringsOf({ kind: 'match_pairs', pairs: [{ ar: { ar: 'ب', heTranslit: 'x' }, he: 'h' }, { ar: { ar: 'ت', heTranslit: 'x' }, he: 'h' }] }),
    ).toEqual(['ب', 'ت']);
    expect(arabicStringsOf({ kind: 'type_ar', promptHe: 'h', answers: ['ث'], answersByGender: { f: ['ج'] } })).toEqual(['ث', 'ج']);
    expect(arabicStringsOf({ kind: 'dialogue', lines: [line('sara', 'ح'), line('user', 'خ', 'speak')] })).toEqual(['ح', 'خ']);
  });

  it('does not count distractors', () => {
    expect(arabicStringsOf({ kind: 'tile_build', promptHe: 'h', answer: { ar: 'د', heTranslit: 'x' }, distractors: ['ذ'] })).toEqual(['د']);
  });
});

describe('computeUsage', () => {
  const lexicon = [
    item('w.salam', 'سلام', 'u01.l1'),
    item('w.bayt', 'بيت', 'u01.l1'),
    item('f.sabah', 'صباح ___', 'u01.l2'),
    item('f.sabah_ya', 'صباح ___ يا ___', 'u01.l2'),
    item('w.unused', 'زرافة', 'u01.l1'),
  ];
  const b = bundle(lexicon, [
    unit('u01', {
      l1: [intro('w.salam'), intro('w.bayt'), speak('سَلام عليكم'), speak('سلام')],
      l2: [read('صباح الخير'), speak('بيتي كبير'), speak('صباح الخير يا سارة')],
    }),
    unit('u02', { l1: [speak('سلام')] }, { kind: 'dialogue', lines: [line('sara', 'صباح النور'), line('user', 'بيت', 'speak')] }),
  ]);
  const usage = computeUsage(b);

  it('counts distinct lessons, however often an item repeats inside one', () => {
    expect(usage.get('w.salam')).toEqual({ usage: 2, spread: 2 }); // u01.l1 (intro + tokens + twice) and u02.l1
  });

  it('counts whole-word tokens only, plus intro_card and the unit checkpoint', () => {
    // "بيتي" in u01.l2 is a different word; u01.l1 via intro_card; checkpoint.u02 via the user line
    expect(usage.get('w.bayt')).toEqual({ usage: 2, spread: 2 });
  });

  it('matches a frame by its fixed words in a lesson, but never by a single fixed word', () => {
    // "صباح ___" alone would match every sentence with صباح; it counts only through whole-text matches.
    expect(usage.get('f.sabah')).toEqual({ usage: 0, spread: 0 });
    expect(usage.get('f.sabah_ya')).toEqual({ usage: 1, spread: 1 }); // u01.l2
  });

  it('gives an item that never occurs zero', () => {
    expect(usage.get('w.unused')).toEqual({ usage: 0, spread: 0 });
  });

  it('counts a checkpoint as a lesson of its unit', () => {
    const only = bundle([item('w.x', 'كلمة', 'u01.l1')], [unit('u01', { l1: [] }, { kind: 'dialogue', lines: [line('user', 'كلمة', 'speak')] })]);
    expect(computeUsage(only).get('w.x')).toEqual({ usage: 1, spread: 1 });
  });
});

describe('tierForRank', () => {
  const counts = (n: number) => {
    const c = [0, 0, 0, 0, 0];
    for (let r = 0; r < n; r++) c[tierForRank(r, n) - 1]!++;
    return c;
  };
  it('splits 15/20/30/20/15 percent by rank', () => {
    expect(counts(20)).toEqual([3, 4, 6, 4, 3]);
    expect(counts(451)).toEqual([68, 90, 135, 90, 68]);
    expect(counts(100)).toEqual([15, 20, 30, 20, 15]);
  });
});

describe('draftImportance', () => {
  it('scores usage + 2 x spread + kind bonus, and the core-frame bonus only for frames and chunks', () => {
    const items = [
      item('w.a', 'اااا', 'u01.l1'),
      item('c.b', 'بببب', 'u01.l1'),
      item('f.c', 'تتتت ___', 'u01.l1'),
      item('g.d', 'ثثثث', 'u01.l1'),
      item('w.e', 'ججج', 'u01.l1'),
    ];
    const b = bundle(items, [
      unit('u01', { l1: items.map((i) => speak(i.text.ar)) }),
      unit('u02', { l1: items.map((i) => speak(i.text.ar.replace(' ___', ''))) }),
    ]);
    const scores = new Map(draftImportance(b, { coreFrameIds: new Set(['c.b', 'f.c', 'g.d', 'w.e']) }).map((s) => [s.id, s]));
    // every item: usage 2 (u01.l1, u02.l1), spread 2 -> base 6
    expect(scores.get('w.a')!.score).toBe(6);
    expect(scores.get('c.b')!.score).toBe(6 + 2 + CORE_FRAME_BONUS);
    // a one-word frame no longer matches its bare word (audit ENG-06), so f.c is used in u01 only: usage 1, spread 1 -> base 3
    expect(scores.get('f.c')!.score).toBe(3 + 3 + CORE_FRAME_BONUS);
    expect(scores.get('g.d')!.score).toBe(6 - 2); // grammar: -2, and no core bonus
    expect(scores.get('w.e')!.score).toBe(6); // a word in the core list gets no bonus
    expect(scores.get('c.b')!.coreFrame).toBe(true);
    expect(scores.get('w.e')!.coreFrame).toBe(false);
  });

  it('ranks by score, then earlier introducedIn, then id, and numbers the ranks', () => {
    const b = bundle(
      [item('w.b', 'ببب', 'u02.l1'), item('w.a', 'ااا', 'u02.l1'), item('w.c', 'ححح', 'u01.l1'), item('w.d', 'ددد', 'u02.l1')],
      [unit('u01', { l1: [speak('ددد')] }), unit('u02', { l1: [] })],
    );
    const ranked = draftImportance(b);
    // w.d is used (score 3), the rest tie at 0: earlier lesson first, then id
    expect(ranked.map((s) => s.id)).toEqual(['w.d', 'w.c', 'w.a', 'w.b']);
    expect(ranked.map((s) => s.rank)).toEqual([0, 1, 2, 3]);
  });

  it('keeps items from the first three units at tier 3 or better, and nothing else', () => {
    const fillers = Array.from({ length: 19 }, (_, i) => item(`w.f${String(i).padStart(2, '0')}`, `ك${'ا'.repeat(i + 1)}`, 'u04.l1'));
    const early = item('w.early', 'قلق', 'u01.l1'); // unused: ranks last
    const lateUnused = item('w.late', 'نعم', 'u04.l1'); // unused: ranks last too
    const units = [
      unit('u01', { l1: [] }),
      unit('u02', { l1: [] }),
      unit('u03', { l1: [] }),
      unit('u04', { l1: fillers.map((f) => speak(f.text.ar)) }),
    ];
    const ranked = new Map(draftImportance(bundle([...fillers, early, lateUnused], units)).map((s) => [s.id, s]));
    expect(ranked.get('w.early')!.rankTier).toBe(5);
    expect(ranked.get('w.early')!.tier).toBe(3);
    expect(ranked.get('w.late')!.rankTier).toBe(5);
    expect(ranked.get('w.late')!.tier).toBe(5);
  });

  it('is deterministic', () => {
    const b = bundle([item('w.a', 'ااا', 'u01.l1'), item('w.b', 'ببب', 'u01.l1')], [unit('u01', { l1: [speak('ااا')] })]);
    expect(draftImportance(b)).toEqual(draftImportance(b));
  });
});

describe('level-led tiers (audit CX-01)', () => {
  it('finalTier: A1 1-2, A2 2-3, unlisted words never better than 3, grammar 3, chunks keep reuse, early units at most 3', () => {
    expect([1, 2, 3, 5].map((r) => finalTier(r, 'word', 'A1', false))).toEqual([1, 1, 2, 2]);
    expect([1, 2, 3, 5].map((r) => finalTier(r, 'word', 'A2', false))).toEqual([2, 2, 3, 3]);
    expect([1, 2, 4, 5].map((r) => finalTier(r, 'word', undefined, false))).toEqual([3, 3, 4, 5]);
    expect(finalTier(5, 'word', 'B1', false)).toBe(5);
    expect([1, 5].map((r) => finalTier(r, 'grammar', 'A1', false))).toEqual([3, 3]);
    expect([1, 5].map((r) => finalTier(r, 'chunk', undefined, false))).toEqual([1, 5]);
    expect(finalTier(5, 'word', undefined, true)).toBe(3);
  });

  it('levelsFromVocab keeps the best level of rows with items and ignores rows still waiting', () => {
    const levels = levelsFromVocab({
      words: [
        { level: 'A2', ar: 'x', items: ['w.a', 'w.b'] },
        { level: 'A1', ar: 'y', items: ['w.a'] },
        { level: 'A1', ar: 'z', catchUp: 'u12' },
      ],
    });
    expect(Object.fromEntries(levels)).toEqual({ 'w.a': 'A1', 'w.b': 'A2' });
    expect(levelsFromVocab(null).size).toBe(0);
  });

  it('draftImportance puts a listed word that the course rarely reuses ahead of a reused word in no list', () => {
    const items = [item('w.mother', 'امي', 'u10.l1'), item('w.ac', 'مكيف', 'u29.l1')];
    const b = bundle(items, [
      unit('u10', { l1: [speak('امي')] }),
      unit('u29', { l1: [speak('مكيف'), speak('مكيف')], l2: [speak('مكيف')], l3: [speak('مكيف')] }),
    ]);
    const tiers = new Map(draftImportance(b, { levelOf: new Map([['w.mother', 'A1']]), earlyUnits: [] }).map((s) => [s.id, s.tier]));
    expect(tiers.get('w.mother')).toBeLessThanOrEqual(2);
    expect(tiers.get('w.ac')).toBeGreaterThanOrEqual(3);
  });
});
