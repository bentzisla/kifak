# ADR 0014 · Stories: a `story` exercise with checks inside it, rewritten stories, and a story player

- Status: **accepted** (Ben, 2026-10-12, after a design interview. His complaint: stories in the app are "unstable, unclear, with weird behaviours", and "the stories are stupid and impractical". He approved every decision below, a pilot of two stories before the other fourteen, and the short interactive story format of popular language apps as the model.)
- Amended by: [ADR 0020](0020-contextual-glosses-and-hints.md), [ADR 0021](0021-dialogue-recall-lines.md), [ADR 0028](0028-volume-input-and-pace-to-b2.md), [ADR 0032](0032-long-input.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [ADR 0013](0013-story-lessons.md) §1 (what a story lesson holds) and §2 (the `story` row of the length table); [docs/05-content-schema.md](../05-content-schema.md) §2 (a 16th exercise kind, `story`) and §3 (the rules of a `story` lesson). **Not** amended: ADR 0003's fixed guided path, the limit of 7 new items per lesson, ADR 0013 §4 (nothing is migrated).

## Context

A story lesson (ADR 0013) opens with a `dialogue` exercise that has no learner line. Reading the player and the engine on 2026-10-12 showed:

1. The story is 10–14 lines, one tap of "הבא" per line, and all the questions come after it.
2. It is drawn as a chat: the title is "שיחה: …", every line shows "מקלידה…" for 700 ms, and narration is put in a character's bubble.
3. It is submitted as a graded exercise with no graded line, so the feedback sheet's title is "0 מתוך 0 שורות נכונות".
4. With sound off the engine removes a dialogue without a learner line (`removedByPrefs`), and the lesson is questions about a story that was never shown.
5. A line has no Hebrew; only single words that were already introduced can be glossed.
6. "הבא" sits in the scroll under the last bubble and moves with every line; the screen scrolls to its end on every change of content size.
7. Advancing starts the next clip over the one that is playing.

The texts themselves are lists of statements cut into bubbles (`u09.l6`: Umm Samir says "I want bread with oil and salt" to nobody), not something a learner could reuse.

## Decision

### 1. A `story` exercise kind

```ts
type StoryLine = {
  speaker: string;                       // a character id, or "narrator"
  text: ArText;                          // the whole line; no byGender (nobody addresses the learner)
  phrases: { ar: string; he: string }[]; // 1–3; the `ar` values joined by one space equal `text.ar`
  check?: StoryCheck;
};

type StoryCheck =
  | { kind: "meaning"; promptHe?: string; optionsHe: string[]; answer: number } // asked AFTER the line is shown
  | { kind: "reply"; distractors: ArText[] }                                     // asked BEFORE the line: pick what the speaker says next; the line's own text is the right option
  | { kind: "build"; distractors?: string[] };                                   // the line is played with its text hidden; build it from word tiles; then it is shown

type Exercise = … | { kind: "story"; titleHe: string; sceneHe: string; lines: StoryLine[] };
```

`dialogue` keeps its meaning: a role-play in which the learner has lines.

Validator errors for a `story` exercise:

- 8–12 lines; exactly two speakers other than `narrator`, both in `course.characters`; at most 3 `narrator` lines;
- 2–4 checks, at least 2 of them not `build` (so a learner with sound off still has two);
- `meaning`: 3–4 Hebrew options; `reply`: 2–3 distractors, not on a `narrator` line and not on the first line; `build`: the line has 3–8 words;
- every line passes the rules for Arabic everywhere else (MSA guard, transliteration, items introduced before the lesson);
- `phrases` rebuild `text.ar` exactly.

### 2. The story lesson

A `story` lesson has an empty `newItems`, no `intro_card`, and exactly these exercises, in this order:

1. optionally one `tip_card`;
2. one `story`;
3. one comprehension question about the story as a whole (`translate_select`, `read_select` or `listen_select`);
4. one `speak_respond`: the learner says in their own words what happened, or what they would say in that situation.

This replaces the `story` row of ADR 0013 §2 (6–10 counted exercises, 2 production exercises).

*Note, 2026-10-13: the transition ended. All sixteen stories are rewritten, and the validator rejects a story lesson whose first counted exercise is a `dialogue`, and a `story` exercise outside a story lesson.* The engine and the player still support a narration `dialogue` (§6) for content a learner downloaded earlier.

### 3. What a story is (the content brief)

- A real situation the learner will meet, taken from the unit's `canDoHe`: ordering in a restaurant, bargaining in the market, a phone call to fix a time.
- Two characters who talk **to each other**. A small goal, something that gets in the way, and how it ends. A light joke at the end is welcome and not required.
- Short lines that the learner could say as they are in that situation.
- Only items introduced before the lesson. No new item.
- Narration only sets the scene or bridges time, in Arabic, in at most 3 lines. The Hebrew `sceneHe` (one sentence) tells the learner where they are before any Arabic is played.
- All new Arabic is `draft`, with doubts in `# TODO(native):`.

### 4. The player

- **Opening card**: `titleHe`, `sceneHe`, the two characters with their names and descriptions, and "מתחילים". No Arabic is played before it is pressed.
- **Lines**: the first character speaks from the right and the second from the left, each in its own colour, with the avatar of today (a circle with an initial). A `narrator` line is centred plain text with no avatar and no bubble. No "מקלידה…".
- **Advancing**: one "המשך" button in the fixed bottom bar, where "בדיקה" is. A line's clip plays when the line appears. One press of "המשך" stops the clip if it is still playing and shows the next line (first built as two presses, stop and then advance; Ben, 2026-10-13: "pressing twice for every line is not good"). Nothing advances by itself, and a clip is always stopped before the next one starts.
- **Earlier lines** stay on screen, smaller and dimmed, each with a replay button. The screen scrolls only when a line or a check is added.
- **Phrase translation**: a tap on a word of a story line marks the phrase it belongs to and shows that phrase's `he` in the hint row. Stories do not use the per-word gloss.
- **Checks**: a check appears in place, under the lines. A check opens on the press of "המשך" after its line (for `reply` and `build`: after the previous line), never together with a new line. A right answer is confirmed in place and the story goes on. A wrong answer marks the choice, shows the right one, and the learner picks again (for `build`: the right order is shown and the story goes on). The story is never started again and no feedback sheet opens after it.
- **Sound off** (`skipListening`, and "I can't listen now" in mid-lesson): the story stays and is read as text with no playback; `build` checks are left out.
- **Narrator's voice**: the voice of the gender that no character of the story has; when both are taken, the male voice.

### 5. Grading

- The story is one slot of the lesson queue and is never re-queued.
- Each check that was asked counts as one graded answer for accuracy, by its **first** attempt. A story does not count as an answer by itself.
- A check's first attempt gives item outcomes for the items in its line, as a `dialogue` learner line does (`testedItems` and constituent credit).
- No challenge transform, no test-out exercise and no review exercise is taken from a story (as for `dialogue` in a `real_life` lesson).

### 6. Role-play dialogues and the stories not yet rewritten

`dialogue` keeps its chat look and gets:

- "הבא" in the fixed bottom bar; scrolling only when a line is added; the playing clip stopped before the next one;
- a dialogue with no learner line (an old story) opens no feedback sheet when it ends and is not counted as a graded answer;
- with sound off such a dialogue stays in the lesson and is read as text.

### 7. Rollout

1. **Pilot** (release 1.8.0): the validator, the engine, the player, and new stories for `u09.l6` and `u10.l6`. Ben plays them on his phone.
2. After he approves the feel: the other thirteen `l6` stories, and `u13`, whose story leaves `l5` for a new `l6` (the exception in ADR 0013 §3 ends, because a story lesson no longer needs six exercises). *Done 2026-10-13 (release 1.9.0): all sixteen stories are in the new form and `u13.l6` exists; the u13 exception has ended.*

Nothing is migrated (ADR 0013 §4): a completed `l6` stays completed, and the new story is seen by playing the lesson again from the path. Clips of removed lines are pruned by the audio tool; new lines get clips from `tools/tts-azure` and fall back to the device voice until then.

## Consequences

- A story lesson has 3 counted exercises instead of 6–10, and 4–6 graded answers (2–4 checks and the two closing exercises). XP, streak and the daily goal follow their existing rules.
- The exercises that followed the old stories (`tile_build_he`, a second `translate_select`, `listen_select`) are deleted with them. Their items stay covered by `l1`–`l5`, the warm-ups and the section refresh.
- `content/course.yaml` → `enabledExerciseKinds` gains `story`; the e2e harness learns to play it.
- Each story line needs 1–3 Hebrew phrase translations, written by the content author and read by the native reviewer with the Arabic.

## Amendments

- *2026-10-18, after Ben's report that a mistake "starts the whole story again":* the wrong-answer rule of §4 now holds for every paced exercise, and it is stated in the engine, not only in the player. `requeuesWhenWrong(kind)` is false for `story`, `dialogue` and `match_pairs`. A wrong line of a `dialogue` (a role-play, also in a checkpoint) is answered again in place (the wrong option is marked and locked, or the tiles are cleared); the graded answer is the first attempt of each line, so accuracy, item outcomes and the checkpoint score are unchanged, and nothing is replayed from line 1. A wrong `build` check of a story is no longer "the right order is shown and the story goes on": it is built again in place, with a "הצגת התשובה" button that ends the check as a first-attempt miss. The "Considered and rejected" entry below, which names the dialogue's re-queue as the model not to follow, describes the behaviour before this amendment. The dialogue and the story also follow their newest line when it grows (docs/screens/lesson-player.md §3 H).

## Considered and rejected

- **Keep the texts, change only the player.** The texts are the first complaint.
- **Extend `dialogue` with a narrator and checks.** One kind for a role-play and for a story is what produced the chat frame and the "0 of 0" sheet.
- **One Hebrew translation per line**, or the per-word gloss only. Ben asked for the translation of a few related words together.
- **Start the story again after a wrong check**, as a wrong line re-queues a dialogue. Twelve lines again for one miss; the review system already brings the missed items back.
- **Speaking or typing inside the story.** It stops the story; speaking closes the lesson.
- **A library of finished stories.** A new feature against ADR 0003's single Continue; it needs its own ADR once the stories are worth reading twice.
- **Character art.** A separate project.
