import { describe, expect, it } from 'vitest';
import { extractCoreFramePhrases, matchCoreFrames } from './coreFrames';
import { item } from './fixture';

const syllabus = `
## 5. מסלול

### Section 0 · צלילים · U00
| # | תתי-נושאים | גשר | תוכן |
|---|---|---|---|
| U00 | ع / ء | \`قلب / كلب\` | 3 שיעורים |

### Section 1 · השיחה הראשונה · U01–U08
| # | יחידה | תתי-נושאים | מסגרות / צ'אנקים | דקדוק | גשר |
|---|---|---|---|---|---|
| U01 | שלום | ברכות | \`مرحبا, أهلين, كيفك؟\` | מגדר | \`سلام\`/שלום |
| U02 | אני | שם | \`أنا اسمي ___, ساكن في ___\` · חשיפה: \`بدّي آكل/أشرب\` | | |

### Section 3 · לספר ולתכנן · U17–U24
| # | יחידה | תתי-נושאים | מסגרות / צ'אנקים | דקדוק | גשר |
|---|---|---|---|---|---|
| U17 | עבר | x | \`رحت, أكلت\` | | |
`;

describe('extractCoreFramePhrases', () => {
  it('reads the frames column of Sections 0-2 only, split into phrases', () => {
    const phrases = extractCoreFramePhrases(syllabus);
    expect(phrases).toEqual(['مرحبا', 'أهلين', 'كيفك؟', 'أنا اسمي ___', 'ساكن في ___', 'بدّي آكل/أشرب', 'بدّي آكل', 'أشرب']);
  });

  it('ignores columns other than the frames one and tables without it', () => {
    const phrases = extractCoreFramePhrases(syllabus);
    expect(phrases).not.toContain('سلام');
    expect(phrases).not.toContain('قلب / كلب');
    expect(phrases).not.toContain('رحت');
  });
});

describe('matchCoreFrames', () => {
  const lexicon = Object.fromEntries(
    [
      item('c.marhaba', 'مَرحبا', 'u01.l1'),
      item('w.ahlen', 'أهلين', 'u01.l1'), // a word, not a frame or chunk: no match
      item('f.ana_ismi', 'أنا اسمي ___', 'u02.l1'),
      item('c.other', 'شيء آخر', 'u02.l1'),
    ].map((i) => [i.id, i]),
  );

  it('matches frames and chunks by normalized Arabic equality, blanks and diacritics ignored', () => {
    const { ids, unmatched } = matchCoreFrames(['مرحبا', 'أهلين', 'أنا اسمي ___', 'ساكن في ___'], lexicon);
    expect([...ids].sort()).toEqual(['c.marhaba', 'f.ana_ismi']);
    expect(unmatched).toEqual(['أهلين', 'ساكن في ___']);
  });
});
