import { describe, expect, it } from 'vitest';
import {
  diffChars,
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
  it('one typo in a short (<6) answer is wrong and shows first candidate', () => {
    const r = matchTyped('منيخ', ['منيح', 'تمام'], 'ar');
    expect(r).toEqual({ verdict: 'wrong', matched: 'منيح' });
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

describe('scoreSpeech', () => {
  it('full match is correct', () => {
    const r = scoreSpeech('كيف حالك', ['كيف حالك']);
    expect(r).toEqual({ score: 1, verdict: 'correct', missedTokens: [] });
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
