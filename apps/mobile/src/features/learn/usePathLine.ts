import { resolveGender } from '@app/core';
import type { Gender, Lesson } from '@app/content-schema';

import { lexicon, pathLineState, useAppStore, type PathLine } from '@/data';

/**
 * The path's line (ADR 0036) for the screen: the speaking goals with their states, every extension lesson with its state,
 * and the gate of the levels in the path. Follows every store field it depends on (`pathLineState` is memoized on them).
 */
export function usePathLine(): PathLine {
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const cards = useAppStore((s) => s.cards);
  const extrasInPath = useAppStore((s) => s.extrasInPath);
  return pathLineState({ steps, path, lessonProgress, cards, extrasInPath });
}

/** What a lesson teaches, in Arabic, for the learner's gender: its first `max` new words, "بنّي · رمادي · بنفسجي". */
export function lessonArabic(lesson: Pick<Lesson, 'newItems'> | undefined, gender: Gender, max = 3): string {
  return (lesson?.newItems ?? [])
    .filter((id) => !id.startsWith('g.') && lexicon[id])
    .slice(0, max)
    .map((id) => resolveGender(lexicon[id]!.text, gender).ar)
    .join(' · ');
}
