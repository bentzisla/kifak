# ADR 0008 · Retention engine (everyday words first) and challenge engine (no "playing the app")

- Status: **accepted** (Ben, 2026-10-05). Amended by [ADR 0009](0009-refresh-unseen-items.md) (what counts as due; the due review before Continue is gone, replaced by the section refresh) [ADR 0012](0012-mastery-aware-repetition.md) (mastered items) and [ADR 0019](0019-recall-and-review-capacity.md) (grades by kind of evidence, warm-up size by review pressure, test-out cards by evidence).
- Amended by: [ADR 0009](0009-refresh-unseen-items.md), [ADR 0012](0012-mastery-aware-repetition.md), [ADR 0017](0017-say-he-to-ar.md), [ADR 0018](0018-learning-signals.md), [ADR 0019](0019-recall-and-review-capacity.md), [ADR 0020](0020-contextual-glosses-and-hints.md), [ADR 0037](0037-known-words-and-review-load.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [ADR 0002](0002-v1-reliability-first.md):
  - "SRS reviews injected into lessons, generated exercises" → allowed as specified in §2 and §3;
  - "per-item transliteration fading" → allowed as in §4;
  - "placement test, section tests" → test-out as in §6.

  Amends [ADR 0003](0003-typing-speech-guided-path.md) §3 (Continue priority, checkpoint gate) and docs/05 (`importance` field). Everything else in 0002/0003 still holds. §2's extra practice and §3's warm-up picking are amended by [ADR 0012](0012-mastery-aware-repetition.md) (mastered items last / never before due; warm-ups rank by neglect with flattened tier weights).
- Plan: [docs/plans/2026-10-next-level.md](../plans/2026-10-next-level.md) §4–§5.

## Context
The 2026-10 audit found that 162 of 447 taught items never enter spaced repetition, and that reviews pick by "most overdue" with no notion of how useful a word is. The app also rewards replays and skipping. Every lesson earns at least 10 XP, a checkpoint "passes" at 0%, and nothing gets harder for a learner who finds everything easy. These are the patterns critics fault gamified language apps for. The product goal (00-vision) is speaking everyday Palestinian Arabic as fast as possible.

All rules below are **pure functions in `packages/core`** (time passed in), deterministic and unit-tested. Thresholds are constants in one file per module, so tuning them is a one-line change.

## Decision

### 1. Every taught item is scheduled
- When a lesson is completed, every id in `lesson.newItems` gets an FSRS card. The grade comes from in-lesson evidence when there is some; otherwise it is `good` (first exposure).
- Sentence exercises credit their **constituent lexicon items**, found by token matching (as in `text/word-gloss`). A correct answer gives `good` to each item. A wrong answer gives `again` to the items the diff blames, or `hard` to all of them when there is no diff.
- Reviews only grade items that already have a card, and only use exercises from lessons the learner has played whose items are all learned.

### 2. Importance tiers and weighted scheduling
- `LexiconItem.importance?: 1 | 2 | 3 | 4 | 5`, where 1 is everyday core and 5 is rare. A missing value counts as 3.
- `tools/importance` drafts the values from course usage: the number of lessons, exercises and dialogue lines using the item, its kind, and the 07-syllabus core frames. A native reviewer confirms the tier-1 list.
- **Amended 2026-10-25 (audit CX-01):** course reuse alone made core words rare (إمّي, سنة, ناس at 5) and late niche words core (مكيّف at 2), so the level word lists of ADR 0022 come first: a word listed at A1 is tier 1–2, at A2 tier 2–3, a word in no list never better than 3, grammar always 3; reuse orders items within those bands, and chunks and frames keep their reuse tier. The whole lexicon was re-tiered with `--write --force` once; the validator warns on an A1 word whose item is tier 4–5.
- The validator warns when the field is missing (warning, not error, until every unit has it).

| Importance | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| FSRS target retention | 0.93 (0.95 until ADR 0037) | 0.93 | 0.90 | 0.87 | 0.85 |
| Priority weight `w` | 3 | 2 | 1.5 | 1 | 0.7 |

- **Picking:** due items are ranked by `w × (1 − R(now))`, where R is FSRS retrievability, instead of "most overdue".
- **Review pressure** = Σ `w/1.5` over due items. With only tier-3 items this equals the due count, so the ADR 0003 threshold carries over. Continue starts a review when review pressure ≥ 10. **Withdrawn:** Continue never starts a due review any more (ADR 0009 §2, 2026-10-07); review pressure now only ranks and counts due items. What forces repetition instead is the section refresh ([ADR 0009](0009-refresh-unseen-items.md) §3), and an item not reviewed for 60 days is due (ADR 0009 §1).
  - This was a **soft cap**: the next lesson could always be opened from the path.
- **Leeches:** an item with ≥ 4 lapses is re-taught. Its intro card is shown again inside the next review, followed by an easier (recognition) exercise.
  - **Amended 2026-11-01 (audit SRS-02, SRS-03; decision D10):** a leech is a current state: ≥ 4 lapses **and** stability under 21 days (`LEECH_RECOVERED_STABILITY_DAYS`), so a word learned well again stops being re-taught and can be mastered. A lapse is counted at most once per FSRS day: an `again` on the day of the card's last review adds none (without short-term steps, D1, four failed sessions in one afternoon made a permanent leech). Both live in core's `isLeech` and `review`, so replayed cards follow them too.

### 3. Generated single-item review exercises
- An item with no usable authored exercise gets one generated exercise. These use **existing kinds and components only**, built from lexicon data:
  - `listen_select`: audio of the item → choose its Hebrew meaning;
  - `translate_select`: Hebrew meaning → choose the Arabic;
  - `type_translit`: Arabic → type the transliteration.
- Distractors are learned items of the same kind (and `pos` when present), with distinct meanings.
- **No new Arabic or Hebrew string is ever produced**; only existing `text` and `he[0]` values are recombined. Deterministic from a seed.
- **Interleaving:** a lesson opens with up to **3 due review exercises** (highest priority first) when any are due, except the learner's first lesson of the course.

### 4. Challenge controller (desirable difficulty)
- A rolling first-try accuracy is kept per skill: **recognition** (select kinds, match), **production** (tile, type), **listening** (listen_*), and **speaking** (speak*, self-graded speaking counts at half weight). The window is the last 30 graded first tries per skill, stored in the session events.
- **Challenge level 0–3** per skill:
  - escalate one level when accuracy > 0.90 over ≥ 12 samples;
  - ease one level when accuracy < 0.65 over ≥ 8 samples;
  - the target band is **75–85%**.
- **Transforms** use the same authored answers, and are whitelisted and tested on every lesson:

  | Level | Transform |
  |---|---|
  | ≥ 1 | `translate_select` → `type_ar` (answers = the correct option's `ar`, its `heTranslit` as `answersTranslit`, `byGender` as `answersByGender`). `type_translit` would show the answer, so it is not used |
  | ≥ 1 | `listen_select` → `listen_type` when the prompt is an item with an Arabic `text` |
  | ≥ 2 | `tile_build` → `type_ar` (answers = answer.ar and alsoAccept), except a long answer (below) |
  | ≥ 1 (production) | word-bank distractors halved (first half kept) |
  | ≥ 3 | slow-audio button hidden until the first wrong answer |

  Easing reverses them, and adds the item's intro card before a re-queued exercise.
- **A long answer keeps its support** (Ben, 2026-10-20, option B, after the u24.l4 report): `tile_build` → `type_ar` and `translate_select` → `type_ar` are skipped when any form of the answer has more than 5 words or more than 3 lexicon items (`LONG_ANSWER` in `packages/core/src/challenge/transforms.ts`; items are counted once per word: matched items laid over the answer longest first, grammar items not counted). A long `tile_build` keeps its tiles (the distractors are still halved), a long `translate_select` stays a choice. On the 2026-10-20 course that is 23 of 307 `tile_build` and 5 of 49 `translate_select`. `listen_select` → `listen_type` keeps its own limit (`LISTEN_TYPE_MAX_WORDS`).
- Exercises in `real_life` (story) lessons are never transformed: their `translate_select` questions are comprehension questions with many valid answers, not translations.
- **Transliteration fading:** when the global transliteration setting is "auto" (null), an item's transliteration is hidden once its FSRS stability is ≥ 21 days. A tap reveals it. An explicit on or off setting always wins.
- **Settings → "challenge":** adaptive (default) or gentle (never above level 0).

### 5. Grading and XP that reward learning
- **Latency-aware grades:** the UI passes `shownAt` and `answeredAt`.
  - A first-try correct production answer faster than 0.5 × the learner's median for that kind → `easy`.
  - Correct but slower than 2.5 × the median, or a first-try correct choice answer after more than 12 s → `hard`.
- **XP v2:**
  - **Lesson:** 10 + 5 for 100%, + 1 per first-try-correct production exercise (max +5).
  - **Replays:** replaying a lesson completed less than 24 h ago with ≥ 95% earns **2 XP**.
  - **Review:** `clamp(round(items reviewed × accuracy), 2, 20)`.
  - **Checkpoint:** a pass earns 15, a fail 5.
  - Accuracy cannot be raised by skipping (BUG-07).
- **Checkpoint gate:** the checkpoint score is the share of user lines correct on the first attempt. **≥ 70% passes** and advances the path; below that, the path stays, retries are unlimited, and a targeted review of the missed lines' items is offered.

### 6. Test-out (fast track)
- Two consecutive lessons of a unit at ≥ 95% first-try, with production ≥ 50% of the graded exercises, offer "jump ahead":
  - if the unit has a checkpoint, to the checkpoint;
  - otherwise, to a **unit test**: 12 authored production exercises from the unit's lessons, passing at ≥ 85%. It earns XP like a checkpoint (15 for a pass, 5 for a fail) and is never transformed.
- Passing completes the unit's remaining lesson steps, and their `newItems` get cards graded `good`.
- A placement test for new learners is later.

### 7. Honest metrics
Profile, Lesson Complete and the friends pane show:
- words strengthened (items whose R rose this session or week),
- core-word retention (average R of tier-1 learned items),
- production share,
- the accuracy band.

XP and streak stay, but the learning numbers come first.

## Consequences
- docs/05 gains `importance`. `packages/content-schema` and `tools/validate-content` mirror it.
- `packages/core` gains `srs/` and `practice/` (written here as `retention/`) and `challenge/`, and the engine accepts `transforms`, `warmup` and timing inputs.
- Personal FSRS parameter optimisation (from the learner's own review log) is a later spike.
- Native reviewers get a new, short task: confirm the tier-1 core list.
