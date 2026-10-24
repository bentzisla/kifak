# Audit: packages/core srs / progress / practice / challenge / signals / sync

Auditor scope: `packages/core/src/{srs,progress,practice,challenge,signals,sync}` and their tests, checked against ADR 0008, 0009, 0012, 0016, 0018, 0019, 0023 (new on origin/main) and docs/01.
Baseline: local `main` c78e4bbb (1.9.66), re-checked against `origin/main` (1.9.80). In scope, origin/main changes only `practice/generate.ts` (spoken forms in `alsoAccepted`), `progress/path.ts` (catch-up `new` status and Continue gate) and adds `progress/catchUp.ts` (ADR 0023). No finding below is fixed on origin/main; line numbers are the local file unless marked (origin).
Tests: `npx vitest run src/srs src/progress src/practice src/challenge src/signals src/sync` = 28 files, 535 tests, all pass (local main).
Method: read every source file in scope, the ADRs, and the app call sites that feed core (`apps/mobile/src/data/store/{challenge,refresh,reviewStep,buildReview}.ts`, `persist.ts`, `sync/rebuild.ts`). I checked the FSRS behaviour against ts-fsrs 5.4.2 (`node_modules/ts-fsrs/dist/index.cjs`: `LongTermScheduler`, `next_state`, `dateDiffInDays`) and with throw-away simulations in the scratchpad (`scratchpad/sim/sim1-3.cjs`, which use the same `enable_short_term: false` parameters as `srs/fsrs.ts`).

Severity counts: **critical 0 · high 1 · medium 2 · low 10 · nit 6**.

The derivation core is solid. Event ordering is a total order, set union is by id, derivations are idempotent and independent of event order, prefs merge per field, the streak is DST-free, the guided-path frontier holds when content is inserted, and the section-refresh / review-step gates are correct for today's content. The real problem is how grades map onto FSRS. Since decision D1 (2026-10-23) that mapping makes FSRS difficulty climb and lapses pile up much faster than the ADRs assume.

---

## Findings

### SRS-01 · FSRS `hard` is used for every kind of weak evidence, which pushes item difficulty up to its 10 maximum and cuts stability growth 4-6x
- **Severity:** high · **Confidence:** high for the mechanism (read in ts-fsrs, reproduced in a simulation); medium for the size of the effect on real learners (the real mix of grades is not measured).
- **Location:** `packages/core/src/srs/fsrs.ts:130-140` (`settleRecognitionGrade`), `fsrs.ts:32` (D1). The sources of `hard` are in `engine/session.ts:717-719` (hinted, retried, self-assessed `say_he_to_ar`), recognition-only outcomes (ADR 0019 §3), `challenge/latency.ts:255-262` (slow answers, choice answers > 12 s) and constituents of wrong answers (audit C5: every constituent gets `hard`).
- **Evidence:** In FSRS `hard` means "recalled with effort". Every `hard` raises difficulty D by `w6·(10−D)/9`, and `good` never lowers it: mean reversion is `w7 = 0.001` per review. The app sends `hard` for at least seven weak signals: a recognition-only correct answer on a review-state card, a hint, a retry, "I said it right", a slow answer, a typo, and being a constituent of a sentence answered wrong for some other reason (C5). Simulation, one tier-1 card graded daily for 60 days:

  | grade mix | S after 60 days | D |
  |---|---|---|
  | always `good` | 205 d | 1.7 |
  | 30% `hard` | 56 d | 9.8 |
  | 3 sessions/day, 30% `hard` | 41 d | 9.8 |

  One recognition-only `hard` the day after an item is introduced moves D from 2.1 to 4.75 for good. An item introduced with `good` and recognised correctly in three more lessons the same day ends at D 7.7 with S unchanged.

  D1 made this worse. Before D1, a card introduced today was still in FSRS's learning state, so `settleRecognitionGrade` turned recognition-only `hard` into `good` for it. Since D1 every graded card is in the review state, so that protection now covers only brand-new cards. The comment at `fsrs.ts:134-135` says the reason for the rule "is gone", but the difficulty side effect remains.
- **Why it matters:**
  - Core words appear in many sentences, so they collect `hard` from unrelated mistakes. Their D saturates within weeks, they rarely reach mastery (S ≥ 30), they keep coming back in section refreshes, and their transliteration fades late.
  - The review load is inflated.
  - This is the opposite of ADR 0019's intent: "recognising is weak evidence" becomes "this word is hard" for good.
  - `retention.sim.test.ts` cannot see it: it grades only `good`/`again` from true recall, one session a day.
- **Best fix:**
  1. Separate "weak evidence" from "effortful recall". Recognition-only correct, hinted items and non-blamed constituents of wrong answers should make **no FSRS update**. If they must count as "used", move only `last_review`, or apply `good` with an elapsed-time guard.
  2. Keep `hard` for genuine effort: typo, slow production, retry, self-assessed speech.
  3. Implement C5 (blame the diff) so innocent constituents are not graded at all.
  4. Pair with SRS-04: one FSRS update per item per day.

  Trade-off: recognition stops adding stability. ADR 0019 §3 already accepts slower growth for recognition-only items, so this needs a short ADR 0019 amendment and a rerun of the simulations (I25).
  Effort M (core grade mapping + engine + tests + sim).
- **Tag:** NEW (amplifies KNOWN C5; relates to I24/I25).

### SRS-02 · Since D1 every same-day `again` counts as a lapse: four failed sessions in one day make a permanent leech
- **Severity:** medium · **Confidence:** high
- **Location:** `packages/core/src/srs/fsrs.ts:32` (`enable_short_term: false`), `srs/leech.ts:6-8`
- **Evidence:** With short-term steps off, ts-fsrs's `LongTermScheduler.reviewState` adds `lapses += 1` on every `again` of a review-state card, including at elapsed 0. A card introduced with `good` and then failed in four sessions on one day ends with **lapses 4** (a leech) and S 0.02. With short-term steps on, the same sequence gives **lapses 0**, because the card was still learning (sim2). Each lesson session writes one grade per item, so a struggling learner who meets a word in a lesson, its warm-up and two later lessons the same day gets there quickly. `srs.test.ts:350` only covers lapses spaced 30+ days apart.
- **Why it matters:** ADR 0008 §2 defines a leech as a word that "keeps being forgotten" across reviews, not one bad afternoon. Combined with SRS-03, the label never goes away: the word is never mastered, it opens every review with its intro card and a recognition exercise, it stays in the "קשות לך" list and it fires remedy cards.
- **Best fix:** Count at most one lapse per item per FSRS day. The cleanest way is to apply only the first grade of an item per day (SRS-04), or to skip the lapse increment when `elapsed_days === 0` and the card already lapsed that day (post-process `review()`). Do it in `review()` so that live grading and `replayCard` agree; old events then replay to the corrected cards automatically. Effort S-M.
- **Tag:** NEW (side effect of D1 / audit C3).

### SRS-03 · A leech is a leech forever: lapses never decrease, so a recovered word is never mastered and is re-taught in every review
- **Severity:** medium · **Confidence:** high
- **Location:** `srs/leech.ts:6-8` (`lapses >= 4`), `srs/mastery.ts:28` (`!isLeech`), `signals/hard.ts:12-15`, `signals/remedy.ts:130-131`. App: `apps/mobile/src/data/store/buildReview.ts:40` puts every leech into the review's `leeches` set; `store/challenge.ts:127` puts every leech into the remedy triggers.
- **Evidence:** `lapses` is cumulative in FSRS. Once it reaches 4, `isLeech` stays true even at S = 300 days and R = 0.99. `mastery.test.ts:111` pins "a leech is never mastered".
- **Why it matters:** A word the learner has since learned well keeps paying for it:
  - It is shown with its intro card and a recognition-first exercise in every Practice/refresh/review step that picks it.
  - It is never skipped by the section refresh (ADR 0012).
  - It is listed as hard and keeps re-arming its remedy card.

  That breaks ADR 0016's "honest picture of ability".
- **Best fix:** Make leech a current state, not a history. For example `lapses >= 4 && stability < 21` (the translit-fade threshold), or `lapses >= 4` with a lapse in the last N graded reviews, derived from the event log. Effort S, plus an ADR 0008 §2 / 0012 note.
- **Tag:** NEW

### SRS-04 · Same-day reviews: the FSRS day is a UTC calendar day, and same-day credits add `reps` without adding stability
- **Severity:** low · **Confidence:** high
- **Location:** `srs/fsrs.ts:85-92` (passes wall-clock instants to ts-fsrs, whose `dateDiffInDays` compares UTC dates), `srs/neglect.ts:15-22` (`gradedReviews = reps − 1`), `srs/mastery.ts:23`.
- **Evidence:** In Israel the FSRS day changes at 02:00/03:00 local. A 23:30 lesson and a 01:30 lesson are "the same day", so S does not grow. Every same-day credit still increments `reps`. An item met in four sentences of its own lesson therefore has `gradedReviews = 3`, its neglect boost has mostly gone on day one, and `MASTERY_MIN_REPS = 4` is reached from one day's sentences. ADR 0012 calls constituent counting intended, but its numbers assume one graded review per day.
- **Why it matters:** The neglect ranking and the mastery rep threshold measure exposures, not spaced reviews. The UTC boundary also makes the SRS-02 and SRS-01 effects depend on time of day.
- **Best fix:** Collapse to one FSRS update per item per local day (the first grade that day; a later `again` only pulls `due` forward to +1 day). Pass the learner's local day into replay, which events already carry as `localDay`. Count `gradedReviews` as distinct days. Effort M (touches replay, so cards change on the next rebuild; one-off acceptable).
- **Tag:** NEW

### SRS-05 · The warm-up picks exactly `max` items before checking that an exercise can be built, so an unbuildable item shrinks the warm-up
- **Severity:** low · **Confidence:** medium (how often an item cannot be built is not measured)
- **Location:** `practice/warmup.ts:65-66` (`pickWarmupItems(..., max)`, then `buildReviewLesson`)
- **Evidence:** ADR 0009 §2 (amended 2026-10-07): "A review also passes over any other item it cannot build an exercise for and takes the next one." The app does this for reviews (`reviewableOf`) but not for warm-ups. An item with no authored exercise in the played lessons, too few distinct distractors, or every candidate blocked by `notIntroduced`/`learned` yields nothing, and the warm-up has fewer than the 3-8 exercises ADR 0019 §2 sized it for.
- **Best fix:** Rank all eligible items (`pickWarmupItems(..., 15)`), build for the top N, and refill from the next ranked items until `max` real exercises exist, as `reviewableOf` does. Effort S.
- **Tag:** NEW

### SRS-06 · Review-step and section-refresh records share one namespace and are told apart only by path position; a lesson appended to u29 reinterprets the end-of-path refresh
- **Severity:** low · **Confidence:** medium-high
- **Location:** `progress/reviewStep.ts:51-57` (`doneReviewSteps`), `progress/sectionRefresh.ts:20-33` (`sectionBoundary`), `sync/completion.ts:85-93`
- **Evidence:** Both records are "a `review` session carrying a lesson/checkpoint `stepId`". On origin/main u25–u29 have no checkpoint, so a learner at the end of the path records the section-4 refresh on `lesson:u29.l<last>`. ADR 0023 lists U29 words for catch-up lessons, which are appended at the end of the unit. Once one ships, `lesson:u29.l<last>` is followed by another u29 lesson, so `isReviewStepSlot` is true and the old refresh record counts as a **finished review step**: it uses one of the 2 per unit and the gap rule, and is drawn as a done row. The new end of path then asks for another refresh.
- **Best fix:** Tag the purpose in the event without a wire change. For example, give the refresh's synthetic lesson id a prefix (`review.refresh.*` vs `review.step.*`), or add an optional `reviewPurpose` field to `SessionEvent` (strict Zod on the Worker, so deploy first). Alternatively treat a record as a review step only when its timestamp is before the step's next lesson was completed. Add a content-update property test. Effort S-M.
- **Tag:** NEW

### SRS-07 · Catch-up lessons move a unit's voice capture away from its real-life finale in units without a story
- **Severity:** low · **Confidence:** high
- **Location:** `progress/voice.ts:24-31` (`voiceCaptureOf`: "the last `speak_respond` of its last lesson that has one")
- **Evidence:** On origin/main u02, u05, u06, u07 and u08 have catch-up `l6`/`l7` intro lessons containing a `speak_respond`. The kept recording (ADR 0016 §4) therefore moves from the `l5` real_life conversation to a short catch-up exercise. A learner past the unit records only if they play the catch-up lesson.
- **Best fix:** Prefer the last `real_life`/`story` lesson's final `speak_respond`, else the last lesson (or mark the capture in content). Effort S.
- **Tag:** NEW

### SRS-08 · "What you can do" counts a unit with an unplayed catch-up lesson as completed
- **Severity:** low · **Confidence:** medium (product intent)
- **Location:** `progress/measures.ts:66-73` (`completedUnitIds`: every step behind the frontier)
- **Evidence:** `newBefore` lessons are behind the frontier, so a unit whose catch-up lesson was never played is "complete" and its can-do lines show. ADR 0023 §5 caps the level for exactly this case.
- **Best fix:** Accept `newBefore` (as `PathState` now carries it, origin) and exclude units with an open catch-up lesson that teaches words. Effort S.
- **Tag:** NEW

### SRS-09 · Playing two catch-up lessons of a past unit can offer a test-out over the remaining catch-up lessons
- **Severity:** low · **Confidence:** medium
- **Location:** `progress/testout.ts:111-136` (`testOutOffer`)
- **Evidence:** The offer needs only that the last two device runs are consecutive lessons of one unit with ≥ 95% accuracy and ≥ 50% production, and that the unit still has incomplete lessons. u12 on origin/main has four catch-up lessons (l7-l10). Playing l7 and l8 well offers a unit test whose pass completes l9 and l10 with `again` cards (ADR 0019 §4). After that `catchUpGate` (origin `progress/catchUp.ts`) no longer sees those lessons, because they are not in `newBefore`. The catch-up words become test-out words: shown only through review re-introductions.
- **Best fix:** Do not offer test-out for a unit whose frontier is past it (`unit's last step index < nextIndex`), or exclude `newBefore` lessons from `skips`. Effort S.
- **Tag:** NEW

### SRS-10 · Challenge state and latency medians are device-local, not in the event log as ADR 0008 §4 says
- **Severity:** low · **Confidence:** high
- **Location:** `challenge/controller.ts` (state shape). App: `apps/mobile/src/data/deviceState.ts:25` (`challenge_state` kv), `persist.ts:286-289`
- **Evidence:** ADR 0008 §4: "The window is the last 30 graded first tries per skill, stored in the session events." `ReviewEntry.kind/skill/latencyMs` are never written (C6), and the window lives in kv. A second device, a reinstall or a guest-to-account switch starts every skill at level 0 with no medians.
- **Best fix:** Either amend the ADR to say "device-local", or derive the window from the event log by writing per-session `skillOutcomes` into the session event (optional field, Worker first). Effort S (doc) / M (sync).
- **Tag:** NEW (adjacent to KNOWN C6)

### SRS-11 · Residual of C4: the baseline is chosen by raw `reps`, dropping the other device's later reviews made before that baseline
- **Severity:** low · **Confidence:** high for the mechanism; low likelihood
- **Location:** `sync/cards.ts:47-58, 75-118`
- **Evidence:** Suppose device A writes a baseline at T0 (X has reps 3) and syncs 10 sessions grading X, and device B then writes a baseline at T5 where X has reps 4. B's baseline wins (4 > 3) and every review of X before T5 is skipped, so A's ten reviews are lost. Baselines are written only for legacy pre-event-log installs (`persist.ts:499`), so this now needs two legacy devices.
- **Best fix:** Compare the *replayed* card (baseline plus the reviews after it), or replay from the earliest baseline and skip only reviews from the same device. Document it as accepted otherwise. Effort S.
- **Tag:** KNOWN (C4, residual)

### SRS-12 · Derivation cost grows with the whole log: full FSRS replay on every stale rebuild, several re-sorts, and the incremental path unused
- **Severity:** low · **Confidence:** medium (measured on desktop Node only)
- **Location:** `sync/cards.ts:75-118` (the `itemIds` option is used by no caller), `sync/completion.ts`/`activity.ts` (each `derive*` calls `canonicalEvents` and sorts again), `sync/completion.ts:126-137` (`deriveIntroduced` sorts although a set union needs no order). App: `sync/rebuild.ts:96-123`, `store/progress.ts:237` (`loadDerivedSignals` reads the whole log after every session).
- **Evidence:** ts-fsrs `next()` costs about 3 µs on desktop V8 (100k calls in 302 ms). Hermes has no JIT, so it is likely 10-30x slower. The Worker allows up to 100,000 events per learner, about 20 reviews each, so a heavy multi-year log means seconds of replay inside one DB transaction on each stale sync.
- **Best fix:** Replay only the items touched by pulled events (`itemIds`, already tested), sort once in `rebuildCaches` and pass the canonical array down, and drop the sort in `deriveIntroduced`. Effort S.
- **Tag:** NEW

### SRS-13 · Lessons a test-out completed count as "lessons completed" for warm-up eligibility and the section refresh
- **Severity:** low · **Confidence:** high
- **Location:** `srs/neglect.ts:51-58` and `srs/refresh.ts:34-43` (fed by `lessonProgress[].completedAt`). App: `persist.ts:428` (`recordLessonCompletion` for skipped lessons)
- **Evidence:** A unit test that skips four lessons adds four `completedAt` entries at the same instant. Every item reviewed before then is four lessons "older", towards both the 20-lesson unused rule and the 3-lesson warm-up rule. ADR 0009 §3 counts lessons "completed".
- **Best fix:** Feed `lessonCompletedAt` only from played lessons (exclude `isTestOutCompletion` events, which the event log already marks). Effort S.
- **Tag:** NEW

### SRS-14 · Remedy triggers never decay: the second automatic showing fires 7 days later on the same old mistakes
- **Severity:** nit · **Confidence:** high
- **Location:** `signals/remedy.ts:116-131`
- **Evidence:** The section mistake counts are not limited to "since the last showing". Leeches are permanent (SRS-03), so both showings happen even if the learner has not erred since.
- **Best fix:** Count only mistakes after the card's last showing. Effort S.
- **Tag:** NEW

### SRS-15 · The generated exercise falls back to `type_translit`, a kind reviews must never use
- **Severity:** nit · **Confidence:** high (latent)
- **Location:** `practice/generate.ts:279, 354-358` (also `canHear` at :343 is always true after `isReviewableItem`)
- **Evidence:** ADR 0019 §3: warm-ups and reviews never use `speak`/`type_translit`, because a clean pass grades nothing and the item stays due. The fallback fires only if the course disables `say_he_to_ar` (or `type_ar` with speaking off). Today both are enabled.
- **Best fix:** Fall back to a recognition select instead, and remove `canHear`. Effort S.
- **Tag:** NEW

### SRS-16 · Dead exports and duplicates
- **Severity:** nit · **Confidence:** high
- **Location and evidence:**
  - `srs/importance.ts:31` `targetRetention`, `progress/reviewStep.ts:83` `unitOfReviewStepId`, `progress/xp.ts:70-95` (`HISTORY_RANGES`, `dailyXpSeries`, `historyXpSeries`) and `progress/path.ts:145` `completeStep` have no caller outside core tests (`completeStep` is only named in a comment in `persist.ts:230`).
  - `progress/measures.ts:65` re-implements `unitOfStep` (C13 residual).
- **Best fix:** Delete them, or use `unitOfStep`. Effort S.
- **Tag:** KNOWN (C13 residual) / NEW

### SRS-17 · `catchUpLevelCap` compares unit ids as strings (origin)
- **Severity:** nit · **Confidence:** high
- **Location:** origin/main `progress/catchUp.ts` (`LEVEL_LAST_UNIT[lv]! >= unit`)
- **Evidence:** This is correct for `u00`-`u99` only (`'u100' < 'u24'`). The syllabus ends at U82, so it is latent.
- **Best fix:** Compare numbers. Effort S.
- **Tag:** NEW

### SRS-18 · The voice recording cap can be exceeded by `first` recordings
- **Severity:** nit · **Confidence:** high
- **Location:** `progress/voice.ts:55-75`
- **Evidence:** Only `latest` recordings are pruned. With the 83 units of the syllabus, `first` recordings alone exceed `VOICE_MAX_FILES = 50`, so the cap is not a cap.
- **Best fix:** Document it, or raise or derive the cap from the unit count. Effort S.
- **Tag:** NEW

### SRS-19 · `learningReport` does not deduplicate events
- **Severity:** nit · **Confidence:** high
- **Location:** `progress/report.ts:58-87`
- **Evidence:** Every other derivation uses `canonicalEvents`/`uniqueEvents`. Here a duplicated event id would double-weight the week's accuracy. The stores key events by id, so this is latent.
- **Best fix:** `uniqueEvents(events)`. Effort S.
- **Tag:** NEW

---

## Missing tests

- Several sessions on one day for the same item: lapses, difficulty and stability (SRS-01, SRS-02, SRS-04). Nothing pins lapses per day or D after recognition-only `hard`.
- Leech recovery (SRS-03): a test today pins the permanent behaviour.
- `retention.sim.test.ts` and `mastery.test.ts` model only `good`/`again` and one review per day. A run with the realistic grade sources (recognition `hard`, C5 constituents, hints, slow answers) would expose SRS-01 and give I25 its answer.
- Content-update property test across `derivePath` + `sectionRefreshGate` + `reviewStepGate` + `testOutOffer`. Insert a lesson at the end of the last unit, insert catch-up lessons behind the frontier, remove a lesson, and check that recorded refreshes and review steps keep their meaning (SRS-06, SRS-09).
- Warm-up refill when the top-ranked items cannot be built (SRS-05).

## Checked and found sound (no finding)

- **Event handling:** total order (`compareEvents`); set union by id; every `derive*` is independent of input order and duplicates (except SRS-19).
- **Prefs:** per-field LWW with id tie-break, whitelisted keys, `__proto__` safe.
- **Streak and days:** `deriveStreak` equals folding `recordActivity`; legacy-streak merge; day arithmetic via UTC civil dates (DST-free); `displayStreak` with a clock moved back.
- **XP:** XP v2 constants match ADR 0008 §5 and ADR 0020 §5 (hint cancels +5); baseline XP max-per-day (never inflates).
- **Path and gates:**
  - `derivePath` frontier and `newBefore` (content inserted behind the learner never moves them).
  - Section boundary / gate / `stepOpens`, end-of-path, older installs not sent back.
  - Review-step slot, cap 2/unit, gap 2, pressure ≥ 15 and ≥ 5 buildable items (ADR 0019 §2).
  - Continue priority (refresh > review step > catch-up on origin > step).
- **Warm-ups and scheduling:**
  - `warmupSizeFor = clamp(3 + round(P/15), 3, 8)`.
  - Review pressure Σ w/1.5 with float rounding.
  - `isDue` 60-day rule; `isMastered` matches ADR 0012 §1.
  - The `unusedItems` mastered filter + `rankByNeglect`; warm-up eligibility (due, or never graded and 3 lessons old, never mastered).
- **FSRS adapter and test-out:**
  - D1 itself works as intended: first `good` is due in 3 days, tier schedulers are cached, a clock moved back is clamped.
  - Grades are stored "as applied", so live and replay agree.
  - Test-out writes `again` for untested items and `deriveIntroduced` excludes zero-XP test-out events.
- **Signals:** confusion-pair window, retirement, `partnersOf` null-prototype; remedy picking order and gaps.
- **Generated exercises:** never produce new Arabic/Hebrew strings; distractors are distinct in meaning and Arabic.

## Improvement ideas

1. **One FSRS update per item per local day** (the first grade), with a same-day `again` only pulling `due` to +1 day. This fixes SRS-02 and SRS-04, halves the D ratchet of SRS-01, and cuts replay cost.
2. **A three-way evidence mapping:**
   - recall → `good`/`easy`/`hard`;
   - recognition-only and non-blamed constituents → no FSRS update (but count as "used" for the refresh by a derived `lastSeen`, not `last_review`);
   - failure → `again`.

   Validate with the simulation and then with ADR 0019 §5 calibration (I24).
3. **Leech as a state** (recent lapses + low S), and a "recovered" moment the learner can see (ADR 0016: honest ability).
4. **Fit FSRS parameters** to the app's own logs once ADR 0018 step 2 exists. The defaults assume Anki-style self-grading, not this grade mix.
5. **Review pressure weighted by `(1 − R)`.** Items made due only by the 60-day rule (R ≈ 0.95) count as much as overdue ones. For long-term learners that keeps pressure ≥ 15, so review steps and 8-exercise warm-ups would stand almost permanently.
6. **Incremental derivation** (`itemIds`) and a single canonical sort per rebuild (SRS-12).
7. **Sync the challenge window** through a session-event field, so levels follow the learner across devices (SRS-10).
