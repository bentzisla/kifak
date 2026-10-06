# ADR 0009 · Refresh items not seen for a long time; a due review comes before the next new step

- Status: **accepted** (Ben, 2026-10-06: "make sure the user has refresh lessons incorporated so he's forced to refresh words he hasn't used in a long time")
- Amends: [ADR 0008](0008-retention-and-challenge.md) §2 (what counts as due; the soft cap). Everything else in 0008 still holds.

## Context

ADR 0008 reviews an item when FSRS says it is due. FSRS intervals grow with every correct answer and have no upper limit, so a word the learner knows well can stay unseen for many months. The review that Continue starts was also a soft cap: the next lesson could still be opened from the path, so a learner could skip reviews for as long as they liked.

## Decision

1. **Maximum unseen time.** An item is due when FSRS says so, **or when it has not been reviewed for 60 days** (`MAX_UNSEEN_DAYS`, `packages/core/src/srs/fsrs.ts`, `isDue`). Such an item counts in review pressure, in the review picking and in lesson warm-ups like any other due item. Nothing stored changes: the rule is applied when the card is read.
2. **A due review comes first.** While review pressure ≥ 10, opening the current (next new) lesson or checkpoint, from Continue or from the path, opens the review instead. Replaying a finished step is not affected. If the review cannot be built, the path is not blocked.

## Consequences

- A learner who has finished all 451 items sees each one at least every 60 days: at most about 8 extra items a day, which the 3 warm-up exercises per lesson mostly absorb.
- 60 days is a first value. Change `MAX_UNSEEN_DAYS` if reviews feel too frequent or too rare.
