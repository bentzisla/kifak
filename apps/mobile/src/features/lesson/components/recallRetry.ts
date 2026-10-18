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
