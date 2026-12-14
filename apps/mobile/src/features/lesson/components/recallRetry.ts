/**
 * The "try again" rule of the recall flow (`say_he_to_ar`, ADR 0017 §2 step 4 and the 2026-10-18 amendment). Pure, unit-tested.
 *
 * The FIRST recognizer result of an exercise is the attempt: a pass is submitted, a miss waits for the learner's choice
 * ("אמרתי נכון", "לנסות שוב" or "המשך"). Every result after a "לנסות שוב" comes after the answer was revealed and is practice:
 * it is shown (what was heard, the missed words) but never submitted, so a pass on a retry does not turn a miss into a first-try
 * correct answer. "המשך" submits the transcript of the first attempt; "אמרתי נכון" is the learner's own judgement, as before.
 */
export type RecallResultAction = 'submit' | 'wait';

/** What to do with a recognizer result: `attempt` is the index of this result (0 = the first attempt). */
export function recallResultAction(attempt: number, passed: boolean): RecallResultAction {
  return attempt === 0 && passed ? 'submit' : 'wait';
}

/** Which buttons follow a result: after a miss, or after any practice result, never after a first-attempt pass (it is submitted). */
export function recallButtonsShown(attempt: number, passed: boolean): boolean {
  return attempt > 0 || !passed;
}

/** How the learner closed a result: "אמרתי נכון" (their own judgement) or "המשך" (the first attempt stands, graded wrong). */
export type RecallClosedBy = 'self' | 'continue';

/**
 * The line over the buttons after a result. Only "אמרתי נכון" says "סימנת שאמרת נכון": after it the sheet says "נכון!", and
 * the miss line would contradict it (Ben's report on u01.l7, 2026-11-09). "המשך" is graded wrong, so its line stays the
 * miss line (Ben's report, 2026-12-13: "סימנת שאמרת נכון" stood over a wrong sheet), without the offer of another try.
 */
export function recallLineHe(attempt: number, passed: boolean, closedBy: RecallClosedBy | undefined): string {
  if (closedBy === 'self') return 'סימנת שאמרת נכון';
  if (attempt === 0) return 'לא בדיוק. הנה איך אומרים';
  if (passed) return 'יפה, ככה אומרים';
  return closedBy === 'continue' ? 'עדיין לא בדיוק' : 'עדיין לא בדיוק. אפשר לנסות שוב';
}
