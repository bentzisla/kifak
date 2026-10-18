import type { Exercise } from '@app/content-schema';

/** The last explanation card the learner passed (ungraded), with the cursor it was shown at. */
export interface LastExplanation {
  exercise: Exercise;
  cursor: number;
  /** The lesson a remedy card comes from (its `grammar_tip` shows that unit's tip); absent = the session's own lesson. */
  lessonId?: string;
}

/** Ungraded explanation cards the learner can reopen after continuing (tip, grammar tip, intro card). */
export function explanationToRemember(kind: Exercise['kind']): boolean {
  return kind === 'tip_card' || kind === 'grammar_tip' || kind === 'intro_card';
}

/** The "back to the explanation" chip shows on the exercise right after the remembered card only. */
export function showBackChip(cursor: number, lastCursor: number | undefined): boolean {
  return lastCursor !== undefined && cursor === lastCursor + 1;
}

/** Chip label: intro cards are "cards", tips and grammar tips are "explanations". The chip reopens it in a sheet, it does not navigate back. */
export function backChipLabel(kind: Exercise['kind']): string {
  return kind === 'intro_card' ? 'הכרטיס הקודם' : 'ההסבר הקודם';
}
