import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Gender, Lesson } from '@app/content-schema';
import course from '../../../generated/content/course.json';
import { checkAnswer, sayHeToArAsTypeAr, sayLineExercise, testedItems, type AnswerContext } from './engine';

/**
 * Audit of 2026-10-25 (CA-02, CB-06, CB-21, CD-04, CD-08, CD-09, QA-03, QA-04, D17): correct Arabic the course used to
 * mark wrong, now accepted through content (`alsoAccept`, `acceptedVariants`, `expected`); and CX-05: every new item
 * of a lesson is tested by a graded exercise of its unit. Runs on the real compiled course.
 */
const bundle = course as unknown as CourseBundle;
const lessons = new Map<string, Lesson>(bundle.units.flatMap((u) => u.lessonsData.map((l) => [l.id, l] as const)));
const ctx = (g: Gender): AnswerContext => ({ addressGender: g, lexicon: bundle.lexicon });
const GENDERS: Gender[] = ['m', 'f'];

/** The exercise `lessonId` #index (0-based), checked to be of `kind`. */
function ex<K extends Exercise['kind']>(lessonId: string, index: number, kind: K): Extract<Exercise, { kind: K }> {
  const e = lessons.get(lessonId)?.exercises[index];
  if (!e || e.kind !== kind) throw new Error(`${lessonId}#${index} is ${e?.kind}, not ${kind}`);
  return e as Extract<Exercise, { kind: K }>;
}
/** The say_he_to_ar of a dialogue `say` line (ADR 0021): the one whose text matches `ar`. */
function sayLine(lessonId: string, index: number, ar: string) {
  const line = ex(lessonId, index, 'dialogue').lines.find((l) => l.userTask === 'say' && l.text.ar === ar);
  if (!line) throw new Error(`no say line "${ar}" in ${lessonId}#${index}`);
  return sayLineExercise(line);
}
const tiles = (s: string) => ({ kind: 'tiles' as const, tiles: s.split(/\s+/) });
const said = (s: string) => ({ kind: 'stt' as const, transcript: s });
const typedAr = (s: string) => ({ kind: 'typed' as const, text: s, mode: 'ar' as const });

describe('natural answers the course accepts (audit 2026-10-25)', () => {
  for (const g of GENDERS) {
    it(`tiles: a fronted time adverb or vocative (CA-02, QA-03) (${g})`, () => {
      expect(checkAnswer(ex('u08.l3', 5, 'tile_build'), tiles('هلّق بدّي قهوة'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u03.l2', 13, 'tile_build'), tiles('يا كريم، بدّك سكّر؟'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u11.l4', 11, 'tile_build'), tiles('بكرا رح أجي'), ctx(g)).verdict).toBe('correct');
      // Still one answer: a wrong word stays wrong.
      expect(checkAnswer(ex('u08.l3', 5, 'tile_build'), tiles('هلّق بدّي شاي'), ctx(g)).verdict).toBe('wrong');
    });

    it(`recall: the word the lesson just taught, بـ for في, other words for phone and fever (CB-06, CB-21) (${g})`, () => {
      expect(checkAnswer(ex('u14.l4', 18, 'say_he_to_ar'), said('عندي اجتماع يوم الخميس'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u12.l3', 14, 'say_he_to_ar'), said('بشتغل بشركة بحيفا'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u15.l3', 16, 'say_he_to_ar'), said('عندها تلفون'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u04.l4', 10, 'type_ar'), typedAr('سميرة عندها موبايل'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u24.l3', 13, 'say_he_to_ar'), said('رحت عند الدكتور لأنّو عندي حرارة'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u15.l3', 15, 'say_he_to_ar'), said('بحكي معك بعدين'), ctx(g)).verdict).toBe('correct');
    });

    it(`dialogue say lines: the obvious Arabic for the hint (CD-04, CD-08) (${g})`, () => {
      expect(checkAnswer(sayLine('u25.l3', 16, 'يسلمو يا كريم!'), said('شكرا يا كريم'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(sayLine('u27.l5', 14, 'بدّك إشي؟'), said('بدك شي'), ctx(g)).verdict).toBe('correct');
      const manager = sayLine('u29.l5', 12, 'ممكن تحكي مع المدير، لو سمحت؟ ضروري!');
      expect(checkAnswer(manager, said('بتقدر تحكي مع المدير لو سمحت ضروري'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(ex('u25.l2', 14, 'say_he_to_ar'), said('يسلمو إيديك'), ctx(g)).verdict).toBe('correct');
    });

    it(`speak_respond: the birthday wish the unit teaches (CD-09) (${g})`, () => {
      expect(checkAnswer(ex('u27.l3', 16, 'speak_respond'), said('كلّ عام وإنتو بخير'), ctx(g)).verdict).toBe('correct');
    });

    it(`typed with speaking off: هلأ for هلّق, اسمه for اسمو (QA-04) (${g})`, () => {
      expect(checkAnswer(sayHeToArAsTypeAr(ex('u08.l3', 11, 'say_he_to_ar')), typedAr('بدي قهوة هلأ'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(sayHeToArAsTypeAr(ex('u07.l3', 14, 'say_he_to_ar')), typedAr('شو اسمه؟'), ctx(g)).verdict).toBe('correct');
    });

    it(`من فضلك wherever "please" is recalled (D17, Ben 2026-10-25) (${g})`, () => {
      expect(checkAnswer(ex('u15.l4', 16, 'say_he_to_ar'), said('بدي شاحن من فضلك'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(sayHeToArAsTypeAr(ex('u04.l4', 13, 'say_he_to_ar')), typedAr('بدي مي، من فضلك'), ctx(g)).verdict).toBe('correct');
      expect(checkAnswer(sayLine('u03.l5', 15, 'صباح النور! بدّي قهوة، لو سمحت.'), said('صباح النور بدي قهوة من فضلك'), ctx(g)).verdict).toBe('correct');
    });
  }
});

/** New items no graded exercise used to test (CX-05: the audit's 13, then the 16 more the validator warning found). */
const ONCE_UNTESTED = [
  'c.ma_btisma3ni', 'c.aalu', 'c.ma_brooh', 'c.ma_btihki', 'c.lissa_ma_ruht', 'c.ween_kunt', 'c.kaan_byishtghil', 'c.shu_kaan_hon',
  'c.mish_mumkin', 'c.3ashaan_shu', 'c.saafart', 'c.balash_t3azzib_halak', 'w.tumm',
  'w.sitte', 'w.tisaa', 'w.khamsta3sh', 'w.milh', 'w.ghada', 'w.asha', 'w.tani', 'w.hiyye', 'w.zabun', 'w.wara', 'w.jamb', 'c.biji',
  'w.sawt', 'c.jiiti', 'w.hmaar', 'w.bakeer',
];

describe('new items that only had an intro card are now tested in their unit (CX-05)', () => {
  it.each(ONCE_UNTESTED)('%s', (id) => {
    const unit = bundle.units.find((u) => u.lessonsData.some((l) => l.newItems.includes(id)));
    expect(unit, id).toBeDefined();
    const tested = unit!.lessonsData.some((l) =>
      l.exercises.some((e) => e.kind !== 'intro_card' && e.kind !== 'grammar_tip' && e.kind !== 'tip_card' && testedItems(e, bundle.lexicon).includes(id)),
    );
    expect(tested).toBe(true);
  });
});
