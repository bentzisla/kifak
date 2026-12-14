import type { ArText, Gender, LexiconItem } from '@app/content-schema';
import { heG, learnedVocabulary, resolveGender, unitIdOfLessonId } from '@app/core';

/** One learned word or chunk, as the words list shows it. */
export type WordRow = {
  id: string;
  he: string;
  ar: string;
  heTranslit: string;
  /** What the play button speaks (the item's own text, so the gender is resolved by the audio hook). */
  audio: ArText;
  /** Unit of the lesson that introduced the item. */
  unitId: string | undefined;
  /**
   * Position of that lesson on the guided path (0 = first). An extension lesson (ADR 0035 §3) is not on the path: its
   * words come after the last path lesson of its unit and before the next unit (a fraction past that lesson's position).
   */
  order: number;
};

type Args = {
  lexicon: Record<string, LexiconItem>;
  /** The guided path's lesson order (sorts the rows). */
  lessonOrder: readonly string[];
  /** The extension lessons in course order (`extraLessonOrder(bundle)`); absent = the course has none. */
  extraLessons?: readonly string[];
  /** Lessons the learner has finished (`completedPathLessonIds`, audit UX-01). */
  completedLessonIds: Iterable<string>;
  gender: Gender;
};

/**
 * Every word and chunk whose introducing lesson the learner has finished, with Hebrew and Arabic in the learner's
 * gender. Items without a Hebrew gloss or Arabic text are left out. Shared by the words screen and the Practice
 * entry card, so the count on the card is exactly the number of rows on the screen.
 */
export function buildWordRows({ lexicon, lessonOrder, extraLessons = [], completedLessonIds, gender }: Args): WordRow[] {
  const order = new Map(lessonOrder.map((id, i) => [id, i] as const));
  // An extension lesson stands after the last path lesson of its unit, the unit's extension lessons in their own order.
  const unitEnd = new Map<string, number>();
  lessonOrder.forEach((id, i) => {
    const unitId = unitIdOfLessonId(id);
    if (unitId !== undefined) unitEnd.set(unitId, i);
  });
  extraLessons.forEach((id, k) => {
    const end = unitEnd.get(unitIdOfLessonId(id) ?? '');
    if (end !== undefined) order.set(id, end + (k + 1) / (extraLessons.length + 1));
  });
  return learnedVocabulary({ lexicon, completedLessonIds })
    .map(({ id }) => lexicon[id]!)
    .map((item) => {
      const text = resolveGender(item.text, gender);
      return {
        id: item.id,
        he: heG(item.he[0] ?? '', gender),
        ar: text.ar,
        heTranslit: text.heTranslit,
        audio: item.text,
        unitId: unitIdOfLessonId(item.introducedIn),
        order: order.get(item.introducedIn) ?? 0,
      };
    })
    .filter((row) => row.he && row.ar);
}

/** How many words and chunks the learner has learned (what the words list shows). */
export function learnedWordCount(args: Args): number {
  return buildWordRows(args).length;
}
