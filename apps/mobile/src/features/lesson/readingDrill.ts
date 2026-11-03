/**
 * Reading drills (ADR 0025 §6): in a unit with `readingDrill`, the exercise's Arabic is the question, so its
 * transliteration and its tap-gloss stay hidden until the learner answers, whatever the transliteration setting.
 * After the answer (the feedback phase) both come back, so the learner sees how the word is said.
 */
export function promptAids(
  readingDrill: boolean,
  phase: string,
  showTranslit: boolean,
): { showTranslit: boolean; glossOff: boolean } {
  const hide = readingDrill && phase === 'answering';
  return { showTranslit: showTranslit && !hide, glossOff: hide };
}
