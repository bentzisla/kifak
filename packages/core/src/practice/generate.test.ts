import { describe, expect, it } from 'vitest';
import { Exercise as ExerciseSchema, lessonOrder } from '@app/content-schema';
import type { ArText, CourseBundle, Exercise, Gender, ItemId, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { normalizeArabic } from '../answer-match';
import { allForms, checkAnswer, correctAnswerFor, testedItems } from '../engine/answers';
import { sayHeToArAsTypeAr } from '../engine/say-he-to-ar';
import { ttsClipFor } from '../tts/ttsKey';
import {
  GENERATE_DISTRACTOR_WINDOW,
  GENERATE_MIN_DISTRACTORS,
  GENERATE_PRODUCTION_STABILITY_DAYS,
  generateItemExercise,
  pickDistractors,
} from './generate';

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const order = lessonOrder(bundle);
const allItems = Object.values(lexicon);
const allIds = new Set(allItems.map((i) => i.id));
const wordsAndChunks = allItems.filter((i) => i.kind === 'word' || i.kind === 'chunk');
const hasBlank = (i: LexiconItem) => allForms(i.text).some((f) => f.ar.includes('___'));
/** The only documented reasons for `undefined` with everything learned: a blank in the Arabic (frames/grammar are not word/chunk). */
const undefinedWhenAllLearned = (i: LexiconItem) => hasBlank(i);

const GENDERS: Gender[] = ['m', 'f'];

/**
 * Test-side copy of what a generated exercise asks of an item (open item N5): an item written as two forms "A / B" (no
 * `byGender`) is asked in its first form, with the first part of an "A / B" `he[0]`, else `he[0]`; any other item as is.
 * c.ilo (إلو / إلها) keeps both: إلو is c.alo's ألو؟ once normalized, so an answer could not be told apart; w.tayyeb (طيّب / طيّبة)
 * keeps both since u30's w.tayyeb_ok is طيّب, u30's w.saahbi (صاحبي / صاحبتي) since u07 has صاحبي, and u17's c.darast
 * (درست / درس) since u08's w.dars (a lesson) is درس. So do u17's c.inbasatt (انبسطت / انبسط), since u44's c.inbasatt_ana
 * is انبسطت, and c.allah_ysalmak (الله يسلمَك / الله يسلمِك), since u35's c.allah_ysallmak (الله يسلّمك, the reply to
 * سلّملي على) is its first form once normalized.
 */
const parts = (s: string) => s.split(' / ');
const CLASHING = new Set(['c.ilo', 'w.tayyeb', 'w.saahbi', 'c.darast', 'c.inbasatt', 'c.allah_ysalmak']);
/**
 * CC-X01: items whose two forms follow a third person, the thing described or the listener, never the learner, so they are
 * "A / B" items without byGender: a generated review asks every learner the same form with that form's own Hebrew and plays the
 * same clip (with byGender a woman was asked "הוא נפטר" and shown and played توفّت, asked "היה לו" for كان عندها, "גבוה" for طويلة).
 */
const REFERENT = [
  'c.ma_raah', 'c.ma_ija', 'c.lissa_ma_ija', 'c.kaan_byishtghil', 'c.kaan_endu', 'c.biqdar', 'c.itwaffa', 'c.allah_yir7amo', 'c.shu_shaklo',
  'w.taweel', 'w.qaseer', 'w.jdeed', 'w.adeem', 'w.ahmar', 'w.azraq', 'w.akhdar', 'w.aswad', 'w.abyad', 'w.kbeer', 'w.zghir', 'w.zaaki', 'w.helw',
  'w.3atlaan', 'w.shaghghaal', 'w.kharbaan', 'w.maqtoo3', 'c.mish_mneeh', 'c.mish_jaay',
  'w.shatir', 'w.hadi', 'w.kaslaan', 'w.latif', 'w.zameel', 'w.mudeer', 'w.jaar',
  'w.malyaan', 'w.waati', // catch-up adjectives (ADR 0023); w.raa2e3 (u28) joins when u28's catch-up ships
  // the Arabic ending is the listener's, while the Hebrew verb was the speaker's (CD-07, CC-2002)
  'c.boo3dak', 'c.ma_bisma3ak', 'c.ana_ma3ak', 'c.elbaqiyye_b7ayatak',
  // formulas the learner says to someone: the ending follows the listener, so "A / B" with "(לגבר) / (לאישה)" (D12)
  'c.ahlan_feek', 'c.keefak', 'c.keef_umoorak', 'c.salamtak', 'c.ya3teek_el3afye', 'c.allah_y3afeek',
  'c.3ala_albak', 'c.tislam_iidak', 'c.tikram', 'c.allah_yishfeek', 'c.allah_yin3im_3aleek', 'c.tisbah_3ala_kheer',
  'c.w_inta_min_ahlo', 'c.keef_sahhtak', 'c.allah_ykhalleek', 'c.elbeit_beitak', 'c.nawwart', 'c.wala_yhimmak', 'c.sharraftna',
  'c.w_inta_bkheer', 'c.allah_ybaarik_feek', 'c.3u2baal_3indak', 'c.7ayaatak_elbaaqye', 'c.brafo_3aleek', 'c.allah_y3eenak',
  'c.allah_ma3ak', 'c.3ala_keefak',
  // u33: participles (the speaker, the listener or a third person)
  'w.qaa3ed', 'w.waaqef', 'w.naayem', 'w.saa7i', 'c.lissa_naayem', 'w.faahem', 'w.3aaref', 'c.faahem_3alayy', 'w.shaayef', 'w.saame3',
  'w.mistanni', 'w.taale3', 'w.raaje3', 'w.msaafer',
  // u35: "I'll give it to you", "give it back to me", "I'll give it back to you": the ending follows the listener
  'c.ba3teek_yaah', 'c.rajji3li_yaah', 'c.barajji3lak_yaah',
  // u38: feelings and character, said of the speaker, the listener or a third person; "he / she was jealous of"; "don't
  // worry" said to a man or a woman
  'w.mitdaayi2', 'w.ghayraan', 'w.mistihi', 'w.2al2aan', 'w.fakhoor', 'w.zahqaan',
  'w.hazeen', 'w.mitwattir', 'w.masdoom', 'w.waathi2', 'w.hanoon', 'w.anaani', 'w.3aneed', 'w.sarii7', 'w.kazzaab',
  'c.ghaar_min', 'c.ma_tshiil_hamm',
  // u38 core words (2026-12-05): confused; "he / she ignored me", "encouraged me", "confused me", "treats me" (a third person)
  'w.mlakhbat', 'c.tannashni', 'c.shajja3ni', 'c.lakhbatni', 'c.bit3aamal_ma3i',
  // u39: an accountant, and who is responsible (the speaker, the listener or a third person)
  'w.muhaaseb', 'w.mas2ool',
  // u40: a fiancé(e), and who is invited; divorced, widowed, "he / she died", "he / she raised" (said of a third person)
  'w.khateeb', 'w.ma3zoom', 'w.mtallaq', 'w.armal', 'c.maat', 'c.rabba',
  // u41: "here, around" (said of a third person: كريم موجود؟)
  'w.mawjood',
  // u42: "long time no see!", said to a man or a woman (D12)
  'c.min_zamaan_ma_shuftak',
  // u42 core word (2026-12-05): basic, main (said of the thing described)
  'w.asaasi',
  // u42 core word (2026-12-14, the teacher's عايش): living, alive (the speaker, the listener or a third person)
  'w.3aayesh',
  // u46: right and normal (said of the thing described); you know what?, what can I tell you, allow me, go on, can you
  // say it again?, I couldn't keep up with you (said to a man or a woman, D12)
  'w.mazboot', 'w.tabee3i', 'c.bti3ref_shu', 'c.shu_biddi_ahkeelak', 'c.ismahli', 'c.kammil', 'c.mumkin_t3eed', 'c.ma_li7i2t_3aleik',
  // u47: the prettiest one (a masculine or a feminine thing). Its fast, strong, light and heavy are u21's catch-up
  // adjectives since the two met (w.saree3, w.awi, w.khafeef, w.taqeel, written there with byGender)
  'c.ahla_waahad',
  // u50: expired, original, official (said of a document, masculine or feminine)
  'w.mintihi', 'w.asli', 'w.rasmi',
  // u51: sunny, cloudy, warm, wet, dry (said of the weather or a thing); a tourist, a guide (a man or a woman)
  'w.mshammes', 'w.mghayyem', 'w.daafi', 'w.mablool', 'w.naashef', 'w.saayeh', 'w.murshed',
];
const twoForms = (i: LexiconItem) => !i.text.byGender && !hasBlank(i) && parts(i.text.ar).length > 1;
const askedOf = (i: LexiconItem): { text: ArText; he: string } =>
  twoForms(i) && !CLASHING.has(i.id)
    ? { text: { ar: parts(i.text.ar)[0]!, heTranslit: parts(i.text.heTranslit)[0]! }, he: parts(i.he[0]!)[0]! }
    : { text: i.text, he: i.he[0]! };

/** Test-side copies of the distinctness rules, written independently of generate.ts. */
const heNorm = (s: string) => s.replace(/[֑-ׇ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const formsCache = new Map<string, Set<string>>();
const heCache = new Map<string, Set<string>>();
const arForms = (i: LexiconItem) =>
  formsCache.get(i.id) ?? formsCache.set(i.id, new Set(allForms(i.text).map((f) => normalizeArabic(f.ar)))).get(i.id)!;
const heAll = (i: LexiconItem) => heCache.get(i.id) ?? heCache.set(i.id, new Set(i.he.map(heNorm))).get(i.id)!;
const keyCache = new Map<string, string>();
const heKey = (i: LexiconItem) => keyCache.get(i.id) ?? keyCache.set(i.id, heNorm(i.he[0]!)).get(i.id)!;
const sameMeaning = (a: LexiconItem, b: LexiconItem) => heAll(a).has(heKey(b)) || heAll(b).has(heKey(a));
const sharesArabic = (a: LexiconItem, b: LexiconItem) => [...arForms(a)].some((f) => arForms(b).has(f));
const sameClass = (a: LexiconItem, b: LexiconItem) => a.kind === b.kind && (!a.pos || !b.pos || a.pos === b.pos);

function expectChecks(ex: Exercise): void {
  expect(ExerciseSchema.safeParse(ex).success).toBe(true);
  expect(ex).not.toHaveProperty('explainHe');
  for (const g of GENDERS) {
    const ctx = { addressGender: g, lexicon };
    expect(checkAnswer(ex, correctAnswerFor(ex, ctx), ctx).verdict).toBe('correct');
  }
}

const gen = (itemId: ItemId, extra: Partial<Parameters<typeof generateItemExercise>[0]> = {}) =>
  generateItemExercise({ itemId, lexicon, learned: allIds, seed: 'seed-1', ...extra });

describe('generateItemExercise on the real course (everything learned)', () => {
  for (const stability of [1, 30]) {
    describe(`stability ${stability}`, () => {
      const results = wordsAndChunks.map((item) => ({ item, ex: gen(item.id, { stability, lessonOrder: order }) }));

      it('returns undefined only for items with a blank, and for fewer than 5% of words/chunks', () => {
        const undef = results.filter((r) => !r.ex);
        for (const r of undef) expect(undefinedWhenAllLearned(r.item), r.item.id).toBe(true);
        expect(undef.length).toBeLessThan(wordsAndChunks.length * 0.05);
        // Everything else is generated: the blank chunks are the only exclusions.
        expect(undef.length).toBe(wordsAndChunks.filter(hasBlank).length);
      });

      it('every generated exercise is valid, has no explainHe, and its authored answer checks as correct for m and f', () => {
        for (const { item, ex } of results) {
          if (!ex) continue;
          expectChecks(ex);
          // Per-item grading finds the item the exercise was made for.
          expect(testedItems(ex, lexicon), item.id).toContain(item.id);
        }
      });

      it('uses only the expected kind and recombines existing lexicon strings', () => {
        for (const { item, ex } of results) {
          if (!ex) continue;
          if (stability >= GENERATE_PRODUCTION_STABILITY_DAYS) {
            expect(ex.kind).toBe('say_he_to_ar');
          } else {
            expect(['listen_select', 'translate_select']).toContain(ex.kind);
          }
          const asked = askedOf(item);
          if (ex.kind === 'say_he_to_ar') {
            // ADR 0017 §7: only `he[0]` and `text` values are recombined; alsoAccept are other learned items with the same Hebrew.
            expect(ex.promptHe).toBe(asked.he);
            expect(ex.target).toEqual(asked.text);
            const forms = wordsAndChunks.flatMap((i) => [
              ...allForms(i.text),
              ...(twoForms(i) ? parts(i.text.ar).map((ar, k) => ({ ar, heTranslit: parts(i.text.heTranslit)[k]! })) : []),
            ]);
            for (const a of ex.alsoAccept ?? []) expect(forms).toContainEqual(a);
            expect(ex.alsoAccept ?? []).not.toContainEqual(asked.text);
          } else if (ex.kind === 'listen_select') {
            expect(ex.prompt).toBe(item.id);
            expect(ex.options).toHaveLength(4);
            expect(ex.options[ex.answer]).toBe(asked.he);
            const he0s = new Set(wordsAndChunks.map((i) => askedOf(i).he));
            for (const o of ex.options) expect(he0s.has(o)).toBe(true);
            expect(new Set(ex.options).size).toBe(4);
          } else if (ex.kind === 'translate_select') {
            expect(ex.promptHe).toBe(asked.he);
            expect(ex.options).toHaveLength(4);
            expect(ex.options[ex.answer]).toEqual(asked.text);
            const texts = wordsAndChunks.map((i) => askedOf(i).text);
            for (const o of ex.options) expect(texts).toContainEqual(o);
          }
        }
      });
    });
  }

  it('alternates listen_select and translate_select by seed for weak items', () => {
    const kinds = new Set<string>();
    for (let s = 0; s < 20; s++) kinds.add(gen('w.ismi', { stability: 1, seed: `s${s}` })!.kind);
    expect([...kinds].sort()).toEqual(['listen_select', 'translate_select']);
    const items = wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 60);
    const perItem = items.map((i) => gen(i.id, { stability: 2 })!.kind);
    expect(new Set(perItem).size).toBe(2);
  });

  it('treats an unknown stability as weak and 7 days as the production boundary', () => {
    expect(['listen_select', 'translate_select']).toContain(gen('w.ismi')!.kind);
    expect(['listen_select', 'translate_select']).toContain(gen('w.ismi', { stability: 6.99 })!.kind);
    expect(gen('w.ismi', { stability: GENERATE_PRODUCTION_STABILITY_DAYS })!.kind).toBe('say_he_to_ar');
    expect(gen('w.ismi', { stability: 365 })!.kind).toBe('say_he_to_ar');
  });

  it('asks a strong item as type_ar (the say_he_to_ar, typed) when speaking is off (ADR 0017 §7)', () => {
    for (const item of wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 80)) {
      const ex = gen(item.id, { stability: 30, skipSpeaking: true })!;
      expect(ex.kind).toBe('type_ar');
      const say = gen(item.id, { stability: 30 })!;
      if (say.kind !== 'say_he_to_ar') throw new Error('expected say_he_to_ar');
      // Exactly what the engine makes of the spoken exercise.
      expect(ex).toEqual(sayHeToArAsTypeAr(say));
      if (ex.kind === 'type_ar') {
        expect(ex.promptHe).toBe(askedOf(item).he);
        expect(ex.answers).toContain(askedOf(item).text.ar);
      }
      expectChecks(ex);
      // A weak item is a select either way.
      expect(['listen_select', 'translate_select']).toContain(gen(item.id, { stability: 1, skipSpeaking: true })!.kind);
    }
    // With say_he_to_ar not enabled by the course, a strong item falls back to typing its transliteration, speaking or not.
    expect(gen('w.ismi', { stability: 30, enabledKinds: ['type_translit'] })!.kind).toBe('type_translit');
    expect(gen('w.ismi', { stability: 30, skipSpeaking: true, enabledKinds: ['type_translit'] })!.kind).toBe('type_translit');
    // With speaking off, type_ar must be enabled too; otherwise it falls back to type_translit.
    expect(gen('w.ismi', { stability: 30, skipSpeaking: true, enabledKinds: ['say_he_to_ar', 'type_translit'] })!.kind).toBe('type_translit');
    expect(gen('w.ismi', { stability: 30, skipSpeaking: true, enabledKinds: ['say_he_to_ar', 'type_ar'] })!.kind).toBe('type_ar');
  });

  it('say_he_to_ar: he[0] with its parentheses is the prompt, learned items with the same Hebrew are also accepted (ADR 0017 §7)', () => {
    const lex: Record<string, LexiconItem> = {
      'w.a': { ...lexicon['w.ismi']!, id: 'w.a', he: ['בבקשה (בקשה מנומסת)'], text: { ar: 'لو سمحت', heTranslit: 'לוּ סַמַחְתּ' } },
      'w.b': { ...lexicon['w.ismi']!, id: 'w.b', he: ['תודה', 'בבקשה (בקשה מנומסת)'], text: { ar: 'تكرم', heTranslit: 'תִּכְּרַם' } },
      'w.c': { ...lexicon['w.ismi']!, id: 'w.c', he: ['תודה'], text: { ar: 'شكرا', heTranslit: 'שוּכְּרַן' } },
    };
    const ex = generateItemExercise({ itemId: 'w.a', lexicon: lex, learned: new Set(['w.a', 'w.b', 'w.c']), seed: 's', stability: 20 })!;
    expect(ex).toEqual({
      kind: 'say_he_to_ar',
      promptHe: 'בבקשה (בקשה מנומסת)',
      target: lex['w.a']!.text,
      alsoAccept: [lex['w.b']!.text],
    });
    // An item the learner has not learned is not an accepted answer; with none, there is no alsoAccept at all.
    const alone = generateItemExercise({ itemId: 'w.a', lexicon: lex, learned: new Set(['w.a']), seed: 's', stability: 20 })!;
    expect(alone).toEqual({ kind: 'say_he_to_ar', promptHe: 'בבקשה (בקשה מנומסת)', target: lex['w.a']!.text });
    // The other item's Arabic is a correct spoken answer.
    const ctx = { addressGender: 'm' as const, lexicon: lex };
    expect(checkAnswer(ex, { kind: 'stt', transcript: 'تكرم' }, ctx).verdict).toBe('correct');
  });

  it('recognitionOnly forces a select exercise whatever the stability', () => {
    for (const item of wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 80)) {
      const ex = gen(item.id, { stability: 90, recognitionOnly: true })!;
      expect(['listen_select', 'translate_select']).toContain(ex.kind);
    }
  });

  it('respects enabledKinds', () => {
    expect(gen('w.ismi', { stability: 1, enabledKinds: ['type_translit'] })).toBeUndefined();
    expect(gen('w.ismi', { stability: 30, enabledKinds: ['listen_select'] })).toBeUndefined();
    for (let s = 0; s < 10; s++) {
      expect(gen('w.ismi', { stability: 1, seed: `s${s}`, enabledKinds: ['translate_select'] })!.kind).toBe('translate_select');
      expect(gen('w.ismi', { stability: 1, seed: `s${s}`, enabledKinds: ['listen_select'] })!.kind).toBe('listen_select');
    }
  });

  it('is undefined for frames, grammar, chunks with a blank and unknown ids', () => {
    const frame = allItems.find((i) => i.kind === 'frame')!;
    const grammar = allItems.find((i) => i.kind === 'grammar')!;
    for (const stability of [1, 30]) {
      expect(gen(frame.id, { stability })).toBeUndefined();
      expect(gen(grammar.id, { stability })).toBeUndefined();
      expect(gen('c.ma_biddi', { stability })).toBeUndefined();
      expect(gen('w.does_not_exist', { stability })).toBeUndefined();
    }
  });

  it('handles gendered chunks: both forms accepted when saying it, variants accepted when typing, byGender kept in the options', () => {
    const gendered = wordsAndChunks.filter((i) => i.text.byGender && !hasBlank(i));
    expect(gendered.length).toBeGreaterThan(20);
    for (const item of gendered) {
      // An item with gender forms is said in either form: the bare Hebrew does not say whom the learner addresses.
      const saying = gen(item.id, { stability: 30 })!;
      if (saying.kind !== 'say_he_to_ar') throw new Error('expected say_he_to_ar');
      expect(saying.target).toEqual(item.text);
      for (const g of GENDERS) {
        const ctx = { addressGender: g, lexicon };
        for (const other of GENDERS) {
          const form = item.text.byGender![other]!.ar;
          expect(checkAnswer(saying, { kind: 'stt', transcript: form }, ctx).verdict, `${item.id} ${g} says ${other}`).toBe('correct');
        }
      }
      const typing = gen(item.id, { stability: 30, skipSpeaking: true })!;
      if (typing.kind !== 'type_ar') throw new Error('expected type_ar');
      // Typing the Arabic of the learner's own gender, or just one gender's transliteration, is correct.
      for (const g of GENDERS) {
        const ctx = { addressGender: g, lexicon };
        const own = item.text.byGender![g]!;
        expect(checkAnswer(typing, { kind: 'typed', mode: 'ar', text: own.ar }, ctx).verdict, `${item.id} ${g} types ar`).toBe('correct');
        expect(checkAnswer(typing, { kind: 'typed', mode: 'translit', text: own.heTranslit }, ctx).verdict, `${item.id} ${g} types translit`).toBe('correct');
      }
      const select = gen(item.id, { stability: 1, recognitionOnly: true, seed: 'g' });
      if (select?.kind === 'translate_select') expect(select.options[select.answer]!.byGender).toEqual(item.text.byGender);
    }
  });
});

describe('byGender only for the learner or the addressee (CC-X01, CD-01, CD-02, CD-07, CC-2002)', () => {
  it('asks every learner the same form with its own Hebrew, plays the same clip and accepts that form for both', () => {
    for (const id of REFERENT) {
      const item = lexicon[id]!;
      expect(item, id).toBeDefined();
      expect(ttsClipFor(item.text, 'f').key, `${id}: same clip for both learners`).toBe(ttsClipFor(item.text, 'm').key);
      const say = gen(id, { stability: 30 })!;
      if (say.kind !== 'say_he_to_ar') throw new Error(`${id}: expected say_he_to_ar`);
      const first = parts(item.text.ar)[0]!;
      expect(say.target.byGender, id).toBeUndefined();
      expect(say.target.ar, id).toBe(first);
      expect(say.promptHe, id).toBe(parts(item.he[0]!)[0]);
      const typed = gen(id, { stability: 30, skipSpeaking: true })!;
      for (const g of GENDERS) {
        const ctx = { addressGender: g, lexicon };
        expect(correctAnswerFor(say, ctx), `${id} ${g}`).toEqual({ kind: 'stt', transcript: first });
        expect(checkAnswer(typed, { kind: 'typed', mode: 'ar', text: first }, ctx).verdict, `${id} ${g} types the asked form`).toBe('correct');
      }
    }
  });
});

describe('items written as two forms "A / B" (open item N5)', () => {
  const items = wordsAndChunks.filter((i) => twoForms(i) && !CLASHING.has(i.id));
  const stt = (ex: Exercise, transcript: string) => checkAnswer(ex, { kind: 'stt', transcript }, { addressGender: 'm', lexicon }).verdict;

  it('are the chunks of u08, u14, u16-u18, the m/f words of u30, u33, u35, u38, u39 and u40, the formulas said to a listener (D12), and the catch-up items of u14-u26 (ADR 0023)', () => {
    expect(wordsAndChunks.filter(twoForms).map((i) => i.id).sort()).toEqual(
      [
        'c.3aleeh', 'c.3ind_doktor', 'c.darast', 'c.fataht', 'c.fiha', 'c.haka', 'c.ilo', 'c.li3ibt', 'c.ma_booja3ni', 'c.meen_hada', 'c.nimt', 'c.sabht', 'c.shribt', 'c.shu_hada', 'c.smi3t', 'c.surt', 'c.bijannin', 'w.mumtaaz', 'w.miskeen', 'w.saahbi', 'w.majnoon',
        // catch-up lessons: adjectives m / f, the verbs "I / he" (or "I / she, you"), a singular / plural
        'w.ndeef', 'w.wisekh', 'w.maftooh', 'w.msakkar', 'c.bidhak', 'c.babki', 'c.bkhaaf', 'c.inbasatt', 'c.tmashsheet', 'c.tarakt', 'c.inwaladt', 'c.3isht', 'c.ballasht', 'c.kammalt', 'w.dayf', 'c.3azamt',
        // CC-X01: a third person, the thing described or the listener, written as "A / B" instead of byGender
        ...REFERENT,
        // two forms, but one is another item's Arabic, so they keep the whole text (c.inbasatt is in the catch-up list above)
        'w.tayyeb', 'c.allah_ysalmak',
      ].filter((id) => lexicon[id]).sort(),
    );
  });

  it('a form that is another item\'s Arabic keeps the whole text: إلو / إلها (إلو is ألو؟ once normalized)', () => {
    const ex = gen('c.ilo', { stability: 30 })!;
    expect(ex).toEqual({ kind: 'say_he_to_ar', promptHe: 'שלו', target: lexicon['c.ilo']!.text });
    expect(testedItems(ex, lexicon)).toEqual(['c.ilo']);
    expect(stt(ex, 'إلو')).toBe('correct');
    // An authored ألو؟ still credits only c.alo.
    expect(testedItems({ kind: 'speak', target: lexicon['c.alo']!.text }, lexicon)).toEqual(['c.alo']);
  });

  it('say_he_to_ar asks for the first form with its own Hebrew, credits the item and keeps the item clip', () => {
    for (const item of items) {
      const ex = gen(item.id, { stability: 30 })!;
      if (ex.kind !== 'say_he_to_ar') throw new Error('expected say_he_to_ar');
      const [first, second] = parts(item.text.ar);
      expect(ex.promptHe, item.id).not.toContain(' / ');
      expect(ex.target.ar, item.id).toBe(first);
      expect(testedItems(ex, lexicon), item.id).toEqual([item.id]);
      // The clip says only the first form, so the target plays the clip the item already has.
      for (const g of GENDERS) expect(ttsClipFor(ex.target, g).key, item.id).toBe(ttsClipFor(item.text, g).key);
      expect(stt(ex, first!), item.id).toBe('correct');
      // The second form has another meaning ("הוא נהיה", "עליה"): only the item's `acceptedVariants` make it right. Typed, so the
      // check is exact (speech scoring is fuzzy: درس can pass for درست, عليها for عليه).
      expect([ex.target, ...(ex.alsoAccept ?? [])].map((t) => t.ar), item.id).not.toContain(second);
      // A form that differs only in harakat (بوعدك / بوعدكِ: the listener's gender) is the same answer once typed or heard.
      const lenient = (item.acceptedVariants ?? []).includes(second!) || normalizeArabic(second!) === normalizeArabic(first!);
      const typed = gen(item.id, { stability: 30, skipSpeaking: true })!;
      const ctx = { addressGender: 'm' as const, lexicon };
      expect(checkAnswer(typed, { kind: 'typed', mode: 'ar', text: first! }, ctx).verdict, item.id).toBe('correct');
      // (One letter off is "almost" by the typo rule: عند الدكتورة for عند الدكتور.)
      const verdict = checkAnswer(typed, { kind: 'typed', mode: 'ar', text: second! }, ctx).verdict;
      if (lenient) expect(verdict, item.id).toBe('correct');
      else expect(['wrong', 'almost'], item.id).toContain(verdict);
      if (lenient) expect(stt(ex, second!), item.id).toBe('correct');
    }
    // Ben, 2026-10-21 (N5): the generic "מה זה?", "מי זה?", "לא כואב לי" accept the feminine form too; "עליו", "בתוכה",
    // "אצל הרופא" and the u17-u18 verbs do not.
    expect(items.filter((i) => (i.acceptedVariants ?? []).includes(parts(i.text.ar)[1]!)).map((i) => i.id).sort()).toEqual([
      'c.ma_booja3ni',
      'c.meen_hada',
      'c.shu_hada',
      'c.w_inta_bkheer', // its acceptedVariants already held the feminine reply (D12)
    ]);
    const surt = gen('c.surt', { stability: 30 })!;
    expect(surt).toMatchObject({ promptHe: 'נהייתי', target: { ar: 'صرت', heTranslit: 'צִרְת' } });
    const hurts = gen('c.ma_booja3ni', { stability: 30 })!;
    expect(hurts).toMatchObject({ promptHe: 'לא כואב לי', target: { ar: 'ما بوجعني' } });
    expect(stt(gen('c.3aleeh', { stability: 30 })!, 'عليه')).toBe('correct');
  });

  it('an authored answer that is one form of such a chunk takes its acceptedVariants (u08: "מה זה?" → شو هاد؟ or شو هاي؟)', () => {
    const ctx = { addressGender: 'f' as const, lexicon };
    const say: Exercise = { kind: 'say_he_to_ar', promptHe: 'מה זה?', target: { ar: 'شو هاد؟', heTranslit: 'שוּ הַאד?' } };
    expect(checkAnswer(say, { kind: 'stt', transcript: 'شو هاي' }, ctx).verdict).toBe('correct');
    const typed = sayHeToArAsTypeAr(say);
    expect(checkAnswer(typed, { kind: 'typed', mode: 'ar', text: 'شو هاي؟' }, ctx).verdict).toBe('correct');
    expect(checkAnswer(typed, { kind: 'typed', mode: 'translit', text: 'שוּ הַאד?' }, ctx).verdict).toBe('correct');
  });

  it('every other generated kind shows one form and its Hebrew', () => {
    for (const item of items) {
      const typed = gen(item.id, { stability: 30, skipSpeaking: true })!;
      if (typed.kind !== 'type_ar') throw new Error('expected type_ar');
      expect(typed.promptHe).not.toContain(' / ');
      for (const a of typed.answers) expect(a).not.toContain(' / ');
      const translit = gen(item.id, { stability: 30, enabledKinds: ['type_translit'] })!;
      expect(translit).toMatchObject({ kind: 'type_translit', prompt: askedOf(item).text, answers: [askedOf(item).text.heTranslit] });
      for (let s = 0; s < 6; s++) {
        const ex = gen(item.id, { stability: 1, seed: `s${s}`, lessonOrder: order })!;
        if (ex.kind === 'listen_select') expect(ex.options[ex.answer]).toBe(askedOf(item).he);
        else if (ex.kind === 'translate_select') {
          expect(ex.promptHe).toBe(askedOf(item).he);
          // (a gendered option is shown in the learner's form, so only a plain one is checked)
          // (and an item that keeps its whole text, CLASHING, is shown whole as a distractor too)
          const whole = new Set([...CLASHING].map((id) => lexicon[id]?.text.ar));
          for (const o of ex.options) if (!o.byGender && !whole.has(o.ar)) expect(o.ar).not.toContain(' / ');
        } else throw new Error(`unexpected ${ex.kind}`);
        expect(testedItems(ex, lexicon), item.id).toContain(item.id);
        expectChecks(ex);
      }
    }
  });
});

describe('distractors', () => {
  const learnedUpTo = (lessonIndex: number) =>
    new Set(allItems.filter((i) => order.indexOf(i.introducedIn) <= lessonIndex).map((i) => i.id));
  const learnedSets: Record<string, ReadonlySet<ItemId>> = {
    all: allIds,
    'first 4 lessons': learnedUpTo(3),
    'first 12 lessons': learnedUpTo(11),
    'half of the course': learnedUpTo(Math.floor(order.length / 2)),
  };

  for (const [name, learned] of Object.entries(learnedSets)) {
    it(`obey the rules for every item (${name})`, () => {
      let checked = 0;
      for (const target of wordsAndChunks.filter((i) => !hasBlank(i))) {
        const ids = pickDistractors({ itemId: target.id, lexicon, learned, seed: 'd1', lessonOrder: order });
        expect(ids.length).toBeLessThanOrEqual(3);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
          const d = lexicon[id]!;
          expect(learned.has(id), `${target.id} -> ${id} learned`).toBe(true);
          expect(['word', 'chunk']).toContain(d.kind);
          expect(hasBlank(d)).toBe(false);
          expect(id).not.toBe(target.id);
          expect(sameMeaning(target, d), `${target.id} vs ${id} meaning`).toBe(false);
          expect(sharesArabic(target, d), `${target.id} vs ${id} arabic`).toBe(false);
        }
        // Also distinct from each other.
        for (let a = 0; a < ids.length; a++) {
          for (let b = a + 1; b < ids.length; b++) {
            expect(sameMeaning(lexicon[ids[a]!]!, lexicon[ids[b]!]!)).toBe(false);
            expect(sharesArabic(lexicon[ids[a]!]!, lexicon[ids[b]!]!)).toBe(false);
          }
        }
        // Same kind (and pos) whenever enough of those exist; otherwise every one of them is used and the rest is filled in.
        const pool = [...learned]
          .map((id) => lexicon[id]!)
          .filter((d) => d.id !== target.id && ['word', 'chunk'].includes(d.kind) && !hasBlank(d) && !sameMeaning(target, d) && !sharesArabic(target, d));
        const same = pool.filter((d) => sameClass(target, d));
        const distinctSame: LexiconItem[] = [];
        for (const d of same) if (distinctSame.every((k) => !sameMeaning(k, d) && !sharesArabic(k, d))) distinctSame.push(d);
        if (distinctSame.length >= 3) {
          for (const id of ids) expect(sameClass(target, lexicon[id]!), `${target.id} -> ${id} class`).toBe(true);
        } else {
          for (const d of distinctSame) expect(ids, `${target.id} keeps ${d.id}`).toContain(d.id);
        }
        // Recognition is generated exactly when there are enough distractors.
        const ex = generateItemExercise({ itemId: target.id, lexicon, learned, seed: 'd1', stability: 1, lessonOrder: order });
        expect(ex !== undefined).toBe(ids.length >= GENERATE_MIN_DISTRACTORS);
        if (ex) expectChecks(ex);
        checked++;
      }
      expect(checked).toBeGreaterThan(300);
    });
  }

  it('prefers items introduced near the target, but varies across seeds', () => {
    const learned = allIds;
    const posOf = (i: LexiconItem) => order.indexOf(i.introducedIn);
    let varied = 0;
    for (const target of wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 120)) {
      const near = [...learned]
        .map((id) => lexicon[id]!)
        .filter((d) => d.id !== target.id && ['word', 'chunk'].includes(d.kind) && !hasBlank(d) && sameClass(target, d) && !sameMeaning(target, d) && !sharesArabic(target, d))
        .sort((a, b) => Math.abs(posOf(a) - posOf(target)) - Math.abs(posOf(b) - posOf(target)));
      // The window is taken after dropping clashing candidates, so allow it some slack beyond the plain nearest 9.
      const limit = Math.abs(posOf(near[Math.min(near.length, GENERATE_DISTRACTOR_WINDOW + 4) - 1]!) - posOf(target));
      const seen = new Set<string>();
      for (let s = 0; s < 6; s++) {
        const ids = pickDistractors({ itemId: target.id, lexicon, learned, seed: `n${s}`, lessonOrder: order });
        for (const id of ids) {
          expect(Math.abs(posOf(lexicon[id]!) - posOf(target)), `${target.id} -> ${id}`).toBeLessThanOrEqual(limit);
        }
        seen.add(ids.join(','));
      }
      if (seen.size > 1) varied++;
    }
    expect(varied).toBeGreaterThan(40);
  });

  it('falls back to lexicon order without a lessonOrder', () => {
    const target = lexicon['w.ismi']!;
    const idx = (id: string) => allItems.findIndex((i) => i.id === id);
    const ids = pickDistractors({ itemId: target.id, lexicon, learned: allIds, seed: 'x' });
    expect(ids).toHaveLength(3);
    // Lexicon neighbours: all within a few dozen places (the lexicon has ~450 items).
    for (const id of ids) expect(Math.abs(idx(id) - idx(target.id))).toBeLessThan(60);
  });

  it('falls back to any learned word/chunk when too few share the kind, and stops below 2', () => {
    // A controlled lexicon (independent of the course size): one chunk and plenty of words, so nothing else shares its kind.
    const lone = wordsAndChunks.find((i) => i.kind === 'chunk' && !hasBlank(i))!;
    const words = wordsAndChunks.filter((i) => i.kind === 'word' && !hasBlank(i) && !sameMeaning(lone, i) && !sharesArabic(lone, i)).slice(0, 30);
    const small: Record<string, LexiconItem> = Object.fromEntries([lone, ...words].map((i) => [i.id, i]));
    const ids = pickDistractors({ itemId: lone.id, lexicon: small, learned: new Set(Object.keys(small)), seed: 'f', lessonOrder: order });
    expect(ids).toHaveLength(3);
    for (const id of ids) expect(sameClass(lone, small[id]!)).toBe(false);

    const others = wordsAndChunks.filter((i) => i.id !== 'w.ismi' && !hasBlank(i));
    const base = (n: number) => new Set(['w.ismi', ...others.slice(0, n).map((i) => i.id)]);
    expect(pickDistractors({ itemId: 'w.ismi', lexicon, learned: base(0), seed: 'f' })).toEqual([]);
    expect(generateItemExercise({ itemId: 'w.ismi', lexicon, learned: base(1), seed: 'f', stability: 1 })).toBeUndefined();
    // With two, a three-option exercise is generated; it is still valid.
    const three = generateItemExercise({ itemId: 'w.ismi', lexicon, learned: base(2), seed: 'f', stability: 1 })!;
    expect((three as { options: unknown[] }).options).toHaveLength(3);
    expectChecks(three);
    // Production needs no distractors.
    const typing = generateItemExercise({ itemId: 'w.ismi', lexicon, learned: new Set(), seed: 'f', stability: 30 })!;
    expect(typing.kind).toBe('say_he_to_ar');
    expectChecks(typing);
  });

  it('never uses a distractor that has the same meaning (the duplicate "ברוך השם" chunks)', () => {
    const a = lexicon['c.mashallah']!;
    const b = lexicon['c.alhamdulillah']!;
    expect(a.he[0]).toBe(b.he[0]);
    for (let s = 0; s < 20; s++) {
      expect(pickDistractors({ itemId: a.id, lexicon, learned: allIds, seed: `s${s}`, lessonOrder: order })).not.toContain(b.id);
      expect(pickDistractors({ itemId: b.id, lexicon, learned: allIds, seed: `s${s}`, lessonOrder: order })).not.toContain(a.id);
    }
  });
});

describe('determinism', () => {
  it('is the same for the same input and does not modify it', () => {
    const learned = new Set(allIds);
    const snapshot = JSON.stringify(lexicon['c.shu_ismak']);
    for (const item of wordsAndChunks) {
      for (const stability of [1, 30]) {
        const input = { itemId: item.id, lexicon, learned, seed: 'det', stability, lessonOrder: order };
        expect(generateItemExercise(input)).toEqual(generateItemExercise({ ...input, lessonOrder: [...order] }));
      }
    }
    expect(JSON.stringify(lexicon['c.shu_ismak'])).toBe(snapshot);
    expect(learned.size).toBe(allIds.size);
  });

  it('does not depend on the order the learned set was built in', () => {
    const forward = new Set(allItems.map((i) => i.id));
    const backward = new Set([...allItems].reverse().map((i) => i.id));
    for (const item of wordsAndChunks.slice(0, 100)) {
      const a = generateItemExercise({ itemId: item.id, lexicon, learned: forward, seed: 'o', stability: 1, lessonOrder: order });
      const b = generateItemExercise({ itemId: item.id, lexicon, learned: backward, seed: 'o', stability: 1, lessonOrder: order });
      expect(b).toEqual(a);
    }
  });

  it('changes with the seed (options or order)', () => {
    let different = 0;
    for (const item of wordsAndChunks.slice(0, 80)) {
      const a = gen(item.id, { stability: 1, seed: 'one', lessonOrder: order });
      const b = gen(item.id, { stability: 1, seed: 'two', lessonOrder: order });
      if (JSON.stringify(a) !== JSON.stringify(b)) different++;
    }
    expect(different).toBeGreaterThan(40);
  });

  it('puts the right answer at every position across seeds', () => {
    const positions = new Set<number>();
    for (let s = 0; s < 40; s++) {
      const ex = gen('w.ismi', { stability: 1, seed: `p${s}`, recognitionOnly: true })!;
      positions.add((ex as { answer: number }).answer);
    }
    expect([...positions].sort()).toEqual([0, 1, 2, 3]);
  });
});
