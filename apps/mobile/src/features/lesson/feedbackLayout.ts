/**
 * Height budget of the feedback sheet's scrolling body (the "למה?" explanation, the correct answer, diffs).
 *
 * The sheet sits under the exercise's own ScrollView, which holds what the answer revealed (the Arabic with its
 * translation). A fixed 340 px body plus a milestone title that wraps to two lines (a streak badge shares the row)
 * made the sheet taller than the space left on a small phone: the exercise area collapsed and the sheet's bottom
 * was pushed off screen. The body now takes at most this share of the window and scrolls beyond it.
 */
export const FEEDBACK_BODY_MAX = 340;
export const FEEDBACK_BODY_WINDOW_SHARE = 0.3;

export function feedbackBodyMaxHeight(windowHeight: number): number {
  if (!Number.isFinite(windowHeight) || windowHeight <= 0) return FEEDBACK_BODY_MAX;
  return Math.min(FEEDBACK_BODY_MAX, Math.round(windowHeight * FEEDBACK_BODY_WINDOW_SHARE));
}
