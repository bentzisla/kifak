import { describe, expect, it } from 'vitest';
import {
  knownWordTokens,
  basOrderVariants,
  blameTypedWords,
  diffChars,
  expandBasAnswers,
  levenshtein,
  matchHeTiles,
  matchTiles,
  matchTyped,
  normalizeArabic,
  normalizeTranslit,
  scoreSpeech,
} from './index';

describe('normalizeArabic', () => {
  it('strips tashkeel and tatweel', () => {
    expect(normalizeArabic('مَرْحَبا')).toBe(normalizeArabic('مرحبا'));
    expect(normalizeArabic('مــرحبا')).toBe('مرحبا');
  });
  it('unifies alef/hamza forms', () => {
    expect(normalizeArabic('أهلا')).toBe('اهلا');
    expect(normalizeArabic('إيمان آمن')).toBe('ايمان امن');
    expect(normalizeArabic('مسؤول')).toBe(normalizeArabic('مسءول'));
    expect(normalizeArabic('شائع')).toBe('شاءع');
  });
  it('folds final ة/ه and ى/ي only at word end', () => {
    expect(normalizeArabic('مدرسة')).toBe(normalizeArabic('مدرسه'));
    expect(normalizeArabic('على')).toBe(normalizeArabic('علي'));
    expect(normalizeArabic('ةب')).toBe('ةب');
  });
  it('removes punctuation and collapses whitespace', () => {
    expect(normalizeArabic('  منيح،   الحمد لله؛ ؟! ')).toBe('منيح الحمد لله');
  });
});

describe('normalizeTranslit', () => {
  it('strips niqqud', () => {
    expect(normalizeTranslit('מְנִיח')).toBe(normalizeTranslit('מניח'));
  });
  it('folds final letters', () => {
    expect(normalizeTranslit('אלחמדללה')).toBe('אלחמדללה');
    expect(normalizeTranslit('שלום')).toBe(normalizeTranslit('שלומ'));
    expect(normalizeTranslit('ךםןףץ')).toBe('כמנפצ');
  });
  it('unifies geresh variants', () => {
    const a = normalizeTranslit("ג'ידן");
    expect(normalizeTranslit('ג׳ידן')).toBe(a);
    expect(normalizeTranslit('ג’ידן')).toBe(a);
    expect(normalizeTranslit('ג`ידן')).toBe(a);
  });
  it('folds ח׳ and ק into כ', () => {
    expect(normalizeTranslit("ח'לאס")).toBe(normalizeTranslit('כלאס'));
    expect(normalizeTranslit('קלב')).toBe(normalizeTranslit('כלב'));
    expect(normalizeTranslit('חלב')).not.toBe(normalizeTranslit('כלב'));
  });
  it('removes punctuation and collapses whitespace', () => {
    expect(normalizeTranslit('  מניח,  אלחמדללה! ')).toBe('מניח אלחמדללה');
  });
});

describe('distance', () => {
  it('levenshtein over code points', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('😀a', '😀b')).toBe(1);
  });
  it('diffChars marks differences', () => {
    expect(diffChars('abc', 'abc')).toEqual([{ type: 'same', text: 'abc' }]);
    expect(diffChars('abd', 'abc')).toEqual([
      { type: 'same', text: 'ab' },
      { type: 'added', text: 'c' },
      { type: 'removed', text: 'd' },
    ]);
  });
});

describe('matchTyped', () => {
  it('exact after normalization is correct', () => {
    expect(matchTyped('مَرْحَبا', ['مرحبا'], 'ar')).toEqual({ verdict: 'correct', matched: 'مرحبا' });
    expect(matchTyped('מְנִיח', ['מניח'], 'translit').verdict).toBe('correct');
  });
  it('accepts any candidate', () => {
    expect(matchTyped('اهلين', ['مرحبا', 'أهلين'], 'ar').verdict).toBe('correct');
  });
  it('one typo in a long answer is almost, with diff against original', () => {
    const r2 = matchTyped('كيف حالك اليون', ['كيف حالك اليوم'], 'ar');
    expect(r2.verdict).toBe('almost');
    expect(r2.matched).toBe('كيف حالك اليوم');
    expect(r2.diff?.some((d) => d.type === 'added')).toBe(true);
    expect(r2.diff?.some((d) => d.type === 'removed')).toBe(true);
  });
  it('one typo in a short answer is almost unless the typed word is a word the course teaches', () => {
    expect(matchTyped('منيخ', ['منيح', 'تمام'], 'ar').verdict).toBe('almost');
    const r = matchTyped('منيخ', ['منيح', 'تمام'], 'ar', { knownWords: new Set(['منيخ']) });
    expect(r).toEqual({ verdict: 'wrong', matched: 'منيح' });
    expect(matchTyped('من', ['ما'], 'ar').verdict).toBe('wrong');
  });
  it('two typos in 12 chars is almost', () => {
    expect(matchTyped('אבגדהוזחטמל', ['אבגדהוזחטיכל'], 'translit').verdict).toBe('almost');
  });
  it('three typos in 12 chars is wrong', () => {
    expect(matchTyped('אבגדהוזחטתתת', ['אבגדהוזחטיכל'], 'translit').verdict).toBe('wrong');
  });
  it('handles empty candidates', () => {
    expect(matchTyped('x', [], 'ar')).toEqual({ verdict: 'wrong' });
  });
});

describe('tiles', () => {
  it('ignores punctuation and diacritics', () => {
    expect(matchTiles(['منيح', 'الحمد', 'لله'], 'منيح، الحمد لله')).toBe('correct');
    expect(matchTiles(['الحمد', 'لله', 'منيح'], 'منيح، الحمد لله')).toBe('wrong');
  });
  it('Hebrew tiles are punctuation and whitespace insensitive', () => {
    expect(matchHeTiles(['מה', 'שלומך'], 'מה שלומך?')).toBe('correct');
    expect(matchHeTiles(['מהשלומך'], 'מה שלומך')).toBe('correct');
    expect(matchHeTiles(['שלומך', 'מה'], 'מה שלומך?')).toBe('wrong');
  });
});

describe('bas order', () => {
  it('accepts بدي بس قهوة and بدي قهوة بس, and rejects other orders', () => {
    const answer = 'بدّي قهوة بس';
    expect(matchTiles(['بدّي', 'قهوة', 'بس'], answer)).toBe('correct');
    expect(matchTiles(['بدّي', 'بس', 'قهوة'], answer)).toBe('correct');
    expect(matchTiles(['بَدّي', 'بَس', 'قَهْوَة'], answer)).toBe('correct');
    expect(matchTiles(['بس', 'بدّي', 'قهوة'], answer)).toBe('wrong');
    expect(matchTiles(['قهوة', 'بدّي', 'بس'], answer)).toBe('wrong');
    expect(matchTiles(['بدّي', 'شاي', 'بس'], answer)).toBe('wrong');
    expect(matchTyped('بدي بس قهوة', [answer], 'ar').verdict).toBe('correct');
    expect(matchTyped('بس بدي قهوة', [answer], 'ar').verdict).toBe('wrong');
  });

  it('accepts the Hebrew transliteration in either slot, including באס', () => {
    const answer = 'בִּדִּי אַהְוֶה בַּס';
    expect(matchTyped('בדי אהוה בס', [answer], 'translit').verdict).toBe('correct');
    expect(matchTyped('בִּדִּי בַּס אַהְוֶה', [answer], 'translit').verdict).toBe('correct');
    expect(matchTyped('בדי באס אהוה', [answer], 'translit').verdict).toBe('correct');
    expect(matchTyped('באס בדי אהוה', [answer], 'translit').verdict).toBe('wrong');
    expect(matchTyped('בס בדי אהוה', [answer], 'translit').verdict).toBe('wrong');
    expect(matchHeTiles(['בִּדִּי', 'בַּס', 'אַהְוֶה'], answer)).toBe('correct');
    expect(matchHeTiles(['בִּדִּי', 'אַהְוֶה', 'בַּס'], answer)).toBe('correct');
    expect(matchHeTiles(['בַּס', 'בִּדִּי', 'אַהְוֶה'], answer)).toBe('wrong');
  });

  it('moves بس only inside its clause', () => {
    const answer = 'ما في حليب. بدّي قهوة بس';
    expect(matchTiles(['ما', 'في', 'حليب.', 'بدّي', 'قهوة', 'بس'], answer)).toBe('correct');
    expect(matchTiles(['ما', 'في', 'حليب.', 'بدّي', 'بس', 'قهوة'], answer)).toBe('correct');
    expect(matchTiles(['ما', 'في', 'بس', 'حليب.', 'بدّي', 'قهوة'], answer)).toBe('wrong');
    expect(matchTiles(['بدّي', 'بس', 'قهوة', 'ما', 'في', 'حليب'], answer)).toBe('wrong');
    expect(matchTyped('ما في حليب. بدي بس قهوة', [answer], 'ar').verdict).toBe('correct');
  });

  it('does not float بس across negation or through an unrelated chunk', () => {
    expect(matchTiles(['ما', 'في', 'بس', 'حليب'], 'ما في حليب بس')).toBe('wrong');
    expect(matchTiles(['ما', 'في', 'حليب', 'بس'], 'ما في حليب بس')).toBe('correct');
    expect(matchTiles(['شكرا', 'بس', 'كتير'], 'شكرا كتير بس')).toBe('wrong');
    expect(matchTyped('بس بدي قهوة', ['بدي قهوة بس'], 'ar').verdict).toBe('wrong');
    expect(matchTyped('بدي قهوة بس', ['بس بدي قهوة'], 'ar').verdict).toBe('wrong');
  });

  it('floats بس after في and عنده, which take a complement the same way', () => {
    expect(matchTiles(['في', 'بس', 'حليب'], 'في حليب بس')).toBe('correct');
    expect(matchTiles(['عنده', 'بس', 'شاحن'], 'عنده شاحن بس')).toBe('correct');
    expect(matchTyped('ענדו בס שאחנ', ['עִנְדוֹ שַאחֶן בַּס'], 'translit').verdict).toBe('correct');
    expect(matchTyped('סמירה בדהא בס אהוה', ['סַמִירַה בִּדְּהַא אַהְוֶה בַּס'], 'translit').verdict).toBe('correct');
  });

  it('floats بس after the predicate, including a subject or a leading ו, and across a long complement', () => {
    expect(matchTiles(['سميرة', 'بدّها', 'بس', 'قهوة'], 'سميرة بدّها قهوة بس')).toBe('correct');
    expect(matchTiles(['سميرة', 'بس', 'بدّها', 'قهوة'], 'سميرة بدّها قهوة بس')).toBe('wrong');
    expect(matchTiles(['وبدّي', 'بس', 'قهوة'], 'وبدّي قهوة بس')).toBe('correct');
    expect(matchTiles(['بدّي', 'بس', 'قهوة', 'وشوي', 'سكّر'], 'بدّي قهوة وشوي سكّر بس')).toBe('correct');
    expect(matchTiles(['بدّي', 'قهوة', 'وشوي', 'بس', 'سكّر'], 'بدّي قهوة وشوي سكّر بس')).toBe('wrong');
    expect(matchTiles(['بدّي', 'قهوة', 'بس', 'وشوي', 'سكّر'], 'بدّي قهوة وشوي سكّر بس')).toBe('wrong');
  });

  it('does not move بس when the clause has two of them', () => {
    expect(matchTiles(['بدّي', 'بس', 'قهوة', 'بس'], 'بدّي بس قهوة بس')).toBe('correct');
    expect(matchTiles(['بدّي', 'قهوة', 'بس', 'بس'], 'بدّي بس قهوة بس')).toBe('wrong');
  });

  it('accepts either side of a one-word phrase and leaves sentences without بس alone', () => {
    expect(matchTiles(['بس', 'قهوة'], 'قهوة بس')).toBe('correct');
    expect(matchTiles(['قهوة', 'بس'], 'بس قهوة')).toBe('correct');
    expect(matchTiles(['بس', 'بدّي'], 'بدّي بس')).toBe('wrong');
    expect(basOrderVariants('منيح، الحمد لله', 'ar')).toEqual(['منيح، الحمد لله']);
    expect(expandBasAnswers('בִּדִּי אַהְוֶה בַּס', 'translit').length).toBeGreaterThan(1);
  });

  it('scores the other بس slot as heard, and not a free reorder', () => {
    expect(scoreSpeech('بدي بس قهوة', ['بدي قهوة بس']).verdict).toBe('correct');
    expect(scoreSpeech('ما في حليب. بدي بس قهوة', ['ما في حليب. بدي قهوة بس']).verdict).toBe('correct');
    expect(scoreSpeech('بس بدي قهوة', ['بدي قهوة بس']).verdict).not.toBe('correct');
    expect(scoreSpeech('قهوة بدي بس', ['بدي قهوة بس']).verdict).not.toBe('correct');
  });
});

describe('scoreSpeech', () => {
  it('hears اشرحلي written as two words (report u33.l2)', () => {
    expect(scoreSpeech('اشرح لي', ['اشرحلي']).verdict).toBe('correct');
    expect(scoreSpeech('ممكن تشرح لي', ['ممكن تشرحلي']).verdict).toBe('correct');
    // A text written with the separate word still matches as heard.
    expect(scoreSpeech('اشرح لي', ['اشرح لي']).verdict).toBe('correct');
  });
  it('hears an emphatic as its plain letter (بالعسل for بالأصل)', () => {
    expect(scoreSpeech('من وين انت بالعسل', ['من وين إنتَ بالأصل؟']).verdict).toBe('correct');
  });
  it('full match is correct', () => {
    const r = scoreSpeech('كيف حالك', ['كيف حالك']);
    expect(r).toEqual({ score: 1, verdict: 'correct', missedTokens: [], expectedText: 'كيف حالك', missedIndices: [] });
  });
  it('names the words that were not heard, by text and by index of the best-matching candidate (ADR 0017 §3)', () => {
    const r = scoreSpeech('كيف', ['بدي قهوة', 'كيف حالك']);
    expect(r.expectedText).toBe('كيف حالك');
    expect(r.missedIndices).toEqual([1]);
    expect(r.missedTokens).toEqual(['حالك']);
  });
  it('phonetic folding tolerates ق/ك/ء', () => {
    expect(scoreSpeech('كلب', ['قلب']).verdict).toBe('correct');
    expect(scoreSpeech('تلاته', ['ثلاثة']).score).toBe(1);
  });
  it('partial match is almost and lists missed tokens', () => {
    const r = scoreSpeech('كيف', ['كيف حالك']);
    expect(r.score).toBe(0.5);
    expect(r.verdict).toBe('almost');
    expect(r.missedTokens).toEqual(['حالك']);
  });
  it('unrelated is wrong', () => {
    const r = scoreSpeech('بيت كبير', ['كيف حالك اليوم']);
    expect(r.verdict).toBe('wrong');
    expect(r.missedTokens).toHaveLength(3);
  });
  it('takes the best expected candidate', () => {
    expect(scoreSpeech('اهلين', ['مرحبا', 'أهلين']).verdict).toBe('correct');
  });
  it('empty transcript is wrong', () => {
    expect(scoreSpeech('', ['مرحبا']).score).toBe(0);
  });
});

describe('hamza carrier spelling (C9)', () => {
  it('accepts the carrier letter in place of ؤ / ئ', () => {
    expect(matchTyped('سوال', ['سؤال'], 'ar').verdict).toBe('correct');
    expect(matchTyped('سؤال', ['سوال'], 'ar').verdict).toBe('correct');
    expect(matchTyped('شايع', ['شائع'], 'ar').verdict).toBe('correct');
  });
  it('still accepts the bare hamza and rejects a different letter', () => {
    expect(matchTyped('مسءول', ['مسؤول'], 'ar').verdict).toBe('correct');
    // a different letter is not the carrier: no longer exact (a one-letter slip in a 4-letter word is almost at most)
    expect(matchTyped('سيال', ['سؤال'], 'ar').verdict).not.toBe('correct');
  });
});

describe('almost diff ignores marks the normaliser ignores (C2)', () => {
  const BARE_TASHKEEL = /^[ً-ٰٟ]+$/;
  it('does not report tashkeel as missing or extra, and keeps the answer spelling', () => {
    // One real typo (ت for ا); the answer carries tashkeel the learner left out.
    const r = matchTyped('مرحبتين', ['مَرْحَباتِين'], 'ar');
    expect(r.verdict).toBe('almost');
    const marked = r.diff!.filter((s) => s.type !== 'same');
    expect(marked.length).toBeGreaterThan(0);
    expect(marked.some((s) => BARE_TASHKEEL.test(s.text))).toBe(false);
    expect(r.diff!.filter((s) => s.type !== 'removed').map((s) => s.text).join('')).toBe('مَرْحَباتِين');
    expect(r.diff!.filter((s) => s.type !== 'added').map((s) => s.typed ?? s.text).join('')).toBe('مرحبتين');
  });
  it('a typed mark the answer lacks is not an extra either', () => {
    const r = matchTyped('مَرحبتين', ['مرحباتين'], 'ar');
    expect(r.verdict).toBe('almost');
    expect(r.diff!.filter((s) => s.type !== 'same')).toEqual([{ type: 'added', text: 'ا' }]);
    expect(r.diff!.filter((s) => s.type !== 'added').map((s) => s.typed ?? s.text).join('')).toBe('مَرحبتين');
  });
  it('does the same for Hebrew niqqud in transliteration mode', () => {
    const near = matchTyped('מרחבתים', ['מַרְחַבְּתִין'], 'translit');
    expect(near.verdict).toBe('almost');
    expect(near.diff!.some((s) => s.type !== 'same' && /^[ְ-ׇ]+$/.test(s.text))).toBe(false);
    expect(near.diff!.filter((s) => s.type !== 'removed').map((s) => s.text).join('')).toBe('מַרְחַבְּתִין');
  });
});

describe('blameTypedWords (decision D2)', () => {
  it('blames the one word that differs from the nearest answer', () => {
    expect(blameTypedWords('أنا من سوريا', ['أنا من فلسطين'], 'ar')).toEqual({ text: 'انا من فلسطين', indices: [2] });
    // a missing word is blamed too
    expect(blameTypedWords('أنا فلسطين', ['أنا من فلسطين'], 'ar')).toEqual({ text: 'انا من فلسطين', indices: [1] });
    // the nearest of several answers is the one compared
    expect(blameTypedWords('بدي قهوة بدون سكر', ['بدي شاي مع حليب', 'بدي قهوة مع سكر'], 'ar')).toEqual({ text: 'بدي قهوه مع سكر', indices: [2] });
  });

  it('works on transliterations', () => {
    expect(blameTypedWords('אנא מן סוריא', ['אַנַא מִן פַלַסְטִין'], 'translit')).toEqual({ text: 'אנא מנ פלסטינ', indices: [2] });
  });

  it('is undefined when the blame is not clear', () => {
    // half the words or more differ (or the answer is too short to tell)
    expect(blameTypedWords('أنا معلم', ['أنا طالب'], 'ar')).toBeUndefined();
    expect(blameTypedWords('هو من لبنان', ['أنا من فلسطين'], 'ar')).toBeUndefined();
    expect(blameTypedWords('خطأ', ['أنا من فلسطين'], 'ar')).toBeUndefined();
    // word order: two edits in three words
    expect(blameTypedWords('من أنا فلسطين', ['أنا من فلسطين'], 'ar')).toBeUndefined();
    // only an extra word: nothing of the answer is wrong
    expect(blameTypedWords('أنا من فلسطين كمان', ['أنا من فلسطين'], 'ar')).toBeUndefined();
    // a repeated word left out: either copy could be the missing one
    expect(blameTypedWords('شوي كمان هون', ['شوي شوي كمان هون'], 'ar')).toBeUndefined();
    // two equally near answers that blame different words
    expect(blameTypedWords('أنا من لبنان', ['أنا من فلسطين', 'أنا من سوريا'], 'ar')).toBeUndefined();
    expect(blameTypedWords('', ['أنا من فلسطين'], 'ar')).toBeUndefined();
  });

  it('does not blame a word typed within its typo tolerance', () => {
    // فلسطيم is one edit from فلسطين (6 letters), so it counts as the same word: only مع for من is blamed
    expect(blameTypedWords('أنا مع فلسطيم', ['أنا من فلسطين'], 'ar')).toEqual({ text: 'انا من فلسطين', indices: [1] });
  });
});

describe('typo tolerance never forgives a change of meaning (audit ENG-01)', () => {
  const v = (input: string, cand: string, mode: 'ar' | 'translit' = 'ar', rivals?: string[]) =>
    matchTyped(input, [cand], mode, rivals ? { rivals } : {}).verdict;

  it('a dropped negation is wrong', () => {
    expect(v('بحب القهوة كتير', 'ما بحب القهوة كتير')).toBe('wrong');
    expect(v('رح اروح على البيت بكرا', 'ما رح اروح على البيت بكرا')).toBe('wrong');
    expect(v('بشتغل في المستشفى', 'ما بشتغل في المستشفى')).toBe('wrong');
    expect(v("אַנַא בַּשְׁתְע'ל פִי אִלְמֻסְתַשְׁפַא", "אַנַא מַא בַּשְׁתְע'ל פִי אִלְמֻסְתַשְׁפַא", 'translit')).toBe('wrong');
    expect(v('مش بحب القهوة كتير', 'ما بحب القهوة كتير')).toBe('wrong');
  });

  it('another person is wrong', () => {
    expect(v('بدي اروح على البيت', 'بدك تروح على البيت')).toBe('wrong');
    expect(v('انا بشتغل في المستشفى', 'انا بتشتغل في المستشفى')).toBe('wrong');
    expect(v('هو بيحكي عربي منيح', 'هي بتحكي عربي منيح')).toBe('wrong');
  });

  it('the other gender is wrong', () => {
    expect(v('انت بتشتغل في المستشفى', 'انتي بتشتغلي في المستشفى')).toBe('wrong');
    expect(v('كنت في البيت امبارح', 'كنتي في البيت امبارح')).toBe('wrong');
    expect(v('وين بتشتغلي هلق', 'وين بتشتغل هلق')).toBe('wrong');
  });

  it('a word left out or added is wrong', () => {
    expect(v('بدي قهوة سكر', 'بدي قهوة بدون سكر')).toBe('wrong');
    expect(v('بدي قهوة بدون سكر كتير', 'بدي قهوة بدون سكر')).toBe('wrong');
  });

  describe('a slip in a word of 3–4 letters is a typo only when it does not make a word the course teaches', () => {
    const knownWords = knownWordTokens([{ ar: 'كتير كبير بدي بدك بيت بنت شكرا', heTranslit: 'כְּתִיר כְּבִּיר' }]);
    const k = (input: string, cand: string) => matchTyped(input, [cand], 'ar', { knownWords }).verdict;
    it('كبير for كتير, بدك for بدي, بنت for بيت stay wrong', () => {
      expect(k('بحب القهوة كبير', 'بحب القهوة كتير')).toBe('wrong');
      expect(k('بدك قهوة', 'بدي قهوة')).toBe('wrong');
      expect(k('هاد بنت كبير', 'هاد بيت كبير')).toBe('wrong');
    });
    it('شكار for شكرا is almost (alone or in a sentence)', () => {
      expect(k('شكار', 'شكرا')).toBe('almost');
      expect(k('شكار كتير', 'شكرا كتير')).toBe('almost');
    });
    it('words of 1–2 letters stay exact, and affix rules still win over an unknown word', () => {
      expect(k('مو بحب', 'ما بحب')).toBe('wrong');
      expect(k('كنتي هون', 'كنت هون')).toBe('wrong');
    });
  });

  it('still accepts real typos', () => {
    expect(v('كيف حالك اليون', 'كيف حالك اليوم')).toBe('almost');
    expect(v('بشتغل في المستشفا كل يوم', 'بشتغل في المستشفى كل يوم')).not.toBe('correct');
    expect(v('بحب القهوة كثير', 'بحب القهوة كتير')).toBe('almost');
    expect(v('رحت على المدرصة امبارح', 'رحت على المدرسة امبارح')).toBe('almost');
    // two letters swapped in a long word
    expect(v('رحت على المدرسة امبراح', 'رحت على المدرسة امبارح')).toBe('almost');
    expect(v('ما بحب القهوه كتير', 'ما بحب القهوة كتير')).toBe('correct');
    expect(v('مابحب القهوة كتير', 'ما بحب القهوة كتير')).toBe('almost');
    expect(v('מה בַּחִבּ אִלְאַהְוֵה כְּתִיר', 'מַא בַּחִבּ אִלְאַהְוֵה כְּתִיר', 'translit')).toBe('almost');
    expect(v('אנא בשתע׳ל פי אלמוסתשפא', 'אַנַא בַּשְׁתְע\'ל פִי אִלְמֻסְתַשְׁפַא', 'translit')).toBe('almost');
  });

  it('an answer at least as near to a rival (the other gender form) as to every candidate is wrong', () => {
    expect(v('انت بتشتغل في المستشفى', 'انتي بتشتغلي في المستشفى', 'ar', ['انت بتشتغل في المستشفى'])).toBe('wrong');
    // a rival that is also a candidate is accepted
    expect(matchTyped('تعال لهون', ['تعالي لهون', 'تعال لهون'], 'ar', { rivals: ['تعال لهون'] }).verdict).toBe('correct');
    // a typo of the learner's own form stays almost when the rival is farther
    expect(v('وين بتشتغلي هلأ يا صاحبتي', 'وين بتشتغلي هلق يا صاحبتي', 'ar', ['وين بتشتغل هلق يا صاحبي'])).toBe('almost');
  });
});

describe('speech tells the two addressee genders apart (audit ENG-03)', () => {
  it('the other gender form is wrong when it is given as a rival', () => {
    expect(scoreSpeech('تعال', ['تعالي'], { rivals: ['تعال'] }).verdict).toBe('wrong');
    expect(scoreSpeech('تعالي', ['تعال'], { rivals: ['تعالي'] }).verdict).toBe('wrong');
    const r = scoreSpeech('انت بتشتغل في المستشفى', ['انتي بتشتغلي في المستشفى'], { rivals: ['انت بتشتغل في المستشفى'] });
    expect(r.verdict).toBe('wrong');
    expect(r.rival).toBe('انت بتشتغل في المستشفى');
    expect(r.missedTokens).toEqual(['انتي', 'بتشتغلي']);
  });

  it('the own form stays correct, with or without words around it', () => {
    expect(scoreSpeech('تعالي', ['تعالي'], { rivals: ['تعال'] }).verdict).toBe('correct');
    expect(scoreSpeech('يلا تعالي لهون', ['تعالي لهون'], { rivals: ['تعال لهون'] }).verdict).toBe('correct');
    // without rivals nothing changes
    expect(scoreSpeech('تعال', ['تعالي']).verdict).toBe('correct');
  });

  it('a rival equal to an accepted text is ignored', () => {
    expect(scoreSpeech('منيح', ['منيح'], { rivals: ['منيح'] }).verdict).toBe('correct');
  });
});

describe('speech hears the glottal ق spelled with alef (audit ENG-08)', () => {
  it('accepts آل for قال and ألت for قلت', () => {
    expect(scoreSpeech('آل', ['قال']).verdict).toBe('correct');
    expect(scoreSpeech('شو ألت', ['شو قلت']).verdict).toBe('correct');
    expect(scoreSpeech('هلأ', ['هلّق']).verdict).toBe('correct');
  });
  it('still tells other words apart', () => {
    expect(scoreSpeech('بال', ['قال']).verdict).toBe('wrong');
  });
});

describe('speech ignores where the recognizer puts word boundaries', () => {
  it('accepts words written together or apart', () => {
    expect(scoreSpeech('شواسمك', ['شو اسمك']).verdict).toBe('correct');
    expect(scoreSpeech('مابعرف', ['ما بعرف']).verdict).toBe('correct');
    expect(scoreSpeech('انشالله', ['إن شاء الله']).verdict).toBe('correct');
    expect(scoreSpeech('منيح الحمدلله', ['منيح الحمد لله']).verdict).toBe('correct');
    expect(scoreSpeech('الحمد لله', ['الحمدلله']).verdict).toBe('correct');
  });
  it('never lets a joined word swallow a missing one', () => {
    expect(scoreSpeech('بوجعني', ['ما بوجعني']).verdict).not.toBe('correct');
    expect(scoreSpeech('راسي بوجعني', ['ما بوجعني']).verdict).not.toBe('correct');
    expect(scoreSpeech('بعرف', ['ما بعرف']).verdict).not.toBe('correct');
  });
  it('keeps the word order', () => {
    expect(scoreSpeech('اسمكشو', ['شو اسمك']).verdict).not.toBe('correct');
  });
});

describe('speech hears a Hebrew speaker\'s accent', () => {
  it('accepts ع as alef, ط as ت, ص as س, غ for ر, خ for ح', () => {
    expect(scoreSpeech('اندي سؤال', ['عندي سؤال']).verdict).toBe('correct');
    expect(scoreSpeech('تيب', ['طيب']).verdict).toBe('correct');
    expect(scoreSpeech('سار', ['صار']).verdict).toBe('correct');
    expect(scoreSpeech('مغحبا', ['مرحبا']).verdict).toBe('correct');
    expect(scoreSpeech('خبيبي', ['حبيبي']).verdict).toBe('correct');
  });
  it('accepts the pronoun ending -o spelled ـو or ـه', () => {
    expect(scoreSpeech('قديش حقو', ['قديش حقّه']).verdict).toBe('correct');
    expect(scoreSpeech('اسمه', ['اسمو']).verdict).toBe('correct');
  });
  it('accepts a final -a spelled ـه or ـا (Ben\'s report 2026-12-02: لسه for لسّا)', () => {
    expect(scoreSpeech('لسه ما نمت', ['لسّا ما نمت']).verdict).toBe('correct');
    expect(scoreSpeech('لسا', ['لسّه']).verdict).toBe('correct');
    expect(scoreSpeech('شو ناوي', ['شو ناوية؟'], { rivals: ['شو ناوي؟'] }).verdict).not.toBe('correct');
  });
  it('keeps the other gender and the negation apart', () => {
    expect(scoreSpeech('تعال', ['تعالي'], { rivals: ['تعال'] }).verdict).not.toBe('correct');
    expect(scoreSpeech('بعرف', ['ما بعرف']).verdict).not.toBe('correct');
  });
});
