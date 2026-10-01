/**
 * App-session counters for the speech check (docs/screens/lesson-player.md §3 G): consecutive failed attempts
 * and whether the "switch to self-check?" offer was already shown. Module-level on purpose: the player
 * remounts SpeakFlow for every exercise, and the counters live for the app session.
 */
const FAILS_BEFORE_OFFER = 2;

let fails = 0;
let offerShown = false;

/** A scored attempt. Returns true when the one-time "switch to self-check?" offer should be shown now. */
export function recordAttempt(correct: boolean): boolean {
  if (correct) {
    fails = 0;
    return false;
  }
  fails += 1;
  if (fails >= FAILS_BEFORE_OFFER && !offerShown) {
    offerShown = true;
    return true;
  }
  return false;
}
