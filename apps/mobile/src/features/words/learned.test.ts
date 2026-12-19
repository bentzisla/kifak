import type { LexiconItem } from '@app/content-schema';
import { completedPathLessonIds, type PathStep } from '@app/core';
import { describe, expect, it } from 'vitest';

import { buildWordRows, firstFormOf, learnedWordCount, type WordRow } from './learned';

const item = (id: string, introducedIn: string, he: string, ar: string, kind: LexiconItem['kind'] = 'word'): LexiconItem =>
  ({
    id,
    kind,
    text: { ar, heTranslit: `t-${ar}` },
    he: [he],
    audio: [],
    introducedIn,
    reviewStatus: 'draft',
  }) as unknown as LexiconItem;

const lexicon = {
  'w.a': item('w.a', 'u01.l1', 'שלום', 'مرحبا'),
  'w.b': item('w.b', 'u01.l2', 'תודה', 'شكرا'),
  'c.c': item('c.c', 'u02.l1', 'מה שלומך', 'كيفك', 'chunk'),
  'f.d': item('f.d', 'u01.l1', 'מסגרת', 'إطار', 'frame'),
  'w.e': item('w.e', 'u02.l1', '', 'فارغ'),
};
const lessonOrder = ['u01.l1', 'u01.l2', 'u02.l1'];

describe('buildWordRows', () => {
  it('lists words and chunks of lessons already behind the learner, with their unit and lesson order', () => {
    const rows = buildWordRows({ lexicon, lessonOrder, completedLessonIds: lessonOrder.slice(0, 2), gender: 'm' });
    expect(rows.map((r) => r.id).sort()).toEqual(['w.a', 'w.b']);
    const a = rows.find((r) => r.id === 'w.a')!;
    expect(a).toMatchObject({ he: 'שלום', ar: 'مرحبا', heTranslit: 't-مرحبا', unitId: 'u01', order: 0 });
    expect(rows.find((r) => r.id === 'w.b')!.order).toBe(1);
  });

  it('skips frames and items without a Hebrew gloss, and shows nothing before the first lesson', () => {
    const all = buildWordRows({ lexicon, lessonOrder, completedLessonIds: lessonOrder.slice(0, 3), gender: 'f' });
    expect(all.map((r) => r.id).sort()).toEqual(['c.c', 'w.a', 'w.b']);
    expect(buildWordRows({ lexicon, lessonOrder, completedLessonIds: lessonOrder.slice(0, 0), gender: 'm' })).toEqual([]);
  });

  it('picks the gendered form of the Arabic and the Hebrew', () => {
    const gendered = {
      'w.g': {
        ...item('w.g', 'u01.l1', '{אתה|את}', 'x'),
        text: { ar: 'm', heTranslit: 'M', byGender: { m: { ar: 'inta', heTranslit: 'M' }, f: { ar: 'inti', heTranslit: 'F' } } },
      } as unknown as LexiconItem,
    };
    const f = buildWordRows({ lexicon: gendered, lessonOrder, completedLessonIds: lessonOrder.slice(0, 1), gender: 'f' });
    expect(f[0]).toMatchObject({ ar: 'inti', heTranslit: 'F', he: 'את' });
  });
});

describe('buildWordRows on a path with checkpoints and catch-up lessons (audit UX-01)', () => {
  it('lists only the words of finished lessons', () => {
    const steps: PathStep[] = [
      { kind: 'lesson', lessonId: 'u01.l1' },
      { kind: 'lesson', lessonId: 'u01.l2' },
      { kind: 'checkpoint', unitId: 'u01' },
      { kind: 'lesson', lessonId: 'u02.l1' },
    ];
    // u01's checkpoint passed, u02.l1 is next; u01.l2 is a catch-up lesson inserted behind the frontier, never played.
    const completedLessonIds = completedPathLessonIds(steps, { nextIndex: 3, newBefore: [1] });
    expect(buildWordRows({ lexicon, lessonOrder, completedLessonIds, gender: 'm' }).map((r) => r.id)).toEqual(['w.a']);
  });
});

describe('learnedWordCount', () => {
  it('is the number of rows the words screen shows', () => {
    expect(learnedWordCount({ lexicon, lessonOrder, completedLessonIds: lessonOrder.slice(0, 3), gender: 'm' })).toBe(3);
    expect(learnedWordCount({ lexicon, lessonOrder, completedLessonIds: lessonOrder.slice(0, 0), gender: 'm' })).toBe(0);
  });
});

describe('firstFormOf', () => {
  const row = (over: Partial<WordRow>): WordRow => ({ id: 'c.x', he: '', ar: '', heTranslit: '', audio: { ar: '', heTranslit: '' }, unitId: 'u16', order: 0, ...over });

  it('keeps the first of two forms with its own Hebrew and transliteration (a confusable pair half)', () => {
    const r = firstFormOf(
      row({
        ar: 'الله يشفيك / الله يشفيكِ',
        he: 'רפואה שלמה (לגבר) / רפואה שלמה (לאישה)',
        heTranslit: 'אַלְלַה יִשְׁפִיכּ / אַלְלַה יִשְׁפִיכִּ',
      }),
    );
    expect(r).toMatchObject({ ar: 'الله يشفيك', he: 'רפואה שלמה (לגבר)', heTranslit: 'אַלְלַה יִשְׁפִיכּ' });
  });

  it('leaves a row alone when its Hebrew is not split the same way', () => {
    const r = row({ ar: 'صرت / صار', he: 'נהייתי', heTranslit: 'צִרְת / צַאר' });
    expect(firstFormOf(r)).toBe(r);
  });
});
