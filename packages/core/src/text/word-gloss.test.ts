import type { Exercise, LexiconItem } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { choiceAnswerGloss, glossConcealFor, introducedIdsAt, learnedVocabulary, lookupHebrewGloss, lookupHomographGlosses, lookupWordGloss } from './word-gloss';
import { completedPathLessonIds, type PathStep } from '../progress/path';

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text' | 'he'>): LexiconItem {
  return {
    kind: 'word',
    audio: [],
    introducedIn: 'u01.l1',
    reviewStatus: 'draft',
    ...over,
  };
}

const marhaba = item({
  id: 'c.marhaba',
  kind: 'chunk',
  text: { ar: 'مرحبا', arVocalized: 'مَرْحَبا', heTranslit: 'מַרְחַבַּא' },
  he: ['שלום', 'היי'],
  hearAlso: [{ ar: 'هلا', heTranslit: 'הַלַא', region: 'כללי' }],
  msaContrast: { ar: 'السلام عليكم', note: 'ספרותי' },
});

const keefak = item({
  id: 'c.keefak',
  kind: 'chunk',
  text: {
    ar: 'كيفك؟',
    heTranslit: 'כִּיפַכּ / כִּיפִכּ',
    byGender: {
      m: { ar: 'كيفَك؟', heTranslit: 'כִּיפַכּ' },
      f: { ar: 'كيفِك؟', heTranslit: 'כִּיפִכּ' },
    },
  },
  he: ['מה שלומך?'],
  introducedIn: 'u01.l2',
});

const ahwe = item({
  id: 'w.ahwe',
  text: { ar: 'قهوة', heTranslit: 'אַהְוֶה' },
  he: ['קפה'],
  acceptedVariants: ['كهوة'],
  introducedIn: 'u03.l1',
});

const mneeh = item({
  id: 'w.mneeh',
  text: {
    ar: 'منيح',
    heTranslit: 'מְנִיח',
    byGender: {
      m: { ar: 'منيح', heTranslit: 'מְנִיח' },
      f: { ar: 'منيحة', heTranslit: 'מְנִיחַה' },
    },
  },
  he: ['טוב'],
  msaContrast: { ar: 'أنا بخير', note: 'בכתב' },
  introducedIn: 'u01.l2',
});

const frame = item({
  id: 'f.biddi',
  kind: 'frame',
  text: { ar: 'بدّي ___', heTranslit: 'בִּדִּי' },
  he: ['אני רוצה ___'],
  introducedIn: 'u03.l1',
});

const lexicon: Record<string, LexiconItem> = {
  [marhaba.id]: marhaba,
  [keefak.id]: keefak,
  [ahwe.id]: ahwe,
  [mneeh.id]: mneeh,
  [frame.id]: frame,
};

const allIds = new Set(Object.keys(lexicon));

describe('lookupWordGloss', () => {
  it('returns the canonical gloss of an introduced word, not the other meanings', () => {
    const g = lookupWordGloss({ token: 'مرحبا', lexicon, introducedIds: allIds });
    expect(g).toEqual({ itemId: 'c.marhaba', he: 'שלום', heTranslit: 'מַרְחַבַּא', ar: 'مرحبا' });
  });

  it('matches tashkeel and trailing punctuation on the token', () => {
    expect(lookupWordGloss({ token: 'مَرْحَبا', lexicon, introducedIds: allIds })?.he).toBe('שלום');
    expect(lookupWordGloss({ token: 'مرحبا،', lexicon, introducedIds: allIds })?.he).toBe('שלום');
    expect(lookupWordGloss({ token: 'كيفَك؟', lexicon, introducedIds: allIds, gender: 'm' })?.heTranslit).toBe('כִּיפַכּ');
  });

  it('uses the addressee gender form', () => {
    const f = lookupWordGloss({ token: 'كيفِك', lexicon, introducedIds: allIds, gender: 'f' });
    expect(f?.he).toBe('מה שלומך?');
    expect(f?.heTranslit).toBe('כִּיפִכּ');
    expect(lookupWordGloss({ token: 'منيحة', lexicon, introducedIds: allIds, gender: 'f' })?.he).toBe('טוב');
  });

  it('matches an accepted spelling and a hear-also form of the same item', () => {
    expect(lookupWordGloss({ token: 'كهوة', lexicon, introducedIds: allIds })?.itemId).toBe('w.ahwe');
    expect(lookupWordGloss({ token: 'هلا', lexicon, introducedIds: allIds })?.he).toBe('שלום');
  });

  it('does not gloss a word that is not introduced', () => {
    expect(lookupWordGloss({ token: 'قهوة', lexicon, introducedIds: new Set(['c.marhaba']) })).toBeUndefined();
  });

  it('does not guess: unknown tokens, MSA, frames, clitics, and whole sentences stay unresolved', () => {
    expect(lookupWordGloss({ token: 'سميرة', lexicon, introducedIds: allIds })).toBeUndefined();
    expect(lookupWordGloss({ token: 'أنا بخير', lexicon, introducedIds: allIds })).toBeUndefined();
    expect(lookupWordGloss({ token: 'السلام عليكم', lexicon, introducedIds: allIds })).toBeUndefined();
    expect(lookupWordGloss({ token: 'بدّي', lexicon, introducedIds: allIds })).toBeUndefined();
    expect(lookupWordGloss({ token: 'والقهوة', lexicon, introducedIds: allIds })).toBeUndefined();
    expect(lookupWordGloss({ token: 'كيفك يا سميرة', lexicon, introducedIds: allIds })).toBeUndefined();
    expect(lookupWordGloss({ token: '؟', lexicon, introducedIds: allIds })).toBeUndefined();
  });

  it('refuses when two introduced items disagree on the meaning', () => {
    const other = item({ id: 'w.other', text: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' }, he: ['להתראות'] });
    const lex = { ...lexicon, [other.id]: other };
    expect(lookupWordGloss({ token: 'مرحبا', lexicon: lex, introducedIds: new Set([...allIds, other.id]) })).toBeUndefined();
  });

  it('uses the one introduced item when another match is still ahead in the course', () => {
    const other = item({
      id: 'w.other',
      text: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' },
      he: ['להתראות'],
      introducedIn: 'u09.l1',
    });
    const lex = { ...lexicon, [other.id]: other };
    expect(lookupWordGloss({ token: 'مرحبا', lexicon: lex, introducedIds: new Set(['c.marhaba']) })?.he).toBe('שלום');
  });

  it('does not reveal a gloss that is the full expected answer', () => {
    const conceal = { meanings: ['שלום'], translits: [] };
    expect(lookupWordGloss({ token: 'مرحبا', lexicon, introducedIds: allIds, conceal })).toBeUndefined();
  });

  it('hides a transliteration the learner must type, and still shows the meaning', () => {
    const g = lookupWordGloss({
      token: 'منيح',
      lexicon,
      introducedIds: allIds,
      conceal: { meanings: [], translits: ['מניח', 'מְנִיח'] },
    });
    expect(g?.he).toBe('טוב');
    expect(g?.heTranslit).toBeUndefined();
  });

  it('still glosses a known word when the concealed answer is a longer Hebrew sentence', () => {
    const g = lookupWordGloss({
      token: 'قهوة',
      lexicon,
      introducedIds: allIds,
      conceal: { meanings: ['אני רוצה קפה'], translits: [] },
    });
    expect(g?.he).toBe('קפה');
  });
});

describe('lookupHomographGlosses', () => {
  const iwrote = item({ id: 'c.katabt', kind: 'chunk', text: { ar: 'كتبت', heTranslit: 'כַּתַבְּת' }, he: ['כתבתי', 'כתבת (לגבר)'], introducedIn: 'u17.l3' });
  const shewrote = item({ id: 'c.katbat', kind: 'chunk', text: { ar: 'كتبت', heTranslit: 'כַּתְבַה' }, he: ['היא כתבה'], introducedIn: 'u17.l3' });
  const earlier = item({ id: 'w.katabt2', text: { ar: 'كتبت', heTranslit: 'כֻּתִבְּת' }, he: ['נכתבה'], introducedIn: 'u02.l1' });
  const fourth = item({ id: 'w.katabt3', text: { ar: 'كَتَبْت', heTranslit: 'קַתַבְּת' }, he: ['רשמתי'], introducedIn: 'u30.l1' });
  const lex: Record<string, LexiconItem> = { [iwrote.id]: iwrote, [shewrote.id]: shewrote, [earlier.id]: earlier, [fourth.id]: fourth };
  const order = ['u02.l1', 'u17.l3', 'u30.l1'];
  const ids = (...x: string[]) => new Set(x);

  it('lists every introduced item with a different meaning, each with its own transliteration', () => {
    const g = lookupHomographGlosses({ token: 'كتبت', lexicon: lex, introducedIds: ids('c.katabt', 'c.katbat') });
    expect(g.map((x) => [x.he, x.heTranslit])).toEqual([
      ['כתבתי', 'כַּתַבְּת'],
      ['היא כתבה', 'כַּתְבַה'],
    ]);
    expect(g.map((x) => x.itemId)).toEqual(['c.katabt', 'c.katbat']);
  });

  it('is empty when only one meaning is introduced, so the plain lookup answers', () => {
    expect(lookupHomographGlosses({ token: 'كتبت', lexicon: lex, introducedIds: ids('c.katabt') })).toEqual([]);
    expect(lookupHomographGlosses({ token: 'سميرة', lexicon: lex, introducedIds: ids('c.katabt', 'c.katbat') })).toEqual([]);
  });

  it('is empty when the items agree on one meaning', () => {
    const same = item({ id: 'w.same', text: { ar: 'كتبت', heTranslit: 'כתבת' }, he: ['כתבתי'], introducedIn: 'u17.l3' });
    expect(lookupHomographGlosses({ token: 'كتبت', lexicon: { ...lex, [same.id]: same }, introducedIds: ids('c.katabt', 'w.same') })).toEqual([]);
  });

  it('orders by the lesson that introduced them, then by lexicon order, and shows at most three', () => {
    const all = ids('c.katabt', 'c.katbat', 'w.katabt2', 'w.katabt3');
    const g = lookupHomographGlosses({ token: 'كتبت', lexicon: lex, introducedIds: all, lessonOrder: order });
    expect(g.map((x) => x.itemId)).toEqual(['w.katabt2', 'c.katabt', 'c.katbat']);
  });

  it('leaves the lexicon order when no lesson order is given', () => {
    const g = lookupHomographGlosses({ token: 'كتبت', lexicon: lex, introducedIds: ids('c.katbat', 'c.katabt') });
    expect(g.map((x) => x.itemId)).toEqual(['c.katabt', 'c.katbat']);
  });

  it('never reveals a concealed answer, nor a partial list around it', () => {
    const conceal = { meanings: ['היא כתבה'], translits: [] };
    expect(lookupHomographGlosses({ token: 'كتبت', lexicon: lex, introducedIds: ids('c.katabt', 'c.katbat'), conceal })).toEqual([]);
  });

  it('hides a transliteration the learner must type but keeps every meaning', () => {
    const conceal = { meanings: [], translits: ['כתבה'] };
    const g = lookupHomographGlosses({ token: 'كتبت', lexicon: lex, introducedIds: ids('c.katabt', 'c.katbat'), conceal });
    expect(g.map((x) => [x.he, x.heTranslit])).toEqual([
      ['כתבתי', 'כַּתַבְּת'],
      ['היא כתבה', undefined],
    ]);
  });

  it('resolves the learner gender in the meaning', () => {
    const a = item({ id: 'w.a', text: { ar: 'سلام', heTranslit: 'סלאם' }, he: ['{אתה|את} בסדר'] });
    const b = item({ id: 'w.b', text: { ar: 'سلام', heTranslit: 'סלאם' }, he: ['שלום'] });
    const g = lookupHomographGlosses({ token: 'سلام', lexicon: { [a.id]: a, [b.id]: b }, introducedIds: ids('w.a', 'w.b'), gender: 'f' });
    expect(g.map((x) => x.he)).toEqual(['את בסדר', 'שלום']);
  });
});

describe('glossConcealFor', () => {
  it('conceals the correct Hebrew option and the full Hebrew build answer', () => {
    const read: Exercise = { kind: 'read_select', prompt: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' }, options: ['לא', 'שלום'], answer: 1 };
    expect(glossConcealFor(read, 'm')).toEqual({ meanings: ['שלום'], translits: [] });
    const build: Exercise = {
      kind: 'tile_build_he',
      prompt: { ar: 'بدي قهوة', heTranslit: 'בִּדִּי אַהְוֶה' },
      answerHe: 'אני רוצה קפה',
      distractorsHe: ['תה'],
    };
    expect(glossConcealFor(build, 'm').meanings).toEqual(['אני רוצה קפה']);
  });

  it('conceals transliterations for typing, not the Hebrew meaning', () => {
    const ex: Exercise = {
      kind: 'type_translit',
      prompt: { ar: 'منيح', heTranslit: 'מְנִיח' },
      answers: ['מניח', 'מְנִיח'],
    };
    expect(glossConcealFor(ex, 'm')).toEqual({ meanings: [], translits: ['מניח', 'מְנִיח'] });
    const speak: Exercise = { kind: 'speak', target: { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' } };
    expect(glossConcealFor(speak, 'm')).toEqual({ meanings: [], translits: [], arabic: ['مرحبا'] });
  });

  it('conceals every gender form of a typing answer (C8)', () => {
    const ex: Exercise = {
      kind: 'type_ar',
      promptHe: 'מה שלומך?',
      answers: ['كيفك'],
      answersByGender: { m: ['كيفك'], f: ['كيفِك', 'شلونك'] },
    };
    const arabic = glossConcealFor(ex, 'm').arabic ?? [];
    expect(arabic).toEqual(expect.arrayContaining(['كيفك', 'كيفِك', 'شلونك']));
    expect(glossConcealFor(ex, 'f').arabic).toEqual(arabic);
    const listen: Exercise = { kind: 'listen_type', audio: 'w.x', answers: ['كيفك'] };
    expect(glossConcealFor(listen, 'm').arabic).toEqual(['كيفك']);
  });
});

describe('choiceAnswerGloss', () => {
  it('glosses the correct Hebrew option that conceal would hide, and not a distractor', () => {
    const listen: Exercise = {
      kind: 'listen_select',
      prompt: { ar: 'مش بطّال', heTranslit: 'מִש בַּטַּאל' },
      options: ['בוקר טוב', 'לא רע'],
      answer: 1,
    };
    const conceal = glossConcealFor(listen, 'm');
    expect(lookupHebrewGloss({ token: 'לא רע', lexicon, introducedIds: allIds, conceal })).toBeUndefined();
    expect(choiceAnswerGloss({ exercise: listen, token: 'לא רע', lexicon, gender: 'm' })).toEqual({
      itemId: '',
      he: 'לא רע',
      ar: 'مش بطّال',
      heTranslit: 'מִש בַּטַּאל',
    });
    expect(choiceAnswerGloss({ exercise: listen, token: 'בוקר טוב', lexicon, gender: 'm' })).toBeUndefined();
  });

  it('uses the lexicon text when the prompt is an item id', () => {
    const listen: Exercise = {
      kind: 'listen_select',
      prompt: 'w.ahwe',
      options: ['תה', 'קפה'],
      answer: 1,
    };
    expect(choiceAnswerGloss({ exercise: listen, token: 'קפה', lexicon, gender: 'm' })?.ar).toBe('قهوة');
    expect(choiceAnswerGloss({ exercise: listen, token: 'תה', lexicon, gender: 'm' })).toBeUndefined();
  });

  it('glosses the correct Arabic option from the Hebrew prompt', () => {
    const ex: Exercise = {
      kind: 'translate_select',
      promptHe: 'שלום',
      options: [
        { ar: 'مرحبا', heTranslit: 'מַרְחַבַּא' },
        { ar: 'لأ', heTranslit: 'לַא' },
      ],
      answer: 0,
    };
    expect(choiceAnswerGloss({ exercise: ex, token: 'مرحبا', lexicon, gender: 'm' })?.he).toBe('שלום');
    expect(choiceAnswerGloss({ exercise: ex, token: 'لأ', lexicon, gender: 'm' })).toBeUndefined();
  });

  it('glosses the correct option shown with both gender forms (open item I12)', () => {
    const ex: Exercise = { kind: 'translate_select', promptHe: 'מה שלומך?', options: [keefak.text, marhaba.text], answer: 0 };
    const g = choiceAnswerGloss({ exercise: ex, token: 'كيفَك؟ / كيفِك؟', lexicon, gender: 'f' });
    expect(g).toEqual({ itemId: '', he: 'מה שלומך?', ar: 'كيفَك؟ / كيفِك؟', heTranslit: 'כִּיפַכּ / כִּיפִכּ' });
    expect(choiceAnswerGloss({ exercise: ex, token: 'كيفِك؟', lexicon, gender: 'f' })?.ar).toBe('كيفِك؟');
  });
});

describe('lookupWordGloss on a "masc / fem" choice', () => {
  it('glosses both forms of one item as that item, with both forms', () => {
    expect(lookupWordGloss({ token: 'منيح / منيحة', lexicon, introducedIds: allIds, gender: 'f' })).toEqual({
      itemId: 'w.mneeh',
      he: 'טוב',
      ar: 'منيح / منيحة',
      heTranslit: 'מְנִיח / מְנִיחַה',
    });
  });

  it('yields nothing when the forms belong to different items or one is unknown', () => {
    expect(lookupWordGloss({ token: 'منيح / مرحبا', lexicon, introducedIds: allIds })).toBeUndefined();
    expect(lookupWordGloss({ token: 'منيح / شي', lexicon, introducedIds: allIds })).toBeUndefined();
  });

  it('withholds a concealed transliteration', () => {
    const conceal = { meanings: [], translits: ['מְנִיח'] };
    expect(lookupWordGloss({ token: 'منيح / منيحة', lexicon, introducedIds: allIds, conceal })?.heTranslit).toBeUndefined();
  });
});

describe('lookupHebrewGloss', () => {
  it('returns the Arabic of an introduced Hebrew word', () => {
    expect(lookupHebrewGloss({ token: 'קפה', lexicon, introducedIds: allIds })).toEqual({
      itemId: 'w.ahwe',
      he: 'קפה',
      heTranslit: 'אַהְוֶה',
      ar: 'قهوة',
    });
  });

  it('ignores punctuation and a word that is not introduced', () => {
    expect(lookupHebrewGloss({ token: 'קפה.', lexicon, introducedIds: allIds })?.ar).toBe('قهوة');
    expect(lookupHebrewGloss({ token: 'קפה', lexicon, introducedIds: new Set(['c.marhaba']) })).toBeUndefined();
  });

  it('does not guess when two Arabic words share the Hebrew', () => {
    const other = item({ id: 'w.other', text: { ar: 'شاي', heTranslit: 'שַאי' }, he: ['קפה'] });
    const lex = { ...lexicon, [other.id]: other };
    expect(lookupHebrewGloss({ token: 'קפה', lexicon: lex, introducedIds: new Set([...allIds, other.id]) })).toBeUndefined();
  });

  it('does not reveal the Arabic when it is the whole expected answer', () => {
    expect(
      lookupHebrewGloss({
        token: 'קפה',
        lexicon,
        introducedIds: allIds,
        conceal: { meanings: [], translits: [], arabic: ['قهوة'] },
      }),
    ).toBeUndefined();
  });
});

describe('learnedVocabulary', () => {
  it('keeps words and chunks from lessons already behind the learner', () => {
    const lex = {
      'w.ahwe': { id: 'w.ahwe', kind: 'word', introducedIn: 'u01.l1', he: ['קפה'] },
      'c.marhaba': { id: 'c.marhaba', kind: 'chunk', introducedIn: 'u01.l2', he: ['שלום'] },
      'g.tip': { id: 'g.tip', kind: 'grammar', introducedIn: 'u01.l1', he: ['טיפ'] },
      'w.later': { id: 'w.later', kind: 'word', introducedIn: 'u02.l1', he: ['אחר כך'] },
    };
    const ids = learnedVocabulary({ lexicon: lex, completedLessonIds: ['u01.l1', 'u01.l2'] }).map((item) => item.id);
    expect(ids.sort()).toEqual(['c.marhaba', 'w.ahwe']);
  });

  it('counts finished lessons only: not checkpoints, not unplayed catch-up lessons (audit UX-01)', () => {
    const lex = {
      'w.a': { id: 'w.a', kind: 'word', introducedIn: 'u01.l1', he: ['א'] },
      'w.catch': { id: 'w.catch', kind: 'word', introducedIn: 'u01.c1', he: ['ב'] },
      'w.b': { id: 'w.b', kind: 'word', introducedIn: 'u02.l1', he: ['ג'] },
      'w.c': { id: 'w.c', kind: 'word', introducedIn: 'u02.l2', he: ['ד'] },
    };
    // u01.l1, the catch-up u01.c1 a content update put behind the frontier, u01's checkpoint, u02.l1 (current), u02.l2.
    const steps: PathStep[] = [
      { kind: 'lesson', lessonId: 'u01.l1' },
      { kind: 'lesson', lessonId: 'u01.c1' },
      { kind: 'checkpoint', unitId: 'u01' },
      { kind: 'lesson', lessonId: 'u02.l1' },
      { kind: 'lesson', lessonId: 'u02.l2' },
    ];
    const state = { nextIndex: 3, newBefore: [1] };
    const ids = (played: string[] = []) =>
      learnedVocabulary({ lexicon: lex, completedLessonIds: completedPathLessonIds(steps, state, played) }).map((i) => i.id).sort();
    expect(ids()).toEqual(['w.a']);
    // the catch-up lesson counts once it was played
    expect(ids(['u01.c1'])).toEqual(['w.a', 'w.catch']);
  });
});

describe('introducedIdsAt', () => {
  const order = ['u01.l1', 'u01.l2', 'u02.l1'];
  const lex = {
    'c.marhaba': { id: 'c.marhaba', introducedIn: 'u01.l1' },
    'c.keefak': { id: 'c.keefak', introducedIn: 'u01.l2' },
    'w.ahwe': { id: 'w.ahwe', introducedIn: 'u02.l1' },
    'w.future': { id: 'w.future', introducedIn: 'u09.l9' },
  };
  const exercises = [
    { kind: 'intro_card', item: 'c.keefak' },
    { kind: 'read_select' },
  ];

  it('includes earlier lessons and the intro card on screen, not later items', () => {
    const at0 = introducedIdsAt({ lexicon: lex, lessonOrder: order, lessonId: 'u01.l2', exercises, exerciseIndex: 0 });
    expect([...at0].sort()).toEqual(['c.keefak', 'c.marhaba']);
    const before = introducedIdsAt({
      lexicon: lex,
      lessonOrder: order,
      lessonId: 'u01.l2',
      exercises: [{ kind: 'tip_card' }, ...exercises],
      exerciseIndex: 0,
    });
    expect(before.has('c.keefak')).toBe(false);
    expect(before.has('c.marhaba')).toBe(true);
    expect(before.has('w.ahwe')).toBe(false);
    expect(before.has('w.future')).toBe(false);
  });

  it('counts a finished unit at its checkpoint and the whole path in a review', () => {
    const cp = introducedIdsAt({
      lexicon: lex,
      lessonOrder: order,
      lessonId: 'checkpoint.u01',
      exercises: [{ kind: 'dialogue' }],
      exerciseIndex: 0,
    });
    expect(cp.has('c.marhaba')).toBe(true);
    expect(cp.has('c.keefak')).toBe(true);
    expect(cp.has('w.ahwe')).toBe(false);
    const review = introducedIdsAt({
      lexicon: lex,
      lessonOrder: order,
      lessonId: 'review.2026-10-02',
      exercises: [],
      exerciseIndex: 0,
    });
    expect(review.has('w.ahwe')).toBe(true);
    expect(review.has('w.future')).toBe(false);
  });
});

describe('introducedIdsAt with extension lessons (ADR 0035 §3)', () => {
  // u02 has two path lessons and two extension lessons (u02.l3, u02.l4); u03 has one of each.
  const order = ['u01.l1', 'u02.l1', 'u02.l2', 'u03.l1'];
  const extraLessons = ['u02.l3', 'u02.l4', 'u03.l2'];
  const lex = {
    'w.early': { id: 'w.early', introducedIn: 'u01.l1' },
    'w.unit_end': { id: 'w.unit_end', introducedIn: 'u02.l2' },
    'w.next_unit': { id: 'w.next_unit', introducedIn: 'u03.l1' },
    'w.receipt': { id: 'w.receipt', introducedIn: 'u02.l3' },
    'w.second_extra': { id: 'w.second_extra', introducedIn: 'u02.l4' },
    'w.other_unit_extra': { id: 'w.other_unit_extra', introducedIn: 'u03.l2' },
  };
  type Over = Partial<Pick<Parameters<typeof introducedIdsAt>[0], 'exercises' | 'exerciseIndex' | 'learned'>>;
  const ids = (lessonId: string, over: Over = {}) =>
    [...introducedIdsAt({ lexicon: lex, lessonOrder: order, lessonId, exercises: [], exerciseIndex: 0, extraLessons, ...over })].sort();

  it('an extension lesson counts the whole path of its unit, and nothing after it', () => {
    expect(ids('u02.l3')).toEqual(['w.early', 'w.unit_end']);
  });

  it('an extension lesson counts the extension lessons before it in its unit, and its own word once its card is shown', () => {
    const exercises = [{ kind: 'tip_card' }, { kind: 'intro_card', item: 'w.second_extra' }];
    expect(ids('u02.l4', { exercises, exerciseIndex: 0 })).toEqual(['w.early', 'w.receipt', 'w.unit_end']);
    expect(ids('u02.l4', { exercises, exerciseIndex: 1 })).toEqual(['w.early', 'w.receipt', 'w.second_extra', 'w.unit_end']);
  });

  it('an extension lesson does not count the extension words of another unit', () => {
    expect(ids('u03.l2')).toEqual(['w.early', 'w.next_unit', 'w.unit_end']);
  });

  it('a path lesson, a checkpoint and a review do not count an extension word the learner has not learned', () => {
    expect(ids('u03.l1')).toEqual(['w.early', 'w.unit_end']);
    expect(ids('checkpoint.u02')).toEqual(['w.early', 'w.unit_end']);
    expect(ids('review.2026-12-14')).toEqual(['w.early', 'w.next_unit', 'w.unit_end']);
  });

  it('an extension word the learner has learned counts in a later lesson and in a review', () => {
    const learned = (id: string) => id === 'w.receipt';
    expect(ids('u03.l1', { learned })).toEqual(['w.early', 'w.receipt', 'w.unit_end']);
    expect(ids('review.2026-12-14', { learned })).toEqual(['w.early', 'w.next_unit', 'w.receipt', 'w.unit_end']);
  });

  it('a learned path word of a later lesson still does not count', () => {
    expect(ids('u02.l1', { learned: () => true })).not.toContain('w.next_unit');
  });
});
