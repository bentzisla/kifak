// Run: node --test tools/tts-eleven
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stressOf, stressHtml } from './stress.mjs';

// The stressed syllable of known words (Levantine), heTranslit as the course writes it.
const cases = [
  ["פַאצְ'יֶה", "פַאצְ'", 'فاضية FAAḍ-ye: a heavy penult'],
  ['מַדְרַסֶה', 'מַדְ', 'مدرسة MAD-ra-se: light penult, antepenult'],
  ['כַּתַבְּת', 'תַבְּת', 'كتبت ka-TABT: superheavy final (CVCC)'],
  ['אַעַדְת', 'עַדְת', "قعدت ʔa-ʕADT"],
  ['אִתַּצַלְת', 'צַלְת', 'اتّصلت it-ta-ṢALT'],
  ['מֻסְתַשְׁפַא', 'תַשְׁ', 'مستشفى mus-TASH-fa'],
  ['מַטַאר', 'טַאר', 'مطار ma-ṬAAR: superheavy final (CVVC)'],
  ['שַבַּאבִּיכּ', 'בִּיכּ', 'شبابيك sha-baa-BIIK'],
  ['בֵּית', 'בֵּית', 'بيت: one syllable'],
  ['חַבִּיבִּי', 'בִּי', 'حبيبي ḥa-BII-bi'],
  ['סַיַּארַה', 'יַּא', 'سيّارة say-YAA-ra: a doubled y'],
  ['מַדִינֶה', 'דִי', 'مدينة ma-DII-ne'],
  ['כְּתַאבּ', 'כְּתַאבּ', 'كتاب ktaab: one syllable'],
  ['שוֹרְבַּה', 'שוֹרְ', 'شوربة SHOOR-ba'],
  ['אִטַּאוְלֶה', 'טַּאוְ', 'الطاولة iṭ-ṬAAW-le'],
  ['מְבַּארֵח', 'מְבַּא', 'مبارح MBAA-reḥ'],
  ['מַסַא', 'סַא', 'مسا ma-SAA: a final long vowel'],
  ['בִּלְמַסַא', 'סַא', 'بالمسا bil-ma-SAA'],
];

for (const [word, stressed, why] of cases) {
  test(`stress: ${why}`, () => {
    const { syllables, stress } = stressOf(word);
    assert.equal(syllables.join(''), word);
    assert.equal(syllables[stress], stressed);
  });
}

test('stress: a dagesh in ב/כ/פ after a vowel may be a doubled letter, so the word is unsure', () => {
  assert.equal(stressOf('עַכַּא').unsure, true);
  assert.equal(stressOf('מַטַאר').unsure, false);
});

test('stressHtml bolds one syllable per word and keeps punctuation', () => {
  assert.equal(stressHtml('מַטַאר, בֵּית.'), 'מַ<b>טַאר</b>, <b>בֵּית</b>.');
});
