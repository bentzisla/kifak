# ADR 0020 · Glosses that follow the sentence, and an honest hint in recognition exercises

- Status: **accepted** (Ben, 2026-10-19, open item P3: "contextual glosses everywhere, and a hint in recognition exercises that costs a grade"). **Amended 2026-10-20** (§5, Ben on u24.l4 "ופתאום השעה נהייתה שש": "דברים כאלו הם ברמת קושי גבוהה מדי… עדיף שתהיה אפשרות ללחוץ על מילים לתרגום ושזה ישפיע על סיווג זכירת המילים של המשתמש ואולי גם יוריד לו ניקוד"): production exercises get hints that cost per item.
- Amends: [ADR 0014](0014-story-player.md) §4 "Phrase translation" (the phrase gloss of a story becomes the model for every exercise; stories keep their authored `phrases`); [ADR 0005](0005-learner-feedback-explanations-levels.md) (tip-card and intro-card examples gloss in context); [ADR 0019](0019-recall-and-review-capacity.md) §3 (one more case that grades `hard`: a hinted answer). **Not** amended: FSRS as the only scheduler, the grade of an unhinted answer, ADR 0018's mistake types.
- Also amends (§5): [ADR 0008](0008-retention-and-challenge.md) §5 (XP v2: no +5 for 100% in a lesson with a hint); [ADR 0016](0016-teacher-not-game.md) §3, which keeps the +5 at 100% (a modification Ben asked for: the bonus now needs a hint-free lesson, nothing is removed); [ADR 0017](0017-say-he-to-ar.md) (the Hebrew prompt of `say_he_to_ar` is tappable, as a hint).
- ADR 0016: §1 and §2 serve goal 1 (usable correction: the learner learns what the words mean *here*, and a learner who is stuck gets help instead of a blind guess); §3 serves goal 2 (an honest picture: an answer found with help is not graded as known).

## Context

Tap-to-gloss (`packages/core/src/text/word-gloss.ts`) shows the dictionary meaning (`he[0]`) of the one lexicon word or chunk a tapped spelling matches. Two kinds of learner reports (2026-10-11 to 10-18):

1. **The meaning does not fit the sentence.** u22.l3: in {ar:كنت بشتغل هون} the tap on {ar:بشتغل} says "עובד", while the sentence means "I used to work here". u09.l6: the Hebrew "הולך" opens an Arabic that is not the one of the sentence (the Hebrew lookup matches any item that has "הולך" among its meanings). The story player already does what the learners want: a tap marks the phrase the word belongs to and shows what that phrase means in that line (ADR 0014 §4).
2. **No help at all in recognition exercises.** A gloss that *is* the expected answer is concealed (`glossConcealFor`), so in `translate_select` the Hebrew "אני שולח" cannot be tapped (u19.l3), and `listen_select` shows no text to tap before the answer (u18.l4). The learner who forgot a word can only guess, and a guess that happens to be right is graded as if the item were known.

## Decision

### 1. A tap shows the phrase and what it means in this sentence

A tap on a word of an Arabic sentence anywhere the word is glossable shows, in this order of authority:

1. **An authored span** (`ArText.glosses`, §4) that contains the word: its `ar` and `he`.
2. **A lexicon phrase**: the longest introduced `chunk` of two or more words that occurs in the sentence (the matcher of constituent credit, `constituentMatches`, ADR 0008 §1) and contains the word. Frames are not used: their Hebrew has a gap and their single fixed token matches too much.
3. **The word itself**, as today (`lookupWordGloss`, homographs listed).

When a phrase is shown, the word's own meaning is shown under it as "המילה לבד", when it has one: the learner sees both {ar:بشتغل} "אני עובד" and {ar:كنت بشتغل} "הייתי עובד", which is the lesson. The words of the phrase are marked together in the sentence, as in a story.

A tap on a word of a **Hebrew prompt** whose Arabic the exercise knows (`hebrewPromptArabic`: the answer of `translate_select`, `what_would_you_say`, `tile_build`, `type_ar`; the target of `speak`) shows the item **of that Arabic** whose meaning contains the word (`אני {שולח|שולחת}` for "שולח"), preferring the item whose whole Hebrew occurs around the tapped word; the Arabic is the spelling in the sentence. An item that does not occur in the Arabic is never shown, so "הולך" can no longer open a different word. A Hebrew text with no Arabic counterpart (an option) keeps today's exact-meaning lookup. Anything ambiguous shows nothing; nothing is guessed.

Stories keep their authored `phrases` (ADR 0014); the lexicon phrase is not used there.

### 2. A gloss that gives the answer away is a hint

In the recognition exercises (`listen_select`, `read_select`, `translate_select`, `what_would_you_say`, `tile_build_he`; `glossHintMode` = `exercise`), before the answer is checked, a gloss is a **hint** when it shows

- what used to be concealed (the full expected answer: `glossConcealFor`), or
- a phrase (§1 steps 1–2, or a Hebrew tap that opens Arabic of two or more words).

A single word that is not the answer stays free, as before. After the check, in every ungraded card (intro, tip, grammar tip), in stories and on the Arabic of a dialogue, nothing is a hint. Production exercises follow §5.

A hint is offered, not forced: the popup first says "רמז" and what it costs ("התשובה תיחשב כקשה"), and only "הצגת הרמז" shows it. In `listen_select` the hint is "הצגת הטקסט": the Arabic of what was said appears, and its words can then be tapped. After one hint in an exercise, further hints in it open at once and the "רמז" marker stays on the popup.

### 3. What a hint costs

**Amended 2026-11-11 (decision D10, ADR 0019 §3 as amended):** a hinted correct answer now grades its items **nothing** (no FSRS update) instead of `hard`, unless another answer of the session grades them; "I said it right" after a hint stays `hard` (decision D4). The rest of this paragraph holds.

A hinted answer that is correct grades its items **`hard`** instead of `good` (the same path as a pass after a recognizer miss, ADR 0019 §3) and records no latency. The slot is not a first-try success for the challenge skill outcomes, the production count and the fluency measure (like `retried`). Nothing else changes: the verdict the learner sees, accuracy, XP and the correct run are those of the answer (the run is held, as for `retried`). A wrong answer stays wrong. The engine takes the fact as `submit(…, { hinted: true })`.

### 4. Authored spans: `ArText.glosses`

```ts
interface ArText { ar: string; heTranslit: string; arVocalized?: string; byGender?: …; glosses?: { ar: string; he: string }[] }
```

Optional, on any `ArText` in lessons and the lexicon. Each `ar` is a run of whole words of `text.ar` (or of a `byGender` form); `he` is the meaning of that run **in this sentence** ({m|f} markup allowed). Used only where the lexicon phrase is wrong or missing, first for the class "كان + a بـ present" (past habit, u22). The validator checks that every span occurs in the text, `he` is non-empty Hebrew copy, and the `ar` passes the MSA rule.

An app that does not know the field ignores it (downloaded packs are shape-checked, not parsed against the schema), so `CONTENT_SCHEMA_VERSION` stays 4.

### 5. Hints in production exercises (amendment, 2026-10-20)

Some production prompts ask for many words from memory at once (u24.l4: a `tile_build` shown as `type_ar` by the challenge transform). A learner who is stuck on one word should be able to get that word, pay for it, and still produce the rest.

1. **Where:** `tile_build`, `type_ar`, `say_he_to_ar`, `fill_gap` (its `meaningHe`) and a dialogue line's `hintHe` (`glossHintMode` = `items`). A tap on a word of the Hebrew prompt shows its Arabic in this sentence (§1, the line's own Arabic for a dialogue). Every Arabic shown this way is a hint, even a single word. The first one of an exercise is offered as in §2 ("הצגת הרמז"); the next open at once.
2. **What it costs** (amended 2026-11-11, decision D10: the items a hint showed now get no grade instead of `hard`; the rest holds): the items the hints showed (`revealedItems`: the answer's lexicon items with a revealed word, and the item the gloss named) grade **`hard`** in a correct answer, with no recall evidence and no latency. The `hard` is recorded as `almost`, so it never carries `recognitionOnly` (ADR 0019 §3) and stays `hard` on a learning card too; this is intended (§2's whole-exercise hint works the same way), not a gap to fix. The items the learner produced unaided keep their grade and their recall evidence. Revealing every word is copying: every item is then `hard` and none has recall evidence. A wrong answer is graded as before. The engine takes them as `submit(…, { hintedItems })`.
3. **The slot:** any hint makes it `hinted` (§3): no first-try success, so no production +1; no latency sample; the run is held.
4. **XP (amends ADR 0008 §5):** a lesson in which any hint was taken (§2 or §5) is not paid the +5 for 100%. That is the whole penalty: accuracy, the base 10 and the verdicts are unchanged.
5. **Matching:** a Hebrew prompt word matches a meaning with or without its prefix letters (ו ה ב ל מ ש כ: ופתאום, השעה), and an Arabic word matches its lexicon item with or without a leading و / ف / ال (وفجأة).
6. **Shown clearly:** a revealed prompt word keeps a "רמז" mark (a warm underline and background) until the exercise ends, and the feedback sheet lists the hints taken ("רמזים שקיבלתם (יחזרו לתרגול מוקדם יותר)").

Long prompts: Ben chose (2026-10-20, option B) that a long exercise never loses its tiles; see [ADR 0008](0008-retention-and-challenge.md) §4, "A long answer keeps its support".

## Consequences

- `packages/core/src/text/context-gloss.ts` (phrase lookup, Hebrew-in-context lookup, hint rule), `engine/session.ts` and `finish.ts` (hinted grade), the gloss popup and the `listen_select` "show the text" hint in the player, `ArText.glosses` in the schema, validator and docs/05.
- A learner who taps more often sees `hard` grades and so reviews those items sooner: this is the intended cost.
- Open item P3 is closed.
- §5: `glossHintMode` and `revealedItems` in context-gloss.ts; `SubmitOptions.hintedItems` and `SessionSummary.hinted` in the engine; `lessonXpV2({ hinted })`; the "רמז" mark, the feedback hint list and tappable prompts in `say_he_to_ar`, `fill_gap` and dialogue hints in the player.
