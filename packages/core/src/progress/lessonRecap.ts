import type { ArText, Gender, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import type { ChallengeMode } from '../challenge/controller';
import { itemsForArabic, resolveGender } from '../engine/answers';
import type { Grade } from '../srs';
import { heG } from '../text/gendered';
import type { AccuracyBand } from './report';

/*
 * What the learner takes away from a finished lesson (ADR 0016 §3): one sentence they can now say, the items worth another
 * look, and a line that frames the accuracy. Pure: the Lesson Complete screen passes the lesson, the lexicon and the
 * session's grades in.
 */

/** The speaking kinds a lesson can end on, in order of preference. */
const SAYABLE_KINDS = ['speak_respond', 'say_he_to_ar', 'speak'] as const;
export type SayableKind = (typeof SAYABLE_KINDS)[number];

export type SayableSentence = {
  /** Index of the exercise in `lesson.exercises`. */
  exerciseIndex: number;
  kind: SayableKind;
  /** The authored text, with its `byGender` variants: what the audio player takes (it picks the clip for the learner's gender). */
  source: ArText;
  /** `source` for the learner's gender (no `byGender`). */
  text: ArText;
  /** The Hebrew meaning (gendered copy resolved), when the lexicon or the exercise gives one. */
  he?: string;
  /** A `speak_respond` has no translation of its answer: the situation it answered ("סמירה אומרת לך תודה"), when there is no `he`. */
  situationHe?: string;
};

/** The Arabic a speaking exercise has the learner say, or undefined for any other exercise. */
function sayableTarget(ex: Lesson['exercises'][number]): { kind: SayableKind; source: ArText; promptHe?: string } | undefined {
  switch (ex.kind) {
    case 'speak_respond':
      return ex.expected[0] ? { kind: ex.kind, source: ex.expected[0], promptHe: ex.promptHe } : undefined;
    case 'say_he_to_ar':
      return { kind: ex.kind, source: ex.target, promptHe: ex.promptHe };
    case 'speak':
      return { kind: ex.kind, source: ex.target, ...(ex.promptHe ? { promptHe: ex.promptHe } : {}) };
    default:
      return undefined;
  }
}

/**
 * "Now you can say": the Arabic of the lesson's last speaking exercise. Of the last two speaking exercises (authored order)
 * the one whose kind comes first in speak_respond, say_he_to_ar, speak wins, the later one on a tie. A lesson without a
 * speaking exercise gives null. Never throws.
 */
export function sayableSentence(lesson: Lesson, lexicon: Record<string, LexiconItem>, gender: Gender): SayableSentence | null {
  try {
    const found: { exerciseIndex: number; kind: SayableKind; source: ArText; promptHe?: string }[] = [];
    lesson.exercises.forEach((ex, exerciseIndex) => {
      const t = sayableTarget(ex);
      if (t && t.source.ar) found.push({ exerciseIndex, ...t });
    });
    const lastTwo = found.slice(-2);
    if (lastTwo.length === 0) return null;
    const best = [...lastTwo].sort(
      (a, b) => SAYABLE_KINDS.indexOf(a.kind) - SAYABLE_KINDS.indexOf(b.kind) || b.exerciseIndex - a.exerciseIndex,
    )[0]!;
    const text = resolveGender(best.source, gender);
    const id = itemsForArabic([text.ar], lexicon)[0];
    // A speak prompt reads "{אמור|אמרי}: נעים מאוד" (older content: "אמרו: …"): the part after the colon is the meaning.
    const promptHe = best.promptHe === undefined ? undefined : heG(best.promptHe, gender);
    const prompted = best.kind === 'speak' ? /^(?:אמרו|אמור|אמרי|שאלו|שאל|שאלי|ענו|ענה|עני)[^:]*:\s*(.+)$/.exec(promptHe ?? '')?.[1] : best.kind === 'say_he_to_ar' ? promptHe : undefined;
    const meaning = (id ? lexicon[id]?.he[0] : undefined) ?? prompted;
    const situation = best.kind === 'speak_respond' && !meaning ? promptHe?.replace(/\s*(?:ענו|ענה|עני)[.:]?$/, '').trim() : undefined;
    return {
      exerciseIndex: best.exerciseIndex,
      kind: best.kind,
      source: best.source,
      text,
      ...(meaning ? { he: heG(meaning, gender) } : {}),
      ...(situation ? { situationHe: heG(situation, gender) } : {}),
    };
  } catch {
    return null;
  }
}

/**
 * The new items a finished lesson lists as the words the learner has just learned ("עכשיו אתה יכול להגיד", "המילים שלמדת
 * עכשיו"): the lesson's words, chunks and frames, in its order. A grammar item is a rule, not a word: its Arabic is a list
 * of examples and its Hebrew an explanation with `{ar:…}` markup, so it is no row of such a list (a learner's reports,
 * 2026-12-13: u35.l1's rule filled a row of the list, and its markup showed raw on the first card). An id the lexicon
 * lacks is left out.
 */
export function learnedWords(newItems: readonly ItemId[], lexicon: Record<string, LexiconItem>): LexiconItem[] {
  const out: LexiconItem[] = [];
  for (const id of newItems) {
    const item = lexicon[id];
    if (item && item.kind !== 'grammar') out.push(item);
  }
  return out;
}

/**
 * What the end of a review lists (learner report 2026-12-20: a review teaches no new words, yet its end listed "מילים
 * חדשות"): `reviewed`, the words it went over, each once, first met first (a grammar item is a rule, not a word; an id the
 * lexicon lacks is left out); and `known`, those of them the learner never missed (no grade `again`) and did not meet
 * for the first time in this review (`introduced`: the session's new items, a missed word's intro card).
 */
export function reviewedWords(
  itemGrades: readonly { itemId: ItemId; grade: Grade }[],
  introduced: readonly ItemId[],
  lexicon: Record<string, LexiconItem>,
): { reviewed: LexiconItem[]; known: LexiconItem[] } {
  const missed = new Set(itemGrades.filter((g) => g.grade === 'again').map((g) => g.itemId));
  const fresh = new Set(introduced);
  const reviewed: LexiconItem[] = [];
  const known: LexiconItem[] = [];
  const seen = new Set<ItemId>();
  for (const { itemId } of itemGrades) {
    if (seen.has(itemId)) continue;
    seen.add(itemId);
    const item = lexicon[itemId];
    if (!item || item.kind === 'grammar') continue;
    reviewed.push(item);
    if (!missed.has(itemId) && !fresh.has(itemId)) known.push(item);
  }
  return { reviewed, known };
}

/** The most items "worth another look" shows. */
export const WORTH_A_LOOK_MAX = 5;

/**
 * The items the learner answered wrong at least once in the session (grade `again`), first met first, each once, only those
 * the lexicon has (a grammar item's Arabic is a list of examples, not a row), at most `max`.
 */
export function worthAnotherLook(
  itemGrades: readonly { itemId: ItemId; grade: Grade }[],
  lexicon: Record<string, LexiconItem>,
  max = WORTH_A_LOOK_MAX,
): LexiconItem[] {
  const out: LexiconItem[] = [];
  const seen = new Set<ItemId>();
  for (const { itemId, grade } of itemGrades) {
    if (grade !== 'again' || seen.has(itemId)) continue;
    seen.add(itemId);
    const item = lexicon[itemId];
    if (!item || item.kind === 'grammar') continue;
    out.push(item);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * One line under the accuracy number. "The next lessons will be harder" is only promised when the challenge adapts
 * (`adaptive`); in 'gentle' mode an easy lesson is just congratulated.
 */
export function accuracyBandLineHe(band: AccuracyBand, mode: ChallengeMode = 'adaptive'): string {
  switch (band) {
    case 'below':
      return 'היה מאתגר, וזה בסדר: כך לומדים';
    case 'target':
      return 'רמת קושי טובה ללמידה';
    case 'above':
      return mode === 'adaptive' ? 'היה קל: השיעורים הבאים יאתגרו יותר' : 'היה קל, כל הכבוד';
  }
}
