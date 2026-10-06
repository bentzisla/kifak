# ADR 0009 · Refresh items not seen for a long time; a due review comes before the next new step; a refresh at the end of every section

- Status: **accepted** (Ben, 2026-10-06: "make sure the user has refresh lessons incorporated so he's forced to refresh words he hasn't used in a long time")
- Amends: [ADR 0008](0008-retention-and-challenge.md) §2 (what counts as due; the soft cap). Everything else in 0008 still holds.

## Context

ADR 0008 reviews an item when FSRS says it is due. FSRS intervals grow with every correct answer and have no upper limit, so a word the learner knows well can stay unseen for many months. The review that Continue starts was also a soft cap: the next lesson could still be opened from the path, so a learner could skip reviews for as long as they liked.

## Decision

1. **Maximum unseen time.** An item is due when FSRS says so, **or when it has not been reviewed for 60 days** (`MAX_UNSEEN_DAYS`, `packages/core/src/srs/fsrs.ts`, `isDue`). Such an item counts in review pressure, in the review picking and in lesson warm-ups like any other due item. Nothing stored changes: the rule is applied when the card is read.
2. **A due review comes first.** While review pressure ≥ 10, opening the current (next new) lesson or checkpoint, from Continue or from the path, opens the review instead. Replaying a finished step is not affected. If the review cannot be built, the path is not blocked.
   - *Amended 2026-10-07 (Ben: "the app stays on this unit and doesn't unlock the next one").* **One finished review opens the step**: the step that was next when the review finished opens without another review, however much is still due (`reviewedStepId`, device-local); the step after it asks again. A long backlog is therefore worked off at one review per new step, not all at once.
   - *Same amendment.* **Only items a review can test count as due**: a frame, a grammar item and a chunk with a blank (`___`) have no exercise of their own, authored or generated (`isReviewableItem`), so they are left out of the due count, review pressure, the review picking, warm-ups and the section refresh. Before this they stayed due for ever, filled the 15 places of every review and kept the gate shut. A review also passes over any other item it cannot build an exercise for and takes the next one.
3. **Section refresh** (Ben, 2026-10-06: "a refresh unit at every section that refreshes words (by importance) that weren't used for min of X lessons or Y days"). FSRS dates do not help a learner who does ten lessons a day: nothing comes due for days, and words that later lessons do not use fade. So at the end of every section, before the first step of the next section opens (and at the end of the path), the learner refreshes the **unused** items:
   - an item is unused when **20 lessons** were completed since it was last reviewed, **or 14 days** passed, whichever comes first (`REFRESH_AFTER_LESSONS`, `REFRESH_AFTER_DAYS`, `packages/core/src/srs/refresh.ts`). "Reviewed" means graded anywhere: a lesson exercise, a warm-up or a review;
   - the items are taken by priority (importance × how likely the item is forgotten), 15 a session, and sessions repeat until fewer than 5 items are unused (`REFRESH_MIN_ITEMS`); then the next section opens;
   - nothing is stored: the gate is derived from the cards, the lesson completion times and the path position (`apps/mobile/src/data/store/refresh.ts`). The Learn screen shows it as a row at the end of each section.

## Consequences

- A learner who has finished all 451 items sees each one at least every 60 days: at most about 8 extra items a day, which the 3 warm-up exercises per lesson mostly absorb.
- The section refresh can take several sessions for a learner who went through a section fast: a section teaches over 200 items, and those from its first half that later lessons did not use are all unused at its end.
- 60 days, 20 lessons and 14 days are first values. Change the constants if refreshes feel too frequent or too rare.
