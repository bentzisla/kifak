# ADR 0019 · Recall from meaning in every unit, enough reviews on the path, and grades that know recognition from recall

- Status: **accepted** (Ben, 2026-10-18, after a review of the learning method: "מוזמן לממש, קריטי נקודה 3 - קריטי!" — point 3 is §1 here).
- Amended by: [ADR 0020](0020-contextual-glosses-and-hints.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [ADR 0017](0017-say-he-to-ar.md) §9 (the rollout: every unit now, not a section at a time after the pilot; §1 here); [ADR 0008](0008-retention-and-challenge.md) §1 (what a correct answer grades, §3 here), §3 (the warm-up size, §2 here) and §6 (the cards of a test-out, §4 here); [ADR 0018](0018-learning-signals.md) §6 (one more line in the course-health report, §5 here). **Not** amended: [ADR 0009](0009-refresh-unseen-items.md)'s withdrawal of the forced due review (nothing here blocks the learner), ADR 0012's mastery rule, FSRS as the only scheduler.
- ADR 0016: §1 and §3 serve goal 1 (retrieval, speaking), §2 goal 1 and 3 (spacing), §3 and §5 goal 2 (an honest picture of what the learner knows).

## Context

A review of the learning method on 2026-10-18 simulated a learner who plays one lesson a day through the 136 lessons of u01–u24 and always answers right, with the real core functions (crediting, the tier schedulers, `pickWarmupItems`, `unusedItems`), the bundle of 2026-10-17, and no Practice tab. It found three gaps. All numbers are lower bounds: a real learner makes mistakes.

1. **Almost no recall from meaning.** The course had 20 `type_ar` and no `say_he_to_ar` (the u22 pilot came the next day) against 308 `tile_build`. 94% of the words and chunks are never asked "here is the Hebrew, say or type the Arabic"; 50% are not even in a `tile_build`. The "≥ 50% production" rule is met by tiles (the words are given), `type_translit` (the Arabic is on screen) and dictation. The vision measures the opposite act.
2. **The path does not deliver the reviews FSRS schedules.** The only reviews on the path are the warm-up (at most 3 items per lesson) and the section refresh (at most 15 items, once per about 48 lessons). On average **51%** of the learned items sit below their tier's target retention; at the end of u24, 480 of 702 are due. Only a learner who opens the Practice tab every day (15 items) gets close to the targets (15%).

   | Scenario | Learned items below target, average over the course | Due at the end of u24 | Tier 1 below target at the end |
   |---|---|---|---|
   | Today (warm-up 3) | 51% | 480 | 43% |
   | Warm-up 6 | 36% | 404 | 37% |
   | Warm-up 3–8 by review pressure | 30% | 322 | 36% |
   | 15 due items after every unit | 35% | 398 | 29% |
   | Warm-up 3–8 + 15 after every unit | 19% | 222 | 15% |
   | Practice tab daily, 15 items | 15% | 110 | 9% |

3. **A grade does not know what kind of exercise earned it.** Constituent credit gives `good` to every item of a correct answer of any kind, including `speak` (the Arabic is shown and played first), `type_translit` (the Arabic is shown) and every choice kind. In the simulation 2,208 credits came from recognition or repetition, 755 from tiles and 83 from typing. FSRS therefore models recognition and calls it recall, and every rule keyed to stability inherits the inflation: transliteration fading (S ≥ 21), mastery (S ≥ 30, which takes an item out of the refresh), generated production reviews (S ≥ 7).

Two smaller findings: a test-out gives a `good` card to the new items of every skipped lesson, so items whose intro card was never shown come back in reviews as known (generated exercises can test them); and nothing checks whether FSRS's default parameters predict this app's learners.

## Decision

### 1. `say_he_to_ar` in every unit now (ADR 0017 §9 step 2)

- Every non-story lesson from `l2` on gets `say_he_to_ar`: at least 1 in `l2` (aim 2), at least 2 in `l3`–`l5` (aim 3). `l1` may get one that recalls an earlier unit.
- ADR 0017 §6's conversion rule applies first (a `speak` made only of earlier items becomes `say_he_to_ar`). The rest are new exercises whose `target` is an Arabic text that already exists in the course, copied verbatim with its `heTranslit` and `byGender`: no new Arabic, so no native review of the Arabic; the Hebrew prompts are read by Ben.
- **Spiral:** about a third of a unit's `say_he_to_ar` recall sentences of earlier units. This is the cheapest repetition the course can buy for the 336 items that never come back after their own unit.
- Room is made by replacing a `type_translit` first, then a recognition exercise whose items another exercise of the lesson still tests; a lesson stays at 12–16 exercises and keeps a listening exercise.
- The coverage check (ADR 0017 §5) becomes an **error** once every unit passes it, so a new unit cannot ship without recall.

### 2. Enough reviews on the path

- **Warm-up size follows the review pressure.** A lesson opens with `clamp(3 + round(P / 15), 3, 8)` warm-up exercises, where `P` is `reviewPressure` (ADR 0008 §2: the sum of `w / 1.5` over the due items) at the start of the lesson. Nothing else about the warm-up changes (ADR 0012 §4's picking, no warm-up in the course's first lesson). At most five extra exercises, about a minute.
- **Review steps inside a unit, per learner, only while needed** (Ben, 2026-10-18: a unit does not have to be exactly five lessons and a story; one or two "חזרה" lessons may be slotted in for a given learner, and vanish when the learner emptied the queue elsewhere). A pure function in `packages/core/src/progress/` decides, from the path, the position, the review sessions already recorded and the review pressure, whether a **review step** stands between the lesson just completed and the next one:
  - it can stand only **between two lessons of the same unit** (never before the unit's first lesson, never before its checkpoint, never in another section's gap: the section refresh owns that place);
  - **at most 2 per unit**, at least **2 lessons apart**;
  - it appears while `reviewPressure ≥ 15` (about a full review session of everyday-weight items) and at least 5 reviewable items are due; when the pressure falls below that (a Practice-tab marathon, a long warm-up) it **disappears** and the path goes straight on;
  - it is played like the Practice tab's due review (up to 15 items, `pickPracticeItems`, leeches re-taught, recognition and production by stability) and earns review XP. **Amended 2026-11-29 (Ben: the proven A1 marker did not move):** "by stability" holds for authored exercises too: an item of at least 7 days of stability (`GENERATE_PRODUCTION_STABILITY_DAYS`) is asked by an authored recall exercise first, else by a generated production one, and by an authored recognition exercise only when neither exists (`buildReviewLesson`; the warm-up and the Practice tab build their lessons the same way). Before, any authored exercise came first, and its choices and matches graded a well-known item `hard` (recognition only, §3) at every review, so it was never graded `good` again;
  - **finished** = a `review` session event carrying the `stepId` of the lesson it follows, the same record the section refresh uses (ADR 0009 §3), so it syncs with no new event type and an older client reads it as a plain review; an abandoned review writes nothing and the step stays;
  - while it stands, Continue starts it ("חזרה · N מילים שדוהות") and the path shows it as a row of its own between the two lessons; the next lesson opens when it is finished or when it is no longer needed. Finished review steps stay on the path as done rows.
- This is a path step, not a forced due review before every lesson: it is capped, appears only under real pressure and goes away on its own, which is the case ADR 0009 left open (Ben's word on 2026-10-18 supersedes the 2026-10-07 withdrawal for this capped form only).
- Simulation (a perfect learner, both mechanisms): **15% below target instead of 51%**, about as good as using the Practice tab every day (15%); a review step stood 46 times in 23 units. The warm-up alone gives 30%, the review steps alone 22%.

### 3. Grades that know recognition from recall

A **correct** answer credits an item (whole-text match or constituent) by the kind of exercise that earned it:

| Kind of evidence | Kinds | A correct answer gives |
|---|---|---|
| **Recall** | `tile_build`, `type_ar`, `say_he_to_ar`, `listen_type`, `speak_respond`; dialogue lines with `userTask` `speak` or `tile_build` | `good` (or `easy` / `hard` from latency, as today) |
| **Recognition** | `listen_select`, `read_select`, `translate_select`, `what_would_you_say`, `fill_gap`, `match_pairs`, `tile_build_he`; dialogue `select` lines; story checks | `hard`, and only when nothing in the session gave the item recall evidence |
| **Repetition** (the answer is on screen) | `speak`, `type_translit` | nothing for a clean first-try pass; a pass only after a recognizer miss, or a typo (`almost`), grades `hard` as before |

- **Amended 2026-10-25 (audit decision D4, PLY-02; ENG-02):** "I said it right" on `speak_respond` grades `hard`, as on `say_he_to_ar`, whether or not the model answer was revealed first, and the feedback sheet always shows the model answer after a correct `speak_respond`. A recall kind with alternative answers (`speak_respond.expected`, several `type_ar` answers, `tile_build.alsoAccept`) credits only the alternative the learner gave; when that is not known, only the items all alternatives share.
- **Wrong and `almost` answers grade as today** in every kind (`again` for what the diff blames, `hard` otherwise): failing to recognise is strong evidence, recognising is weak evidence.
- Precedence in a session: wrong (`again`) > almost / weak / slow (`hard`) > fast recall (`easy`) > recall (`good`) > recognition only (`hard`). An item graded by a recall exercise and a recognition exercise of the same lesson gets `good`.
- A lesson's `newItems` still get a card at completion: `good` when the lesson gave no other evidence (the intro card is the first exposure, ADR 0008 §1), whatever kinds tested them.
- **A recognition-only `hard` applies only to a card in FSRS's review state.** For a new or learning card it is applied as `good` (`settleRecognitionGrade`, when the grade is written): `hard` repeats a learning step, so a weak item asked only in recognition (generated reviews below 7 days of stability are) would never graduate. The event log stores the grade as applied.
- **Amended 2026-11-11 (audit SRS-01, SRS-04, C5; decision D10), after rerunning `srs/retention.sim.test.ts` with a mixed grade model:**
  - **Weak evidence never raises difficulty.** A recognition-only `hard` on a reviewed card changes nothing until the card is due (`isDue`); then it applies FSRS's `hard` stability step and keeps the card's difficulty (`review` with `recognitionOnly`; the event's review entry carries `recognitionOnly: true`, so a replay does the same, and an older client reads it as a plain `hard`). On a card that does not exist yet it is still `good`. A due recognition has to move the card: an item under 7 days of stability is reviewed mostly by recognition, and one that never moved would stay due for ever.
  - **No grade at all** for an item that only (a) sits in a missed sentence whose diff did not blame it (an innocent constituent: `weak`), (b) was shown by a hint, or answered right with a whole-exercise hint (ADR 0020 §2, §5), or (c) passed on a re-queued showing of an exercise, which comes after its answer was shown. A new item of the lesson still gets its first card. Any other answer of the session that gives evidence wins over these. "I said it right" and a pass after a recognizer miss stay `hard`, also after a hint (decision D4); so do the words of an `almost` sentence (a typo: effortful recall) and a slow answer.
  - Precedence is now: wrong (`again`) > almost / slow (`hard`) > fast recall (`easy`) > recall (`good`) > recognition only (`hard`, `recognitionOnly`) > nothing.
  - **One FSRS update per item per local day.** A grade on the same local day as the card's last counted review (`sameDay`) changes nothing, except that an `again` brings the due date to a day from now at the latest. Live grading compares the device's local day of `last_review` with the session's day; the replay compares the sessions' `localDay`s (the first review after a baseline always counts). So `reps`, and with it `gradedReviews` (ADR 0012) and `MASTERY_MIN_REPS`, count days, and the FSRS day no longer turns at 02:00 or 03:00 Israel time (UTC midnight).
  - Simulation (365 days, 120 items, true memory kept apart from the scheduler's card; numbers in the test's header): before this change almost every card ended at difficulty 10 (mean 9.3–9.9); after it the mean is 3.1–3.6, the scheduler's R is 2–10× closer to true memory, true retention moves by at most 0.004, and Practice asks for about as many reviews with daily lessons (−2% to +7%) and 18–32% fewer without them.
  - Cards change on the next rebuild from the event log (a sync after a reinstall or a stale cache); until then a stored card keeps the grades it had, which is harmless.
- **Amended 2026-11-29 (Ben: the warm-up kept asking the same words):** a card whose only grade is its first exposure (`reps` 1: in FSRS's review state, since there are no learning steps, but never graded on an answer) counts as never reviewed, so a recognition-only `hard` on it is applied as `good` (`settleRecognitionGrade`). Before this, such a recognition changed nothing until the card was due, so the warm-up's "never graded since its intro" rule (ADR 0012 §4) picked the same items in every lesson for days however often they were answered right, ahead of the items that were really due. That rule now also waits a full day after the intro, since a grade on the intro's own day counts for nothing (`sameDay`).
- Warm-ups, reviews, review steps and the section refresh never use `speak` or `type_translit` (`REVIEW_EXCLUDED_KINDS`): a due item reviewed only by a repetition kind would grade nothing and stay due for ever.
- Consequences: stabilities grow more slowly for items that are only recognised, so they come due sooner, mastery and transliteration fading arrive later and only through recall, and the review load rises. §2 ships before or with this section.

- **Amended 2026-11-30 (Ben: "I know مرحبا and لا well; they come back so often that I answer very fast and tap the wrong button"):** a miss only in recognition exercises (a choice, a match, a gap), with no miss in a recall exercise in the same session, is `again` with `recognitionOnly`. On a card of at least 7 days of stability (`WEAK_MISS_STABILITY_DAYS`) it is a doubt, not a lapse: the card keeps its stability, difficulty and lapses and is due by the next day, where a recall exercise settles it. On a younger card it is a plain `again`. Before this, a right tap in a recognition exercise barely moved a well-known card while a wrong tap was a full lapse, so these exercises could only hurt a word the learner knew. A plain `hard` from before D10 (when every right recognition was written so) now replays with its schedule step and without its difficulty step (`LEGACY_HARD_BEFORE`), and the app rebuilds its cards from the log once (`SCHEDULE_VERSION`). On Ben's log, cards at difficulty 9 or more went from 199 to 81 and well-known words (ADR 0012) from 221 to 257.

### 4. Test-out does not invent knowledge

- A passed test-out (ADR 0008 §6) grades the skipped lessons' `newItems` by evidence: an item the unit test or the checkpoint tested gets the grade that evidence gives (as in any session); an item nothing tested gets a card graded **`again`** (due at once, no lapse: it is a new card).
- **No exercise tests an item whose intro card the learner has not seen** (amended 2026-10-19, after Ben met مش رح in a review step before its lesson). The event log yields the introduced items (`deriveIntroduced`): the `newItems` of every session except the zero-XP lesson events a test-out writes, plus a baseline's cards. A card outside that set, for example an item of a skipped lesson that the unit test graded, is never warmed up and never a generated distractor, and every review (Practice, the section refresh, a review step) shows its intro card before its first exercise and records it in the session's `newItems`, after which it counts as introduced. No stored card needs a repair: the set is derived from the events devices already have. A property test over the course (`apps/mobile/src/data/store/introduced.test.ts`) plays two lessons of every unit, tests out, and checks every review.
- An item whose only grade so far is `again` (`isUnlearned`: one graded review, stability below 1 day) is shown with its `intro_card` before its first exercise in a warm-up, a review, a review step or the section refresh, the way a leech is re-taught (ADR 0008 §2). That covers the untested items of a test-out (never shown) and an item missed in its own lesson (its card comes back once more before it is asked again). The warm-up's intro cards do not count toward its size.

### 5. Calibration in the course-health report

- ADR 0018 §6's learning statistics carry, for warm-up and review answers, the FSRS retrievability the card predicted at the moment of the answer (`r`, two decimals).
- The weekly report gains a line: predicted `R` against the observed first-try success rate, by tier and by kind of evidence (§3). A gap of more than 5 points over at least 300 answers proposes a parameter study (fitting FSRS parameters to the shared review logs), which needs its own ADR.

## Considered and rejected

- **A challenge transform `speak` → `say_he_to_ar` for the speaking skill.** Rejected again for ADR 0017's reason: `promptHe` of a `speak` is free text. §1's authored conversion does the same job with clean prompts, and after it every remaining `speak` holds a new item, where repetition is right.
- **A review offered on the checkpoint's complete screen** (this ADR's first draft). Easy to skip for ever; the simulation's numbers assumed it was always taken. The capped, self-removing review step of §2 replaced it.
- **A fixed review lesson in every unit's content.** Every learner would play it whether they need it or not; the dynamic step appears only for the learner whose queue needs it.
- **A separate productive FSRS card per item** (the classic two-direction cards). It models the two memories properly, but doubles the cards and changes every derived number; §3 gets most of the benefit with one card. Reconsider for tier 1–2 items if §5's calibration shows recognition still inflates recall.
- **Not counting recognition at all.** Comprehension is half of a conversation, and a learner who only hears a word should still see it scheduled; `hard` keeps it in play without calling it known.

## Rollout

1. Content (§1): all units at once, one PR; the coverage check becomes an error in the same PR if every unit passes. Missing Azure clips are generated (`pnpm tts:generate`); no applied ElevenLabs clip may be orphaned.
2. Core (§2, §3, §4): after [ADR 0018](0018-learning-signals.md) step 1 is merged (it changes the same files), one release.
3. §5 with ADR 0018 step 2 (the statistics route) and step 3 (the agent).
