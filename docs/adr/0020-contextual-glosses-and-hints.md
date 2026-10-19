# ADR 0020 · Glosses that follow the sentence, and an honest hint in recognition exercises

- Status: **accepted** (Ben, 2026-10-19, open item P3: "contextual glosses everywhere, and a hint in recognition exercises that costs a grade").
- Amends: [ADR 0014](0014-story-player.md) §4 "Phrase translation" (the phrase gloss of a story becomes the model for every exercise; stories keep their authored `phrases`); [ADR 0005](0005-learner-feedback-explanations-levels.md) (tip-card and intro-card examples gloss in context); [ADR 0019](0019-recall-and-review-capacity.md) §3 (one more case that grades `hard`: a hinted answer). **Not** amended: FSRS as the only scheduler, the grade of an unhinted answer, ADR 0018's mistake types.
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

In the exercises that test what a sentence means or how it is said (`HINT_KINDS`: `listen_select`, `read_select`, `translate_select`, `what_would_you_say`, `tile_build`, `tile_build_he`, `type_ar`; `say_he_to_ar` keeps its Hebrew prompt untappable, its "I said it right" already grades `hard`), before the answer is checked, a gloss is a **hint** when it shows

- what used to be concealed (the full expected answer: `glossConcealFor`), or
- a phrase (§1 steps 1–2, or a Hebrew tap that opens Arabic of two or more words).

A single word that is not the answer stays free, as before. After the check, and in every ungraded card (intro, tip, grammar tip) and in dialogues and stories, nothing is a hint.

A hint is offered, not forced: the popup first says "רמז" and what it costs ("התשובה תיחשב כקשה"), and only "הצגת הרמז" shows it. In `listen_select` the hint is "הצגת הטקסט": the Arabic of what was said appears, and its words can then be tapped. After one hint in an exercise, further hints in it open at once and the "רמז" marker stays on the popup.

### 3. What a hint costs

A hinted answer that is correct grades its items **`hard`** instead of `good` (the same path as a pass after a recognizer miss, ADR 0019 §3) and records no latency. The slot is not a first-try success for the challenge skill outcomes, the production count and the fluency measure (like `retried`). Nothing else changes: the verdict the learner sees, accuracy, XP and the correct run are those of the answer (the run is held, as for `retried`). A wrong answer stays wrong. The engine takes the fact as `submit(…, { hinted: true })`.

### 4. Authored spans: `ArText.glosses`

```ts
interface ArText { ar: string; heTranslit: string; arVocalized?: string; byGender?: …; glosses?: { ar: string; he: string }[] }
```

Optional, on any `ArText` in lessons and the lexicon. Each `ar` is a run of whole words of `text.ar` (or of a `byGender` form); `he` is the meaning of that run **in this sentence** ({m|f} markup allowed). Used only where the lexicon phrase is wrong or missing, first for the class "كان + a بـ present" (past habit, u22). The validator checks that every span occurs in the text, `he` is non-empty Hebrew copy, and the `ar` passes the MSA rule.

An app that does not know the field ignores it (downloaded packs are shape-checked, not parsed against the schema), so `CONTENT_SCHEMA_VERSION` stays 4.

## Consequences

- `packages/core/src/text/context-gloss.ts` (phrase lookup, Hebrew-in-context lookup, hint rule), `engine/session.ts` and `finish.ts` (hinted grade), the gloss popup and the `listen_select` "show the text" hint in the player, `ArText.glosses` in the schema, validator and docs/05.
- A learner who taps more often sees `hard` grades and so reviews those items sooner: this is the intended cost.
- Open item P3 is closed.
