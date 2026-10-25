import { describe, expect, it } from 'vitest';

import { knownWordTokens } from './known-words';

describe('knownWordTokens', () => {
  it('collects normalized Arabic and transliteration tokens of texts, gender forms, variants and authored answers', () => {
    const lexicon = {
      'w.a': {
        text: { ar: 'شُكْرًا', heTranslit: 'שֻׁכְּרַן', byGender: { f: { ar: 'تعالي', heTranslit: 'תַעַאלִי' } } },
        acceptedVariants: ['شكرن'],
        hearAlso: [{ ar: 'مرسي', heTranslit: 'מֶרְסִי' }],
      },
    };
    const lessons = [{ exercises: [{ kind: 'type_ar', answers: ['بدي قهوة'], answersByGender: { f: ['بدك تروحي'] }, answersTranslit: ['בִּדִّי'] }] }];
    const w = knownWordTokens(lexicon, lessons);
    for (const t of ['شكرا', 'شكرن', 'تعالي', 'مرسي', 'بدي', 'قهوه', 'بدك', 'تروحي', 'שכרנ', 'תעאלי', 'מרסי']) expect(w.has(t)).toBe(true);
    expect(w.has('شكار')).toBe(false);
  });
});
