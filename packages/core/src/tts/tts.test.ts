import { describe, expect, it } from 'vitest';

import course from '../../../../generated/content/course.json';
import { phoneticArabicFromTranslit as conv } from './translitToArabic';

// Real heTranslit values from content/lexicon/*.yaml and content/units/*/*.yaml (expected = dialect-phonetic Arabic).
const CASES: Array<[string, string]> = [
  ['מַע אִסַּלַאמֶה', 'مَع إِسَّلَامِه'], // ma' issalāme (not ma'a as-salāmah); bare word-final consonants (no sukun)
  ['מַרְחַבַּא', 'مَرْحَبَا'],
  ['כִּיפַכּ', 'كِيفَك'],
  ['כִּיפִכּ?', 'كِيفِك؟'],
  ['אִלְחַמְדִלְלַה', 'إِلْحَمْدِلَّه'], // sukun-lam + lam merge into a geminate
  ['מְנִיחַה', 'مِنِيحَه'], // final -ah is ه, never ة
  ["צַבַּאח אִלְח'ֵיר", "صَبَاح إِلْخِير"],
  ['אַהְוֶה', 'أَهْوِه'], // qahwe: ق is a glottal stop
  ['יִסְלַמוּ', 'يِسْلَمُو'],
  ['תַמַאם', 'تَمَام'],
  ['אַנַא', 'أَنَا'],
  ['אִנְתִ', 'إِنْتِ'],
  ['שוּ אִסְמִכּ?', 'شُو إِسْمِك؟'], // bare consonant + וּ takes damma
  ['כֻּלּוֹ תַמַאם', 'كُلُّو تَمَام'], // וֹ = long o, dagesh = shadda
  ['לַו סַמַחְתּ', 'لَوْ سَمَحْت'], // ַו = aw (mater keeps its sukun); bare final ת
  ['מַא פְהִמְת', 'مَا فِهِمْتّ'], // "fihmet", not "fihm"
  ['מִן וֵין אִנְתַ?', 'مِن وِين إِنْتَ؟'], // ֵי long e -> ِي
  ['עִנְדִי טַאוְלֶה', 'عِنْدِي طَاوْلِه'],
  ["אַהּ, פִי! תְפַצַּ'ל.", "أَه، فِي! تِفَضَّل."], // mapiq, ص' = ض, initial sheva -> kasra
  ["ג'ַוַּאל", "جَوَّال"],
  ['לַאא', 'لَاأ'], // long ā + glottal stop
  ['עִנְדִכּ וַאְת?', 'عِنْدِك وَأْت؟'], // wa't: ق = ء with sukun (mid-word)
  ['וּאִנְתִ?', 'وَإِنْتِ؟'], // word-initial conjunction וּ
  ["אַנַא מְמַרֵּצ'ֶה", "أَنَا مِمَرِّضِه"],
  ['בִּדְּהַא', 'بِدّهَا'], // geminate without vowel: no sukun after the shadda
  ['אַנַא אִסְמִי ___', 'أَنَا إِسْمِي'], // blanks dropped
  ['פִי ___ · עִנְד + כינוי', 'فِي، عِنْد'], // unvocalised editor note dropped
  ['כִּיפִכּ? (לאישה)', 'كِيفِك؟'], // parenthesised hint dropped
  ['אַהְלַן וּסַהְלַן! כִּיפַכּ / כִּיפִכּ?', 'أَهْلَن وَسَهْلَن! كِيفَك؟'], // first alternative, tail punctuation kept
  ['שְוַיּ', 'شِوَيّ'], // final dagesh on י is a geminate (shwayy)
  ['תִּלִפוֹן', 'تِلِفُون'],
  ['וַאתְסַאפּ', 'وَاتْسَاب'], // פּ = p, written ب
  ['תְשַׁרַּפְנַא', 'تِشَرَّفْنَا'],
  ['שַאחֶן', 'شَاحِن'], // charger: bare final ن (Azure truncates شَاحِنْ)
  ['נֻצּ', 'نُصّ'], // geminate ṣ; bare نُص is read with tanwīn ("nussan")
  ['אִטְנַעְש', 'اِطْنَعْش'], // wasl alif, not إِ — else Levantine TTS adds b- ("bitnaʿsh")
  ['רֻזּ', 'رُزّ'],
  // three consonants in a row (two sukun in a row): Azure swallows one, so a short i follows the second (bashtighel)
  ["מַא בַּשְׁתְעֵ'ל", 'مَا بَشْتِغِل'],
  ["מַא בִּישְׁתְעֵ'ל", 'مَا بِيشْتِغِل'],
  ['אִסְמְהַא', 'إِسْمِهَا'],
  ['תִּשְׁרְבִי', 'تِشْرِبِي'],
  ['עִנְדְהַא', 'عِنْدِهَا'],
  ['אִלְוְלַאד', 'إِلْوِلَاد'],
  ['שְׁרִבְּת', 'شِرِبْتّ'], // "I drank": the final ت was inaudible without the shadda
  ['עַלֵיה / עַלֵיהַא', 'عَلَيْه'], // ʿaleh: the ه after ِي was inaudible, َيْ keeps it
];

describe('phoneticArabicFromTranslit: real content', () => {
  it.each(CASES)('%s -> %s', (input, expected) => {
    expect(conv(input)).toBe(expected);
  });

  it('empty input gives empty output', () => {
    expect(conv('')).toBe('');
  });

  it('never emits ة (MSA TTS would say -at)', () => {
    expect(conv('סַמִירַה')).not.toContain('ة');
    expect(conv('סַמִירַה')).toBe('سَمِيرَه');
  });
});

describe('phoneticArabicFromTranslit: whole course', () => {
  const all = new Set<string>();
  const walk = (o: unknown): void => {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') {
      for (const [k, v] of Object.entries(o)) {
        if (k === 'heTranslit' && typeof v === 'string') all.add(v);
        else walk(v);
      }
    }
  };
  walk(course);

  it('finds a real corpus', () => {
    expect(all.size).toBeGreaterThan(300);
  });

  it('every output is clean Arabic: no ة, no tanwin, no Hebrew, no Latin/ASCII letters, no leading harakat', () => {
    for (const t of all) {
      const out = conv(t);
      expect(out, t).not.toMatch(/[֐-׿]/); // Hebrew
      expect(out, t).not.toContain('ة');
      expect(out, t).not.toMatch(/[ً-ٍ]/); // tanwin
      expect(out, t).not.toMatch(/[A-Za-z_'"/+()]/);
      expect(out, t).not.toMatch(/(^|\s)[َ-ْ]/); // diacritic with no base letter
      expect(out, t).not.toMatch(/ّْ|ّْ/); // sukun+shadda clash
      expect(out.length, t).toBeGreaterThan(0);
    }
  });
});
