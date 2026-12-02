# ADR 0027 · CEFR levels: one definition, two markers, and what a level means

- Status: **accepted** (Ben, 2026-11-07, project thread "Align the app's levels with CEFR": "מקבל את ההמלצות שלך לחלוטין", with a double scale and a can-do description per level added; §6 the same day, on the decision card "מה לעשות עם מקטעים 8 ו-9 שמסומנים C1 ו-C2?": "עד B2, ואז העמקה").
- Amends: [ADR 0006](0006-full-syllabus-to-c2.md) (§6: the syllabus past B2 is deepening, not C1–C2), [ADR 0005](0005-learner-feedback-explanations-levels.md) (the level map: two markers, no hours), [ADR 0022](0022-level-vocabulary-standard.md) (`verifiable` in the level list; its section deadlines become the app's level boundaries), [ADR 0023](0023-catch-up-lessons.md) §5 (the cap now uses the same boundaries as the scale).
- Amended by: [ADR 0034](0034-conversation-first-order.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Builds on: the CEFR review of 2026-11-07 ([report](https://claude.ai/artifact/HC5n2XfkKvVuimkaFuXF1q)): the content of U01–U16 covers A1 and U17–U24 covers A2 in speech, but the app showed each level one boundary early, counted 60 hours for what the path teaches in about 4, and measured nothing.

## Decision

### 1. One definition of a level

A learner reaches a level when the course has taught the section that completes it (ADR 0022 §2): **A1 at the end of U16, A2 at the end of U24, B1 at the end of U42, B2 at the end of U62**; B2 is the top (§6). The scale's section bands (`SECTION_BANDS`, `packages/core/src/progress/level.ts`) follow it: Section 1 0 → 0.5, Section 2 0.5 → 1, Section 3 1 → 2, Section 4 2 → 2.5, Section 5 2.5 → 3, Section 6 3 → 3.5, Section 7 3.5 → 4; Sections 8 and 9 are not mapped (§6). The section labels in `content/course.yaml` (`cefr`) say what each section's material is: Pre-A1, A1, A2, A2+, B1, B1+, B2, and none for Sections 8 and 9 (§6). The catch-up cap of ADR 0023 §5 (`LEVEL_LAST_UNIT`) already used these boundaries; scale and cap now agree.

### 2. Two markers on one scale

The level map (`/level`, `LevelCard`) draws one Pre-A1 → B2 scale with two markers, one inside the other:

- **The material** (`levelEstimate`): how far the lessons the learner finished reach on the scale, held back by unplayed catch-up lessons as before. Shown with the number of words and phrases learned. Where the level's word list still has words no lesson teaches yet (`catchUp` or a late `plan`), the map says how many.
- **Proven** (`provenLevel`, `packages/core/src/progress/proven.ts`): what the app can vouch for. A level's word from `content/reference/level-vocab.yaml` is proven when one of its items was graded `good` or `easy` (first try, no hint, no lenient pass: ADR 0019 §3, ADR 0020 §3) in any session after the one that introduced it (a lesson, a review, a warm-up, a unit test or a checkpoint; the unit test is the in-app test), and its card is not fading now (retrievability at least `CORE_AT_RISK_R`). A card carried in by a baseline in the Review state counts as graded. A level is proven when 90% of its words are; between levels the marker moves with the share. Words no lesson teaches yet count against the level, so a gap in the course is never proven. Only levels listed under `verifiable` in the level file (their list is complete: A1, A2 and, since 2026-11-26, B1) can be proven; the marker stops at the first level without one.

**Amended 2026-12-02 (bug hunt of 2026-11-29):** the right answer must also come on a later local day than the item's introduction. A recall 20 minutes after the lesson, in a warm-up or a review that same day, is still short-term memory and proves nothing; the same holds for the spoken evidence of §2a. An item with no introduction in the log (a test-out, a baseline) counts on any day. On Ben's log this took 11 of 652 proven items and 2 A2 words (133 → 131); A1 did not move.

The level label at the top is the material's level; the proven level is shown beside it with its own words ("מוכח"). Friends keep seeing the material's level (the server has no grades).

### 2a. The speaking part of the proven marker (amendment, 2026-11-26; [ADR 0028](0028-volume-input-and-pace-to-b2.md) §5)

Words answered are not words said. From B1 on a level is proven only when all three hold:

- 90% of its words are proven as in §2;
- half of its words (`PROVEN_SPOKEN_SHARE`) were **said aloud from memory**: a `say_he_to_ar` exercise or a dialogue `say` line, heard by the device recognizer and passed on a first try with no hint, in a session after the one that introduced the item, on a card that is not fading (`spokenItems`). "I said it right" does not count (it already grades `hard`, ADR 0017 decision 1), and neither does the typed answer that replaces the exercise when speaking is off;
- the checkpoint of the section that completes the level (U42 for B1, U62 for B2) is behind the learner on the path.

The marker moves toward the level with the smaller of the two shares, and stops at 95% of the way while only the checkpoint is missing.

A1 and A2 ask for neither (`PROVEN_SPEECH_FROM = 'B1'`): the app recorded nothing about what was said before this amendment, so asking there would take the marker from every learner without their having forgotten anything. The level map shows the count of words said aloud at every level (`level-spoken`), so the learner sees it grow before B1 asks for it. Which levels ask is Ben's choice (2026-11-26: B1 and up only).

How it is recorded: the session's review entry of such an item carries `skill: 'speaking'`, a field the wire format already had and the app did not write. No schema change; an older app ignores it.

Known limit: a learner whose device has no recognizer (the web app, a denied microphone) cannot be proven at B1. That is what "the app can vouch for" means; the map says what is missing.

### 3. What a level means

For the level the learner is in (and any level tapped on the map), the map shows what a speaker at that level can do, from the CEFR self-assessment grid for listening, spoken interaction and spoken production, written for spoken Palestinian Arabic, and one paragraph on what it means for a Hebrew speaker who learned it in Israel. The texts are in `apps/mobile/src/features/learn/levelFormat.ts` (`CAN_DO`, `IN_ISRAEL`). They are descriptions, not promises: the proven marker is the only claim the app makes about the learner.

### 4. Time, not hours

The map no longer counts guided-study hours (`CUMULATIVE_HOURS` is removed). The time to the next level and to B2 is the lessons left on the path at the learner's pace (5 minutes a lesson, `XP_PER_GOAL_MINUTE`), and the map says that a real level also needs conversation outside the app. docs/07 §7 keeps the syllabus's own estimate of total hours with outside practice.

### 5. Wording

"הרמה שהגעת אליה" becomes "החומר שסיימת"; the note that the scale is CEFR for speech and that the material is not a test is always visible, not behind a toggle; B1's name on the ladder is "מסתדר ברוב המצבים" (CEFR B1 is familiar topics, not "the world").

### 6. The app's claims stop at B2

C1 and C2 are near-native command: effortless understanding of almost anything heard, fine shades of meaning, register and humour on demand (CEFR global scale). They take on the order of 1,000–1,200 guided hours plus years of real conversation, include reading and writing (out of scope, ADR 0001), and are judged on exactly what no reviewer can check here today (ADR 0024). A short-lesson app cannot credibly promise them. So:

- `LEVELS` ends at B2; no screen, label or estimate names C1 or C2.
- Sections 8 and 9 stay in the syllabus (docs/07, ADR 0006) as **deepening** (העמקה): accents, registers, Hebrew inside Arabic, idioms, humour, fast speech, media. Their `course.yaml` sections carry no `cefr` and their titles say "העמקה"; they add nothing to the scale (`SECTION_BANDS` does not map them, as Section 0).
- docs/07 keeps the content of U63–U82 and its own targets as a plan; the CEFR column and headers say "past B2" instead of C1/C2, and checkpoint CP9 is "a deepening checkpoint", not a C2 assessment.

## Consequences

- A learner's displayed level drops by up to one boundary on update (a learner at U20 goes from A2 to A1). The "What's new" entry says why.
- The proven marker is honest only as far as the level list is: it is a draft until a native teacher checks it (K36).
- B1 is `verifiable` since 2026-11-26: its list holds the words u25–u33 already teach and the words planned for u34–u42 (docs/07 §5). The planned words count against B1 until their units are written, so no learner is proven at B1 before then; the marker now moves past A2 with the share of B1 words proven.
- Recommendation 6 is built (2026-11-11, 1.10.28): Section 4's checkpoint is u32's, and each section checkpoint (u08, u16, u24, u32) has one unscripted turn (`open`, schema 8, docs/05 §2), answered in the learner's own words and judged leniently. The turns reuse lines that already had clips, so no new take was needed.
- The bundle carries the level list (`levelVocab` in `generated/content/course.json`, optional); content packs do not, so a catch-up lesson that arrives by pack is counted as taught only after the next app update.
