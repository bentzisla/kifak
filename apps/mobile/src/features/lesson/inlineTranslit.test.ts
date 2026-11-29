import type { ArText, CourseBundle } from '@app/content-schema';
import { resolveGender, splitRich } from '@app/core';
import { describe, expect, it } from 'vitest';

import course from '../../../../../generated/content/course.json';
import { lexicon } from '@/data/content';

import { arTextsOf, inlineTranslit, translitFollows, wordTranslits } from './inlineTranslit';

const bundle = course as unknown as CourseBundle;
const words = (s: string) => s.split(/\s+/).filter(Boolean);

/** Every Arabic tile bank of the course: tile_build, a dialogue line's tiles, a story's build check. */
function tileBanks(): { text: ArText; distractors: string[]; where: string }[] {
  const out: { text: ArText; distractors: string[]; where: string }[] = [];
  const walk = (o: unknown, where: string): void => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach((x) => walk(x, where));
    const r = o as Record<string, any>;
    if (r.kind === 'tile_build') out.push({ text: r.answer, distractors: r.distractors ?? [], where });
    else if (Array.isArray(r.distractors) && r.text?.ar) out.push({ text: r.text, distractors: r.distractors, where });
    if (r.check?.kind === 'build' && r.text?.ar) out.push({ text: r.text, distractors: r.check.distractors ?? [], where });
    for (const v of Object.values(r)) walk(v, typeof r.id === 'string' ? r.id : where);
  };
  walk(bundle.units, '');
  return out;
}

describe('wordTranslits: every Arabic tile has a transliteration', () => {
  it('الحمد and لله, cut out of the one-word «אִלְחַמְדִלְלַה», each get one (Ben 2026-11-03, u01.l3)', () => {
    const text = { ar: 'منيح، الحمد لله', heTranslit: 'מְנִיח, אִלְחַמְדִלְלַה' };
    const m = wordTranslits(text, 'm', ['مسا'], lexicon);
    expect(m.get('منيح،')).toBeTruthy();
    expect(m.get('الحمد')).toBeTruthy();
    expect(m.get('لله')).toBeTruthy();
    expect(m.get('مسا')).toBeTruthy();
  });

  it('the sentence transliteration still wins when it lines up', () => {
    const m = wordTranslits({ ar: 'صباح الخير', heTranslit: 'צַבַּאח אִלְח׳ֵיר' }, 'm', [], lexicon);
    expect(m.get('صباح')).toBe('צַבַּאח');
    expect(m.get('الخير')).toBe('אִלְח׳ֵיר');
  });

  it('holds for every tile of the course, both genders', () => {
    const banks = tileBanks();
    expect(banks.length).toBeGreaterThan(300);
    const missing: string[] = [];
    for (const b of banks) {
      for (const g of ['m', 'f'] as const) {
        const t = resolveGender(b.text, g);
        const m = wordTranslits(t, g, b.distractors, lexicon);
        for (const w of [...words(t.ar), ...b.distractors]) if (!m.get(w)) missing.push(`${b.where}: ${w}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

describe('inlineTranslit: Arabic quoted in an explanation', () => {
  it('منيح / منيحة in the u01 note get their lexicon transliteration', () => {
    expect(inlineTranslit('منيح', 'm', lexicon)).toBe('מְנִיח');
    expect(inlineTranslit('منيحة', 'm', lexicon)).toBe('מְנִיחַה');
  });

  it("the exercise's own text wins over the rules, and a part of it lines up word for word", () => {
    const ctx = [{ ar: 'كيفِك سميرة؟', heTranslit: 'כִּיפִכּ סַמִירַה?' }];
    expect(inlineTranslit('كيفِك سميرة؟', 'm', lexicon, ctx)).toBe('כִּיפִכּ סַמִירַה');
    expect(inlineTranslit('سميرة', 'm', lexicon, ctx)).toBe('סַמִירַה');
  });

  it('falls back to the rules for a word nobody transliterated', () => {
    expect(inlineTranslit('يا سميرة', 'm', lexicon)).toMatch(/סמירה/);
  });

  it('gives nothing for a lone letter or a written-out suffix', () => {
    expect(inlineTranslit('ق', 'm', lexicon)).toBeUndefined();
    expect(inlineTranslit('ـِك', 'm', lexicon)).toBeUndefined();
  });

  it('every {ar:…} word in the course notes and tips has one, or is a letter or suffix', () => {
    const missing: string[] = [];
    const walk = (o: unknown): void => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) return o.forEach(walk);
      const r = o as Record<string, unknown>;
      for (const k of ['explainHe', 'bodyHe']) {
        if (typeof r[k] !== 'string') continue;
        const ctx = arTextsOf(r);
        for (const p of splitRich(r[k] as string)) {
          if (p.type !== 'ar') continue;
          const letters = p.text.match(/[ء-ي]/g)?.length ?? 0;
          if (letters >= 2 && !p.text.includes('ـ') && !inlineTranslit(p.text, 'm', lexicon, ctx)) missing.push(p.text);
        }
      }
      Object.values(r).forEach(walk);
    };
    walk(bundle.units);
    expect(missing).toEqual([]);
  });
});

describe('inlineTranslit reads a run as the course does (Ben\'s review 2026-11-28)', () => {
  const nfc = (s: string | undefined) => s?.normalize('NFC');

  it('one form of an item written as two, not both: «נְצ\'ִיפֶה», not «נְצ\'ִיף / נְצ\'ִיפֶה»', () => {
    expect(nfc(inlineTranslit('الطاولة نضيفة', 'm', lexicon))).toBe(nfc("אִטַּאוְלֶה נְצ'ִיפֶה"));
    expect(inlineTranslit('فيه', 'm', lexicon)).toBe('פִיה');
  });

  it("a chunk across words, with the run's own comma and not the source's question mark", () => {
    expect(inlineTranslit('لو سمحت، في حمّام؟', 'm', lexicon)).toBe('לַו סַמַחְתּ, פִי חַמַּאם');
    expect(inlineTranslit('ليش بتحكي معي عربيّ؟', 'm', lexicon)).toBe('לֵיש בְּתִחְכִּי מַעִי עַרַבִּי');
  });

  it('ال before a word the lexicon knows: אִלְ, or the sun letter doubled', () => {
    expect(nfc(inlineTranslit('البنك', 'm', lexicon))).toBe(nfc('אִלְבַּנְכּ'));
    expect(nfc(inlineTranslit('السوق', 'm', lexicon))).toBe(nfc('אִסּוּא'));
  });

  it('a run with its vowels written reads as the example written the same: بحكيكِ is the f form, not the first form', () => {
    const examples = [{ ar: 'بحكيك بعدين. / بحكيكِ بعدين.', heTranslit: 'בַּחְכִּיכּ בַּעְדֵין. / בַּחְכִּיכִּ בַּעְדֵין.' }];
    expect(inlineTranslit('بحكيكِ', 'm', lexicon, examples)).toBe('בַּחְכִּיכִּ');
    expect(inlineTranslit('بحكيك', 'f', lexicon, examples)).toBe('בַּחְכִּיכּ');
  });

  it('a short vowel written on one word and not on the other makes two forms: «לגבר היינו אומרים اسمَك» is אִסְמַכּ', () => {
    // u02.l1: the exercise's own text is the f form, and the explanation quotes the m one.
    expect(inlineTranslit('اسمَك', 'f', lexicon, [{ ar: 'شو اسمِك؟', heTranslit: 'שוּ אִסְמִכּ?' }])).toBe('אִסְמַכּ');
    // u29 grammar tip: «لو سمحت», with no vowel, is the m form, not the f example's «لو سمحتِ».
    const f = [{ ar: 'لو سمحتِ، ممكن تسكّري الشبّاك؟', heTranslit: 'לַו סַמַחְתִּי, מֻמְכִּן תְסַכְּרִי אִשֻּׁבַּאכּ?' }];
    expect(inlineTranslit('لو سمحت، ممكن تسكّر؟', 'm', lexicon, f)).toBe('לַו סַמַחְתּ, מֻמְכִּן תְסַכֵּר');
    // u31.l5: and the other way round, وصلكِ is not the وصلك of the m example.
    const m = [{ ar: 'وصلك الإيميل؟ آه، وصلني.', heTranslit: 'וִצְלַכּ אִלְאִימֵיל? אַהּ, וִצִלְנִי.' }];
    expect(inlineTranslit('وصلكِ الإيميل؟', 'm', lexicon, m)).toBe('וִצְלִכּ אִלְאִימֵיל');
  });

  it("a homograph reads as the card's own text has it: سكّر الباب is close the door, not sugar", () => {
    const examples = [{ ar: 'سكّر / سكّري', heTranslit: 'סַכֵּר / סַכְּרִי' }];
    expect(inlineTranslit('سكّر الباب', 'm', lexicon, examples)).toBe('סַכֵּר אִלְבַּאבּ');
    expect(inlineTranslit('ما بدّي سكّر', 'm', lexicon)).toBe('מַא בִּדִּי סֻכַּר');
  });

  it('no explanation of the course shows two forms beside one form, or punctuation inside a word', () => {
    const bad: string[] = [];
    const walk = (o: unknown): void => {
      if (!o || typeof o !== 'object') return;
      if (Array.isArray(o)) return o.forEach(walk);
      const r = o as Record<string, any>;
      for (const k of ['explainHe', 'bodyHe']) {
        if (typeof r[k] !== 'string') continue;
        const ctx = k === 'explainHe' ? arTextsOf(r) : arTextsOf(r.examples ?? []);
        for (const p of splitRich(r[k] as string)) {
          if (p.type !== 'ar') continue;
          for (const g of ['m', 'f'] as const) {
            const tr = inlineTranslit(p.text, g, lexicon, ctx) ?? '';
            const twoForms = tr.includes(' / ') && !p.text.includes('/');
            const strayMark = /[،؟]/.test(tr) || (/\?\s*\S/.test(tr) && !/[؟?]\s*\S/.test(p.text));
            if (twoForms || strayMark) bad.push(`${p.text} => ${tr}`);
          }
        }
      }
      Object.values(r).forEach(walk);
    };
    walk(bundle.units);
    expect(bad).toEqual([]);
  });
});

describe('translitFollows: a transliteration the copy already gives is not added again', () => {
  const at = (line: string) => translitFollows(splitRich(line), splitRich(line).findIndex((p) => p.type === 'ar'));

  it('a pointed bracket right after the run transliterates it, a stressed part included', () => {
    expect(at('כמו {ar:بيتي} (בֵּיתִי) = הבית שלי')).toBe(true);
    expect(at('{ar:عندي برد} (עִנְדִי בַּרְד, יש לי צינון)')).toBe(true);
    expect(at('{ar:رايح} (רַא{b:יֵ}ח), עם י')).toBe(true);
    expect(at('{ar:انكسر} ({b:אִנְ}כַּסַר) = נשבר')).toBe(true);
  });

  it('a sentence with a comma keeps its comma in the transliteration', () => {
    expect(at('{ar:لو بعرف، كان قلتلّك} (לַו בַּעְרֵף, כַּאן אֻלְתִלַּכּ) = לו ידעתי, הייתי אומר לך')).toBe(true);
    expect(at('{ar:لو بعرف، كان قلتلّك} (לַו בַּעְרֵף) = לו ידעתי')).toBe(false);
    expect(at('{ar:لا، شكرًا} (לא, תודה)')).toBe(false);
  });

  it('a reading card writes it right after the run, with no bracket: every word pointed', () => {
    expect(at('ב-{ar:باب} בַּאבּ, ה-{ar:ب} האחרונה')).toBe(true);
    expect(at('{ar:حال} חַאל (מצב)')).toBe(true);
    expect(at('נסו לזהות כל אות ב-{ar:توت} תוּת: {ar:ت}')).toBe(true);
    expect(at('{ar:قال} היא "אַאל"')).toBe(false);
    expect(at('{ar:بيتي} בבית')).toBe(false);
    expect(at('{ar:وإنتَ بخير} אִנְתֶה')).toBe(false);
  });

  it('a meaning, a bracket further on, or one pointed word of a longer run does not', () => {
    expect(at('{ar:الأحد} (ראשון)')).toBe(false);
    expect(at('{ar:بيتي} = הבית שלי (בֵּיתִי)')).toBe(false);
    expect(at('{ar:وإنتَ بخير} (אִנְתֶה)')).toBe(false);
    expect(at('{ar:بيتي}{ar:كتير} (כְּתִיר)')).toBe(false);
    expect(at('סוף: {ar:بيتي}')).toBe(false);
  });
});

describe('arTextsOf', () => {
  it('collects the texts of an exercise with their gender variants', () => {
    const ex = { kind: 'x', target: { ar: 'a', heTranslit: 'א', byGender: { m: { ar: 'b', heTranslit: 'ב' }, f: { ar: 'c', heTranslit: 'ג' } } } };
    expect(arTextsOf(ex).map((t) => t.ar)).toEqual(['a', 'b', 'c']);
  });
});
