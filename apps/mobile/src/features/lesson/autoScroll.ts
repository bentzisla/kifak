/**
 * Following the newest line of a paced exercise (dialogue, story). A scroll to the end that runs when a line is ADDED only
 * reaches the end of the content as it is at that moment: the line's bubble grows afterwards (the "typing" row becomes the
 * full bubble, the phrases and the transliteration are laid out, a check opens under it), and the last message ended up
 * partly below the fold. So an exercise asks for a scroll with `scrollToEnd()`, which also opens a short FOLLOW window in which
 * every growth of the content scrolls to the end again; outside the window the learner's own scrolling is left alone.
 * Pure helpers, unit-tested; `LessonPlayer` holds the window and the ScrollView.
 */

/** How long after a request the end of the content is followed (ms): longer than the 700 ms typing row of a dialogue line. */
export const FOLLOW_MS = 1200;

/** The end of the follow window opened by a request at `now`. */
export function followUntil(now: number): number {
  return now + FOLLOW_MS;
}

/** Whether a growth of the content at `now` should scroll to its end. */
export function shouldFollow(now: number, until: number): boolean {
  return now < until;
}

/**
 * Whether the view is at (or within `slack` px of) the end of its content. Kept from the scroll events: when the bottom
 * bar appears or grows, the scroll view gets SHORTER with no scroll event, and a view that was at the end must stay there.
 */
export function isNearEnd(contentHeight: number, offsetY: number, viewportHeight: number, slack = 48): boolean {
  return contentHeight - (offsetY + viewportHeight) <= slack;
}
