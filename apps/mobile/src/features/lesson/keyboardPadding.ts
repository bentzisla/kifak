import { keyboardLift } from '../reports/keyboard';

/**
 * Bottom padding that keeps the lesson's bottom bar ("בדיקה", "לא יודע") and the feedback sheet above the on-screen keyboard.
 *
 * The player sits inside a safe-area view, so its bottom edge is already `bottomInset` above the screen edge; the keyboard
 * covers that strip too. What the window did not give back by shrinking (`keyboardLift`, as for the report sheet) minus that
 * strip is what must be added. Zero while the keyboard is closed, and zero when the window itself resized for it.
 *
 * Zero once the answer is checked (`answering` false): the player closes the keyboard then, and the feedback sheet belongs
 * at the bottom even if Android never reports that the keyboard closed (learner reports: the sheet stuck mid-screen). Pure.
 */
export function lessonKeyboardPadding(i: {
  keyboardHeight: number;
  baseHeight: number;
  height: number;
  bottomInset: number;
  answering: boolean;
}): number {
  if (!i.answering) return 0;
  return Math.max(0, Math.round(keyboardLift(i) - Math.max(0, i.bottomInset)));
}
