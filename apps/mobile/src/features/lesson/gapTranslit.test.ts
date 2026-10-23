import { describe, expect, it } from 'vitest';

import { gapTranslit, TRANSLIT_GAP } from './gapTranslit';

describe('gapTranslit', () => {
  it('blanks the gap word, so the transliteration does not give the answer away', () => {
    const out = gapTranslit('أنا أكبر من أخوي، وأختي أزغر من أخوي', "אַנַא אַכְבַּר מִן אַח'וּי, וְאֻח'ְתִי אַזְע'ַר מִן אַח'וּי", 5);
    expect(out).toBe(`אַנַא אַכְבַּר מִן אַח'וּי, וְאֻח'ְתִי ${TRANSLIT_GAP} מִן אַח'וּי`);
    expect(out).not.toContain("אַזְע'ַר");
  });

  it('keeps the punctuation of the gap word', () => {
    expect(gapTranslit('الساعة ثنتين؟', 'אִסַּאעַה תִנְתֵין?', 1)).toBe(`אִסַּאעַה ${TRANSLIT_GAP}?`);
  });

  it('shows no line when the words cannot be matched by position', () => {
    expect(gapTranslit('منيح، الحمد لله، وإنتِ يا جودي؟', "מְנִיח, אִלְחַמְדִלְלַה, וְאִנְתִי יַא ג'וּדִי?", 3)).toBeUndefined();
  });
});
