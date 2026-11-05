/**
 * ADR 0025 §3: existing learners keep their path. Before the reading units existed, `includeSection0` could already be
 * true (the old onboarding answer "starting from zero", and the old default). A learner who has completed a step outside
 * Section 0 and nothing of the reading units has moved past the start of U01 without them, so the stored true is read as
 * off: Continue never sends them back to r01. A learner with no progress, or who has played a reading unit, keeps it.
 */
export function effectiveIncludeSection0(stored: boolean, completedStepIds: Iterable<string>): boolean {
  if (!stored) return false;
  let pastStart = false;
  for (const id of completedStepIds) {
    if (/[:.]r\d+(\.|$)/.test(id)) return true;
    pastStart = true;
  }
  return !pastStart;
}
