import { describe, expect, it } from 'vitest';
import { bundle, intro, item, read, speak, unit } from './fixture';
import {
  BASIC_FRAME_TIER,
  CORE_FRAME_TIER,
  GRAMMAR_TIER,
  NEW_ITEM_TIER,
  NO_REUSE_TIER,
  arabicStringsOf,
  computeUsage,
  draftImportance,
  levelsOfItems,
  matchesPattern,
  patternsFor,
  tierForReuse,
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

describe('levelsOfItems', () => {
  it('maps each item of an items row to its lowest level, and ignores catchUp/plan rows', () => {
    const levels = levelsOfItems([{ level: 'A2', items: ['w.a', 'w.b'] }, { level: 'A1', items: ['w.b'] }, { level: 'A1' }]);
    expect(Object.fromEntries(levels)).toEqual({ 'w.a': 'A2', 'w.b': 'A1' });
  });

  it('rejects an unknown level', () => {
    expect(() => levelsOfItems([{ level: 'Z9', items: ['w.a'] }])).toThrow(/Z9/);
  });
});

describe('tierForReuse', () => {
  it('turns the share of later units that use the item into a tier', () => {
    expect(tierForReuse(4, 8)).toBe(2);
    expect(tierForReuse(3, 8)).toBe(3);
    expect(tierForReuse(1, 8)).toBe(3);
    expect(tierForReuse(0, 8)).toBe(NO_REUSE_TIER.word);
    expect(tierForReuse(0, 8, 'chunk')).toBe(NO_REUSE_TIER.chunk);
    expect(NO_REUSE_TIER.word).toBeLessThan(5); // reuse never makes an item rare
  });
});

describe('draftImportance', () => {
  // u01 .. u10: an item introduced in u01 has 8 later units in its window (u02 .. u09).
  const units = (uses: Record<string, string[]>) =>
    Array.from({ length: 10 }, (_, i) => {
      const id = `u${String(i + 1).padStart(2, '0')}`;
      return unit(id, { l1: (uses[id] ?? []).map((ar) => speak(ar)) });
    });

  it('gives a word of the level list its level tier, whatever the course does with it (CX-01)', () => {
    const items = [item('w.mother', 'إمّي', 'u01.l1'), item('w.year', 'سنة', 'u01.l1'), item('w.ac', 'مكيّف', 'u01.l1')];
    // the air conditioner comes back in every later unit; mother and year never do
    const b = bundle(items, units(Object.fromEntries(['u02', 'u03', 'u04', 'u05', 'u06', 'u07', 'u08', 'u09'].map((u) => [u, ['مكيّف']]))));
    const levelOf = new Map([
      ['w.mother', 'A1'],
      ['w.year', 'A2'],
    ]);
    const tiers = new Map(draftImportance(b, { levelOf }).map((s) => [s.id, s]));
    expect(tiers.get('w.mother')).toMatchObject({ tier: 1, source: 'level', level: 'A1' });
    expect(tiers.get('w.year')).toMatchObject({ tier: 2, source: 'level' });
    expect(tiers.get('w.ac')).toMatchObject({ tier: 2, source: 'reuse', reusedIn: 8, laterUnits: 8 });
  });

  it('ranks items outside the list by the share of later units that bring them back', () => {
    const items = [item('w.half', 'نص', 'u01.l1'), item('w.once', 'مرّة', 'u01.l1'), item('w.never', 'زرافة', 'u01.l1'), item('c.never', 'يا سلام', 'u01.l1')];
    const b = bundle(items, units({ u02: ['نص', 'مرّة'], u03: ['نص'], u04: ['نص'], u05: ['نص'] }));
    const tiers = new Map(draftImportance(b).map((s) => [s.id, s.tier]));
    expect(Object.fromEntries(tiers)).toEqual({ 'w.half': 2, 'w.once': 3, 'w.never': NO_REUSE_TIER.word, 'c.never': NO_REUSE_TIER.chunk });
  });

  it('does not judge an item with fewer than three later units (no recency bias, TCP-12)', () => {
    const b = bundle([item('w.late', 'فنّي', 'u08.l1'), item('w.last', 'تصليح', 'u10.l1')], units({}));
    const tiers = new Map(draftImportance(b).map((s) => [s.id, s]));
    expect(tiers.get('w.late')).toMatchObject({ tier: NEW_ITEM_TIER, source: 'new', laterUnits: 2 });
    expect(tiers.get('w.last')).toMatchObject({ tier: NEW_ITEM_TIER, source: 'new', laterUnits: 0 });
  });

  it('gives grammar notes one tier, core frames outside the list tier 1 or 2, and the level rule first', () => {
    const items = [
      item('g.past', 'كتبت · كتب', 'u01.l1'),
      item('g.that', 'إنّو', 'u01.l1'),
      item('f.want', 'بدّي ___', 'u01.l1'),
      item('c.hi', 'مرحبا', 'u01.l1'),
      item('w.core', 'كلمة', 'u01.l1'),
    ];
    const b = bundle(items, units({}));
    const opts = { coreFrameIds: new Set(['f.want', 'w.core']), basicFrameIds: new Set(['c.hi']), levelOf: new Map([['g.that', 'A1']]) };
    const tiers = new Map(draftImportance(b, opts).map((s) => [s.id, s]));
    expect(tiers.get('c.hi')).toMatchObject({ tier: BASIC_FRAME_TIER, source: 'coreFrame' });
    expect(tiers.get('g.past')).toMatchObject({ tier: GRAMMAR_TIER, source: 'grammar' });
    expect(tiers.get('g.that')).toMatchObject({ tier: 1, source: 'level' });
    expect(tiers.get('f.want')).toMatchObject({ tier: CORE_FRAME_TIER, source: 'coreFrame', coreFrame: true });
    // only frames and chunks are core frames; an unused word is judged by reuse
    expect(tiers.get('w.core')).toMatchObject({ tier: NO_REUSE_TIER.word, source: 'reuse', coreFrame: false });
  });

  it('lets a curated override win over every rule', () => {
    const b = bundle([item('w.a', 'اااا', 'u01.l1')], units({}));
    const [s] = draftImportance(b, { levelOf: new Map([['w.a', 'A1']]), overrides: new Map([['w.a', { tier: 4, why: 'test' }]]) });
    expect(s).toMatchObject({ tier: 4, source: 'override', why: 'test' });
  });

  it('sorts by tier, then introducedIn, then id, and is deterministic', () => {
    const b = bundle(
      [item('w.b', 'ببب', 'u02.l1'), item('w.a', 'ااا', 'u02.l1'), item('w.c', 'ححح', 'u01.l1'), item('w.d', 'ددد', 'u01.l1')],
      units({}),
    );
    const levelOf = new Map([['w.d', 'A1']]);
    expect(draftImportance(b, { levelOf }).map((s) => s.id)).toEqual(['w.d', 'w.c', 'w.a', 'w.b']);
    expect(draftImportance(b, { levelOf })).toEqual(draftImportance(b, { levelOf }));
  });
});
