import { isReviewLessonId, REMEDY_AUTHORED_INDEX } from '@app/core';

import type { CardRef } from '@/data';

type Slot = { authoredIndex: number; remedy?: { key: string; lessonId: string } };

/** `u05.l2#3` -> card 3 of u05.l2; `u05.l2#3#explain` -> its `explainHe` note (the keys of core's `remedyCardKey` / `explainCardKey`). */
export function parseRemedyKey(key: string): CardRef | undefined {
  const [lessonId, index, tail, ...rest] = key.split('#');
  const n = Number(index);
  if (!lessonId || !/^\d+$/.test(index ?? '') || rest.length > 0 || (tail !== undefined && tail !== 'explain')) return undefined;
  return { lessonId, index: n, ...(tail === 'explain' ? { explain: true } : {}) };
}

/**
 * The card a "עזר לי" / "לא הבנתי" press in this slot is about (ADR 0018 §5): the remedy's own card, or the slot's
 * exercise in the session's lesson. A review's generated exercises and a warm-up have no authored card: none.
 */
export function cardRefOf(slot: Slot | undefined, lessonId: string): CardRef | undefined {
  if (!slot) return undefined;
  if (slot.remedy) return parseRemedyKey(slot.remedy.key);
  if (slot.authoredIndex < 0 || slot.authoredIndex === REMEDY_AUTHORED_INDEX || isReviewLessonId(lessonId)) return undefined;
  return { lessonId, index: slot.authoredIndex };
}

/** The `explainHe` note of the slot's exercise, as a card ref (the same rule, with `explain`). */
export function explainRefOf(slot: Slot | undefined, lessonId: string): CardRef | undefined {
  if (!slot || slot.remedy) return undefined;
  const ref = cardRefOf(slot, lessonId);
  return ref ? { ...ref, explain: true } : undefined;
}
