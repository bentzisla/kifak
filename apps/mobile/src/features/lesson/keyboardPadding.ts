import { keyboardLift } from '../reports/keyboard';

/**
 * Bottom padding that keeps the lesson's bottom bar ("בדיקה", "לא יודע") and the feedback sheet above the on-screen keyboard.
 *
 * The player sits inside a safe-area view, so its bottom edge is already `bottomInset` above the screen edge; the keyboard
 * covers that strip too. What the window did not give back by shrinking (`keyboardLift`, as for the report sheet) minus that
 * strip is what must be added. Zero while the keyboard is closed, and zero when the window itself resized for it. Pure.
 */
export function lessonKeyboardPadding(i: { keyboardHeight: number; baseHeight: number; height: number; bottomInset: number }): number {
  return Math.max(0, Math.round(keyboardLift(i) - Math.max(0, i.bottomInset)));
}
