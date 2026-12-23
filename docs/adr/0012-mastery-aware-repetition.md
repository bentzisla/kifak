# ADR 0012 · Mastery-aware repetition: a well-known item is not refreshed or warmed up before it is due; warm-ups and the refresh prefer what was hardly ever tested

- Status: **accepted** (Ben, 2026-10-10: "There are things I repeat in lessons a huge number of times (like رح اجي, or 'good morning') and things I never repeat at all. The app should recognise what I know really well, and what I surely already know, and show those much, much less, and put other things in their place." On the estimate below he dropped the in-lesson substitution ("לוותר עליה") and decided that the section refresh skips mastered items ("לדלג על פריטים שנשלטים").)
- Amended by: [ADR 0037](0037-known-words-and-review-load.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [ADR 0008](0008-retention-and-challenge.md) §3 (which items a lesson warm-up picks and in what order, §3 here) and §2's extra practice (§5); [ADR 0009](0009-refresh-unseen-items.md) §3 (which unused items the section refresh tests, §4 here). **Not** amended: [ADR 0002](0002-v1-reliability-first.md)'s "the lesson runs exactly as authored" (see "Considered and rejected"), ADR 0008's tier retention targets, priority weights and due-review picking, ADR 0009's 60-day rule and the mandatory, recorded refresh gate.

## Context

Nothing in the engine lowers the exposure of an item the learner already knows, and nothing raises the exposure of an item that was hardly ever tested. Three places repeat items:

1. **Authored lessons.** Sentences in later units are built from earlier words, and constituent credit (`engine/constituents.ts`) grades every one of them: `w.ana` sits in 108 graded exercises of the course, `w.3ala` in 94, `w.fi` in 91, `c.rah_aji` in 16 (15 of them inside a sentence that practises something else). Tier-1 items average 15.7 graded exercises each, tier-4 and tier-5 items 2.8 and 1.6, and **336 of the 597 word / chunk items are never used again after their own unit** (114 appear in no graded exercise at all). This repetition is the lessons' own practice of new items and is left alone.
2. **Warm-ups** (ADR 0008 §3) pick only *due* items and rank them by `w × (1 − R)` with tier weights 3 / 2 / 1.5 / 1 / 0.7, and tier-1 items also come due sooner (retention 0.95). A tier-4 word met once in its lesson and never again gets its card at lesson completion (one `good`, ADR 0008 §1) and is due three days later, but it then loses the three warm-up places to everyday words for as long as any are due. "Never graded since its introduction" is visible on the card (`reps === 1`); nothing used it.
3. **The section refresh** (ADR 0009 §3) refreshes every item unused for 20 lessons or 14 days, by importance. `c.sabah_elkheer` ("good morning") has 3 authored exercises, all in u01, so it is "unused" at the end of every section for ever, and, being tier 2, it is near the front of every refresh. This, not the lessons, is where a well-known greeting comes back the most.

FSRS already measures "known really well": stability `S` (days until recall drops to 90%), the review count `reps`, `lapses`, and retrievability `R(now)`. A simulation of a learner who always answers right (ts-fsrs with the tier schedulers of `srs/fsrs.ts`; pinned in `srs/mastery.test.ts`) gives, by graded review after the first exposure:

| How the item is met | S after the 1st / 2nd / 3rd / 4th / 6th graded review |
|---|---|
| exactly when due, tier 1 (0.95) | 14 / 36 / 84 / 179 / 671 days (reviews on days 3, 9, 24, 58, 273) |
| exactly when due, tier 3 (0.90) | 14 / 57 / 196 / 587 / 3,760 (days 3, 17, 74, 270, 2415) |
| every day inside lesson sentences (an everyday word) | 7 / 12 / 16 / 21 / 29 days; 33 days after 7 reviews, 44 after 10 |
| every 3 days, tier 3 | 14 / 26 / 38 / 49 / 69 |
| every day graded `easy` (fast answers) | 12 / 21 / 30 / 38 / 53 |
| one lapse after 10 daily reviews | S falls from 44 to 2.5 and difficulty 2.0 → 7.3; S is back above 30 only after 6 more correct reviews (18 days) |

Rerun on 2026-10-23 after decision D1 (FSRS short-term steps off, `srs/fsrs.ts`): the first exposure now makes a card due in 3 days instead of 10 minutes, so the first graded review "when due" moved from day 1 to day 3 and the two "exactly when due" rows grew; the other rows did not change.

So "stability ≥ 30 days and at least 3 graded reviews" is reached after a week of daily sentences, after 24 days of ideal spacing for an everyday word, after 74 days for an ordinary one, never after two answers, and a lapse undoes it for about six reviews.

## Decision

All rules are **pure functions in `packages/core`**, time passed in, deterministic, with every constant in one file per module. The app only builds the inputs. Nothing is stored: every rule is applied when the cards are read, so a changed constant applies to every card at once.

1. **Mastered** (`isMastered(card, now)`, `packages/core/src/srs/mastery.ts`): a card is mastered when all of these hold:
   - `state` is `Review` (not new, learning or relearning);
   - `stability ≥ MASTERY_MIN_STABILITY_DAYS` (**30**; 1.5× the 21 days at which the transliteration fades, ADR 0008 §4);
   - `reps ≥ MASTERY_MIN_REPS` (**4**: the first exposure plus three graded answers; constituent credit counts, which is intended: a particle met in thirty correct sentences is known). Since decision D10 (2026-11-11, ADR 0019 §3 as amended) FSRS applies one grade per item per local day, so `reps` counts the days an item was graded;
   - `lapses < LEECH_LAPSES` (a leech, ADR 0008 §2, is never mastered); because a lapse resets stability to about 2.5 days, "no lapse in roughly the last six reviews" follows without storing history;
   - `retrievability(card, now) ≥ MASTERY_MIN_RETRIEVABILITY` (**0.9**) and `!isDue(card, now)`.

   Mastery is a state *between* reviews: a mastered item that FSRS or the 60-day rule (ADR 0009 §1, `MAX_UNSEEN_DAYS`) makes due is by definition not mastered, so a well-known everyday word is still seen at its growing FSRS interval (24, 58, 130, 273 days for tier 1) and at least every 60 days, just never in between. Every rule below reads the same predicate, so the three places agree.

2. **Neglect** (`packages/core/src/srs/neglect.ts`): `graded = reps − 1` (graded reviews after the first exposure); `neglectFactor = 1 + NEGLECT_BOOST × max(0, 1 − graded / WELL_TESTED_GRADES)` with `NEGLECT_BOOST = 2`, `WELL_TESTED_GRADES = 4`: an item never graded since its intro counts ×3, graded once ×2.5, twice ×2, three times ×1.5, four or more ×1. `neglectScore = w[tier] × (1 − R(now)) × neglectFactor`; `rankByNeglect` orders by it, ties by fewer graded reviews, then earlier due, then item id (the last two as `rankByPriority`, so equally neglected items keep today's order).

3. **Warm-up** (`pickWarmupItems`, same file; `pickWarmup`, `packages/core/src/practice/warmup.ts`):
   - **Eligible**: an item that is due (`isDue`, unchanged), **or** one never graded since its introduction (`reps === 1`) that `WARMUP_UNTESTED_AFTER_LESSONS = 3` or more lessons were completed after (`lessonCompletedAt`, the list the section refresh already feeds, counted after the card's `last_review`; the app passes `lessonProgress[].completedAt`, `apps/mobile/src/data/store/challenge.ts`). For a learner who does ten lessons a day such an item would otherwise wait two or three days. A **mastered** item is never picked (it is not due; once due it is picked like any other).
   - **Order**: by `neglectScore` with `WARMUP_PRIORITY_WEIGHT = {1: 1.7, 2: 1.4, 3: 1.2, 4: 1.0, 5: 0.85}`, the tier weights flattened to a 2× spread for warm-ups only (ADR 0008's are 4.3×): the warm-up is where a neglected word gets its turn. With equal cards the everyday word still comes first; a never-graded rare word beats a well-tested everyday one.
   - **Unchanged**: `TARGET_RETENTION`, `PRIORITY_WEIGHT`, `pickPracticeItems` (the Practice tab's due review), review pressure and `MAX_UNSEEN_DAYS`; `retention.sim.test.ts` exercises exactly those and stands as it is. The three-exercise cap, the first-lesson exception and the "authored first, generated otherwise" sourcing stay.

4. **Section refresh skips mastered items** (`unusedItems`, `packages/core/src/srs/refresh.ts`; amends ADR 0009 §3): an unused item that is mastered at the boundary is left out. It is not forgotten; FSRS brings it back at its own interval and the 60-day rule caps the wait, and at that moment it is due, hence not mastered, hence refreshable. What remains is ranked by `rankByNeglect` with ADR 0008's `PRIORITY_WEIGHT`, so the 15 places of a session go first to items hardly ever tested (the 336 never used after their unit), importance still counting. The gate (ADR 0009 §3, amended 2026-10-10: mandatory, recorded per section) is unchanged, and because the app's `sectionRefreshState` (`apps/mobile/src/data/store/refresh.ts`) counts the very list `unusedItems` returns, the count it shows is the list the session is built from: a boundary where every unused item is mastered opens at once.

5. **Extra practice** (`pickExtraPracticeItems`, `packages/core/src/practice/review.ts`; amends ADR 0008 §2): when nothing is due, the learned items are still ranked by `w × (1 − R)`, but mastered items go after every other item, so a well-known word is offered only when nothing weaker is left.

6. **What the learner sees**: nothing new. No chip, no copy, **no setting**: the rules are part of the scheduler like FSRS itself.

7. **Sync**: no wire-format change. Nothing is stored; the session event already carries every graded item.

## Considered and rejected: replacing authored exercises on mastered items inside lessons

The first design also replaced, inside a lesson, a graded exercise whose every item was mastered with an exercise on a neglected item (same skill class, at most 3 or 25% of the lesson, never a dialogue, never in a story lesson, never the exercise after a card, never an exercise with a token no lexicon item covers). Measured over the compiled course (1,093 graded authored exercises in 120 lessons): a learner who had mastered everything introduced three or more units earlier would have seen **2** such exercises in the whole course; with everything from any earlier lesson mastered, **12** (1.1%, in 11 lessons); **44** (4.0%) only if story lessons' non-dialogue exercises were allowed too. The reason is how the lessons are written: 381 exercises test an item their own lesson introduces, 279 belong to `real_life` story lessons, 321 contain a token no lexicon item covers (a character name, a clitic form such as `وإنتَ` or `الشغل`, a frame part such as `ما` or `رح`), 94 follow a tip or grammar card. Ben dropped it: an engine change (a new `SessionOptions` field, a slot flag, grading and e2e-harness changes) for a handful of exercises is not worth it. Lessons keep running exactly as authored, and ADR 0002 is not amended.

## Consequences

- A mastered item stops appearing in refreshes, extra practice and early warm-ups, and is met only at its FSRS interval (at most 60 days apart) and inside the sentences of later lessons. Pinned by `srs/mastery.test.ts` (the simulation table), `srs/neglect.test.ts`, `srs/refresh.test.ts`, `practice/warmup.test.ts`, `practice/practice.test.ts`, and the store's `refresh.test.ts` (the gate and the session agree, and a boundary of only mastered items opens).
- A never-graded item reaches a warm-up three lessons after its intro, and the refresh's first places go to the least-tested items; a learner who answers everything right reaches "mastered" for an everyday word after about a week, so the effect grows with use.
- 30 days, 4 reps, 0.9, the flattened weights, the ×3 neglect boost and 3 lessons are first values; each is one constant.
- docs/02 §3 and the status lines of ADR 0008 and 0009 point here; CLAUDE.md lists 0012.
