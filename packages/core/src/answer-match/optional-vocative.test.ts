import { describe, expect, it } from 'vitest';

import { optionalVocativeVariants, scoreSpeech, withOptionalWords } from './index';

describe('optionalVocativeVariants (Ben, 2026-10-30 and 2026-11-09)', () => {
  it('drops a vocative at the end of a clause, keeping its punctuation', () => {
    expect(optionalVocativeVariants('كيف أمورَك يا أبو سمير؟')).toEqual(['كيف أمورَك؟']);
    expect(optionalVocativeVariants('ولو يا سميرة!')).toEqual(['ولو!']);
  });

  it('drops a vocative in the middle of a text, alone and with the others', () => {
    expect(optionalVocativeVariants('أهلا يا كريم، كيفك يا حبيبي؟')).toEqual(['أهلا، كيفك يا حبيبي؟', 'أهلا يا كريم، كيفك؟', 'أهلا، كيفك؟']);
  });

  it('keeps يا that opens a clause (an expression, not an address)', () => {
    expect(optionalVocativeVariants('يا ريت!')).toEqual([]);
    expect(optionalVocativeVariants('والله؟ يا سلام!')).toEqual([]);
  });

  it('keeps a يا followed by more than three words before the clause ends', () => {
    expect(optionalVocativeVariants('شو صار يا كريم مع أبو سمير بالشغل؟')).toEqual([]);
  });

  it('is used for speech: the answer without the vocative passes', () => {
    expect(scoreSpeech('ولو مبروك', withOptionalWords(['ولو يا سميرة! مبروك!'], 'ar')).verdict).toBe('correct');
    expect(scoreSpeech('كيف امورك', withOptionalWords(['كيف أمورَك يا أبو سمير؟'], 'ar')).verdict).toBe('correct');
  });

  it('leaves transliteration alone', () => {
    expect(withOptionalWords(['כֵּיף אֻמוּרַכּ יַא אַבּוּ סַמִיר?'], 'translit')).toEqual(['כֵּיף אֻמוּרַכּ יַא אַבּוּ סַמִיר?']);
  });
});
