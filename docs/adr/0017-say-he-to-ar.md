# ADR 0017 · `say_he_to_ar`: say the Arabic aloud from memory, given the Hebrew meaning

- Status: **accepted** (2026-10-18; drafted 2026-10-16). Ben answered the eight open questions on 2026-10-18 (section "Decisions on the open questions" at the end); the body below already follows them. The code side is implemented (2026-10-18, PR `say-he-to-ar-code`; open-items I14-I19); every unit was converted on 2026-10-18 under [ADR 0019](0019-recall-and-review-capacity.md) §1 (no separate pilot). Written after Ben's principle of 2026-10-16: the app is the best digital teacher, not a game, and only what produces real, felt progress belongs.
- Amended by: [ADR 0019](0019-recall-and-review-capacity.md), [ADR 0020](0020-contextual-glosses-and-hints.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [docs/05-content-schema.md](../05-content-schema.md) §2 (a 19th exercise kind) and §3 (its validator rules, the production ratio); [ADR 0008](0008-retention-and-challenge.md) §3 (a fourth generated review kind) and §4 (the kind's skill); [ADR 0003](0003-typing-speech-guided-path.md) §2 (the order of record & compare for this kind only). **Not** amended: ADR 0004 (the device recognizer and `scoreSpeech` are reused unchanged), "I said it right" always remains (ADR 0003 §2), prefs remove exercises and never substitute them, the fixed guided path, ≤ 7 new items per lesson.

## Context

[docs/00-vision.md](../00-vision.md) §1 puts speaking first: the learner should say everyday sentences to the people around them as fast as possible. In conversation nobody shows the learner the Arabic; they have a meaning in Hebrew and must find the Arabic in memory and say it. That act, retrieval into spoken production, is what the course must train most, and today no exercise asks for it.

A count of the lesson files `l1`–`l5` on 2026-10-16 (the `speak` count is 102; the brief that started this ADR counted 95):

| Kind | What the learner does | Recall from meaning? | Spoken? |
|---|---|---|---|
| `speak` (102) | Sees the Arabic, its transliteration and its meaning, hears the clip (it plays on its own), says it | no, repetition | yes |
| `speak_respond` (60) | Hears a question; the expected answer is shown under "אפשר לענות:" and read aloud | no, reading | yes |
| `what_would_you_say` (64) | Picks the right Arabic from options | recognition only | no |
| `tile_build` (280) | Assembles the Arabic from given word tiles | partial (the words are given) | no |
| `type_ar` | Types the Arabic or its transliteration from the Hebrew | **yes** | no |

`type_ar` is the only recall exercise, and it is written. The device recognizer (ADR 0004), `scoreSpeech` and the speak player already exist; what is missing is a screen that hides the answer until the learner has tried. What the `speak` exercises hold:

- Every one of them has a `promptHe`, almost always "אמרו: <the Hebrew meaning>" (`u04`: "אמרו: לא רחוק" for مش بعيد). The Hebrew a recall exercise needs is already written.
- 22 of 102 targets are a single lexicon item; 21 of those come right after the item's `intro_card` in the same lesson (first exposure, where repetition is right). The other 80 are sentences of 2–5+ words (2 words: 39, 3: 27, 4: 16, 5+: 15).
- By lesson: `l1` 24, `l2` 30, `l3` 16, `l4` 25, `l5` 7. 48 sit in `l3` or later.
- 14 targets are addressee-gendered (`byGender`).

## Decision

### 1. A `say_he_to_ar` exercise kind

```ts
type Exercise = … | {
  kind: "say_he_to_ar";
  promptHe: string;      // the Hebrew meaning to say in Arabic (gendered Hebrew markup {m|f} allowed, ADR 0005), without "אמרו:"
  target: ArText;        // the model answer: shown, played and scored; byGender resolved by the learner's gender, as in `speak`
  alsoAccept?: ArText[]; // other correct ways to say it (word order, a synonym the course taught); scored like `target`, never shown first
};
```

- It carries `explainHe?` like every kind.
- Accepted answers: `target` and `alsoAccept` (gender-resolved), plus the `acceptedVariants` of every lexicon item whose Arabic equals one of them, as typing does. The بس ordering rule of docs/05 §2 already applies to speech.
- The name follows the direction of the task (Hebrew → Arabic, aloud), next to `tile_build_he` and `type_ar`.

### 2. The player

1. **Prompt.** "איך אומרים בערבית?" and `promptHe`, large. No Arabic, no transliteration, no audio, no gloss, and nothing plays on its own.
2. **Attempt.** The mic button (the automatic check, ADR 0004) and a "לא יודע/ת" button (`dont_know`). The recognizer gets **no phrase hints** for this kind (decision 7): the answer is recalled, not read, so a near miss must not be pulled toward the expected sentence.
3. **Reveal**, after any attempt: the Arabic of `target` with its transliteration (the learner's transliteration setting decides, as everywhere), and the model clip plays once, with replay and slow buttons. When the recognizer passed: "שמענו" with the transcript and the words marked, as `SpeakFlow` does today.
4. **After a miss** (the score is below 0.8): the reveal shows what was heard with the missed words marked, and two buttons: "אמרתי נכון" (the recognizer misheard: a `self` answer, correct) and "המשך" (wrong). The learner may say the sentence again after the clip, for practice ("לנסות שוב", next to "אמרתי נכון" and "המשך"; built 2026-10-18); that second try is not graded: its result is shown but never submitted, even if it passes, and "המשך" submits the transcript of the first attempt. In record & compare "לנסות שוב" records again, and only the final self-judgement is submitted.
5. **Record & compare** (no recognizer, or it failed, ADR 0003 §2): the order is reversed from `speak`. The learner records **first**, with nothing shown; then the reveal (step 3) plays the model clip and the learner's recording; then "אמרתי נכון" / "לא הצלחתי" (`self` with `ok: false`, wrong).
6. **No microphone** (denied, web, `micOn` off): "אמרו בקול, ואז הציגו את התשובה" and a "הצג תשובה" button; then the reveal and the same two self-check buttons. The exercise never blocks (ADR 0003).
7. **"לא {יכול|יכולה} לדבר עכשיו"**: with speaking off (the pref, or from here on in a lesson) the exercise is played as a **`type_ar`** with the same `promptHe` and answers (`target` + `alsoAccept`, transliteration accepted as in typing). This is the one allowed substitution (decision 4): recall from the Hebrew stays in the lesson, only the channel changes.

The visual design comes from the existing `Speak` component (`apps/mobile/src/features/lesson/exercises/Speak.tsx`) and `SpeakFlow` (`apps/mobile/src/features/lesson/components/SpeakFlow.tsx`), with a prop that hides the target until the reveal and puts recording before the clip.

### 3. Grading

- The engine grades it as `speak` (`speech()` in `packages/core/src/engine/answers.ts`), against `target` + `alsoAccept`: a transcript at score ≥ 0.8 is correct; `self` is correct or wrong as the learner says; `dont_know` is wrong; `skipped` is not assessed. Speech has no "almost".
- A wrong verdict re-queues it at the end of the lesson, by the engine's existing rule. The second time is again from memory (the target is hidden again): this is the successive relearning the kind exists for.
- **Item outcomes:** a correct answer gives `good` to the tested items and the constituents, as today; a `self` correct ("אמרתי נכון" after the reveal) gives **`hard`** (decision 1), because the learner judged after seeing and hearing the answer. A wrong one is a failed recall, so the items whose whole text is the target get `again`; constituents get `again` where the transcript's missed words blame them (`missedTokens` serves as the diff) and `hard` where there is no transcript (`self` wrong, `dont_know`), ADR 0008 §1.
- **Same rule in `speak` (2026-10-18, Ben):** there too a pass after a recognizer miss counts as not first-try (hard items, a first-try miss in accuracy), while the learner still moves on as after a pass. Here the grade is the first recognizer result and "המשך" submits it; in `speak` the player counts the misses and sends `priorMisses` with the answer that finally goes in (ADR 0004 amendment).
- **Latency:** not used for this kind (recognition time is not the learner's time). A correct answer is never graded `easy` from speed.
- **Skill:** `speaking` (`packages/core/src/challenge/skills.ts`); a `self` answer counts at half weight (ADR 0008 §4).

### 4. It is a production exercise

- The validator's production ratio (docs/05 §3, ≥ 50% from `l2`) counts it, like `speak`.
- It joins `PRODUCTION_KINDS` in `packages/core/src/challenge/skills.ts`, which `speak` is not: it earns the XP production bonus, counts toward the test-out production share and may be drawn for a unit test (ADR 0008 §5, §6). Of all the kinds it is the one closest to the course's goal.

### 5. Validator rules

- `promptHe` non-empty and not starting with "אמרו" (the player supplies the instruction); `target` is an `ArText` that passes the MSA guard and the `heTranslit` rules; so does every `alsoAccept`.
- **Nothing is recalled before it is taught.** Every item the target (and every `alsoAccept`) is made of is introduced in an earlier lesson, or by an `intro_card` at least **3 exercises earlier** in the same lesson. Recall right after the card measures working memory, not learning. This uses the token matching of the known-token rule; here it is an **error**, not a warning, because a learner cannot recall what they never saw.
- When `target` has `byGender`, `promptHe` should carry `{m|f}` markup (warning): the Hebrew must ask for the form the learner will be scored on.
- Not allowed in a `story` lesson (ADR 0014 §2 keeps its fixed list) or in a checkpoint. Allowed in `real_life`.
- **Coverage (warning):** from `l2` on, a non-story lesson has at least 1 `say_he_to_ar`; from `l3` on, at least 2. A warning first, so the units can be converted one by one; it becomes an error when every unit passes.

### 6. Converting `speak` exercises

The rule (recommended):

- A `speak` **stays** when its target holds an item introduced in the same lesson: first exposure is repetition, and a learner must hear an item before recalling it.
- From `l3` of a unit on, a `speak` whose target is entirely made of items introduced in earlier lessons **becomes** `say_he_to_ar`: `promptHe` loses its "אמרו: " / "שאלו: " prefix, `target` is kept as it is, and the author adds `alsoAccept` where Hebrew allows more than one Arabic answer.
- `l2` lessons get at least one `say_he_to_ar`, converted or new, on items from `l1`.
- The production ratio does not change (both kinds count), so no lesson goes out of its 12–16 range.

At most 48 `speak` in `l3`–`l5` are candidates, plus one or two per `l2`; the exact number comes out of the "introduced earlier" check. It is content work, unit by unit, by the subagent pipeline (ADR 0006), with the converted Arabic unchanged (no native review is needed for the Arabic; the Hebrew prompts are read by Ben).

### 7. Generated review exercises (practice, warm-ups, the section refresh)

`generateItemExercise` (`packages/core/src/practice/generate.ts`) today gives an item with FSRS stability ≥ 7 days a `type_translit`: the learner sees the Arabic and types its transliteration, which is not recall. The rule becomes:

- Stability ≥ 7 days, a `word` or `chunk` with no blank (`___`): **`say_he_to_ar`** with `promptHe` = `he[0]` and `target` = the item's `text`. `alsoAccept` = the `text` of every other learned item that lists the same Hebrew in its `he` (two Arabic words for one Hebrew meaning are both right). An item with `byGender` accepts both forms (a bare Hebrew word does not say whom the learner addresses).
- **Speaking off (amended, Ben 2026-10-18, after the pilot):** the same `say_he_to_ar` is built and converted with `sayHeToArAsTypeAr` into a `type_ar` (Hebrew prompt, type the Arabic or its transliteration), so practice, warm-ups and the section refresh keep a recall exercise instead of `type_translit`.
- Otherwise (`say_he_to_ar`, or `type_ar` with speaking off, not enabled by the course) `type_translit`, as today.
- Below 7 days: unchanged (`listen_select` / `translate_select`).

This keeps ADR 0008 §3's limit: no new Arabic or Hebrew string is produced, only `text` and `he[0]` are recombined. Speaking is a pref, so this is a choice made when the exercise is generated, not a substitution of an authored exercise.

### 8. Engine, schema version, release

- With `skipSpeaking` (or `skipSpeakingFromHere`) the engine plays the kind as `type_ar` with the same answers instead of removing it (decision 4); it is not added to `SPEAK_KINDS`, which remove.
- No challenge transform applies to it, and none produces it in this ADR (see the open questions).
- `testedItems`, `constituentTexts` and `simpleCorrectFor` (`packages/core/src/engine/answers.ts`, `packages/core/src/engine/constituents.ts`) handle it as `speak` with `alsoAccept`.
- A new kind is something an older app cannot show: `CONTENT_SCHEMA_VERSION` (`tools/build-packs/src/packs.ts`) and `SUPPORTED_SCHEMA_VERSION` (`apps/mobile/src/data/packs/types.ts`) go from 2 to 3. An older app ignores the new packs (`assemble.ts` reports them) and keeps the content it has. Nothing in sync carries exercise kinds except problem reports, whose `exerciseKind` is a free code string.
- `content/course.yaml` → `enabledExerciseKinds` gains `say_he_to_ar`; the Zod schema (`packages/content-schema/src/schema.ts`) gains the variant; the validator (`tools/validate-content/index.mjs`) gains §5; the e2e harness (`apps/mobile/src/features/lesson/e2e.ts`) answers it with the target's Arabic, as for `speak`.

### 9. Rollout

1. **Pilot** (one release): schema, validator, engine, player, generated reviews, and the conversion of one unit Ben is playing now. Ben plays it on his phone and judges whether recalling feels like progress or like a wall.
2. After he approves the feel: the other units, a section at a time; the coverage warning (§5) becomes an error when all pass.
   **Amended by [ADR 0019](0019-recall-and-review-capacity.md) §1 (2026-10-18):** every unit at once, with about a third of each unit's exercises recalling earlier units.

Nothing is migrated: a completed lesson stays completed, and generated reviews start using the kind as soon as the app has it.

## Consequences

- The course gets its first exercise that asks for what the vision measures: Arabic said aloud from a meaning. Retrieval is harder than repetition, so first-try accuracy on speaking will drop; the challenge controller's speaking band (75–85%) eases on its own, and that drop is the point, not a defect.
- More "I said it right" answers are likely, because recall after a reveal invites self-grading. They count at half weight for the skill, as they do now, and grade the items `hard` (decision 1).
- The recognizer's weakness on Hebrew-accented Arabic hurts more here, because the learner has no script to read from. Phrase hints are off for this kind (decision 7), so it hurts more still; "אמרתי נכון" after the reveal keeps the learner from being blocked.
- Content work: about 50–70 `speak` conversions and their Hebrew prompts, plus `alsoAccept` where needed. The Arabic does not change.
- `type_translit` becomes rare in reviews (only with speaking off).

## Considered and rejected

- **A challenge transform `speak` → `say_he_to_ar` instead of authored conversion.** It would need the Hebrew meaning, and `promptHe` is free text ("אמרו: …", "שאלו: …", sometimes an instruction). ADR 0008 §4 transforms only when the answer can be derived unambiguously; here the prompt cannot. It may come later, once every `speak` that can be recalled is converted and the prompts are clean.
- ~~**Substituting `type_ar` when speaking is off.**~~ Adopted after all (decision 4): for this kind only, typing the same Hebrew → Arabic keeps the recall in the lesson. Every other kind keeps "prefs remove, never substitute".
- **Extending `speak` with a `hideTarget` flag.** One kind with two opposite behaviours (show the answer, hide the answer) is the mistake ADR 0014 undid for `dialogue` and stories. Grading, the validator's "introduced before" rule and the production set all differ.
- **Grading a recall miss `hard` instead of `again`.** A learner who could not say it did not remember it; `again` is what FSRS means by a lapse.

## Open questions for Ben (answered on 2026-10-18: see the next section)

1. **Self-grading weight.** "אמרתי נכון" after the reveal is easy to press. Should a `self` correct answer on this kind give the item `hard` instead of `good` (the learner saw the answer before judging), or stay `good` like `speak`?
2. **How much to convert.** The recommended rule (§6) keeps first exposures as `speak` and converts from `l3`. Bolder: from `l2`, and every `speak` on an earlier item. Gentler: only the 2-per-lesson minimum.
3. **A hint.** Should there be a "first word" hint (shows the first Arabic word, grades the items `hard`)? Recommended: no, for the pilot; "לא יודע/ת" and the re-queue already cover a learner who is stuck.
4. **Speaking off.** With `skipSpeaking` on, the kind is removed and the lesson loses its recall exercise. Allow an exception so it becomes a `type_ar` with the same answers (a substitution, against the current rule)?
5. **`speak_respond` shows its answer.** Every `speak_respond` prints the expected answer under "אפשר לענות:", so it is reading aloud too. A cheap companion change: hide that script at speaking challenge level ≥ 1 until the first miss (a new ADR 0008 §4 transform). In this ADR, or separately?
6. **Dialogue lines.** A dialogue `speak` line shows its text. A `userTask: "say"` that shows only `hintHe` would be recall inside a conversation, the closest thing to the real situation. A follow-up ADR after this pilot?
7. **Phrase hints.** Feeding the expected answer to the recognizer makes a near miss more likely to be heard as right (a false pass). Keep the hints (recommended: false misses on accented speech are the bigger problem today), or turn them off for this kind?
8. **Generated reviews from `he[0]`.** A lexicon `he[0]` sometimes carries a gloss in parentheses that tells two items apart ("בבקשה (בקשה מנומסת)" and "בבקשה (הנה, קח)"). Show the parentheses as a hint in the prompt (recommended: they say which "please" is wanted), skip such items, or add an optional `sayHe` to the lexicon item?

## Decisions on the open questions (Ben, 2026-10-18)

1. **Self-grading weight:** a `self` correct answer on this kind gives the items `hard`, not `good` (§3).
2. **How much to convert:** the recommended rule of §6 (first exposures stay `speak`; from `l3`, a `speak` made only of earlier items becomes `say_he_to_ar`; at least one in every `l2`).
3. **A hint:** none in the pilot. "לא יודע/ת" and the re-queue cover a learner who is stuck; a "first word" hint can be reconsidered after the pilot.
4. **Speaking off:** the exercise becomes a `type_ar` with the same answers (§2 step 7, §8). An exception to "prefs remove, never substitute", for this kind only.
5. **`speak_respond` shows its answer:** already done in 1.9.11 by another route: the answer is hidden behind "הצגת תשובה" for everyone. Kept as it is; whether a revealed answer should grade `hard` stays open (docs/open-items.md I10).
6. **Dialogue lines:** a `say` user task that shows only `hintHe` comes in a separate ADR after the pilot.
7. **Phrase hints:** off for this kind (§2 step 2). Speech recognition on Hebrew-accented recall may fail more often; "אמרתי נכון" after the reveal keeps the learner from being blocked, and the pilot will show whether the false misses are acceptable.
8. **Generated reviews from `he[0]`:** the prompt shows the gloss with its parentheses ("בבקשה (בקשה מנומסת)"): they say which meaning is wanted.
