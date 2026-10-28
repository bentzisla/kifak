# ADR 0013 · Story lessons: the story of a unit's last lesson becomes a short lesson of its own

> Note, 2026-10-13: the `story` row of §2 and the u13 exception in §3 are superseded by [ADR 0014](0014-story-player.md) (a story lesson is `story` + a question + `speak_respond`; `u13.l6` exists).

- Status: **accepted** (Ben, 2026-10-11, on a learner's problem report for `u17.l5`: "יש שני סיפורים באותו פרק, זה יותר מדי לפעם אחת". Offered three ways out (shorten that one lesson, shorten all sixteen, split the story into its own lesson), he chose the split; offered three ways to deal with the lessons that the split leaves under 12 exercises, he chose short lessons over writing new exercises.)
- Amended by: [ADR 0014](0014-story-player.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [docs/05-content-schema.md](../05-content-schema.md) §2 (`Lesson.type` gains `story`) and §3 (the 12–16 exercise rule and the production ratio, §2 here); `docs/04-curriculum.md` §5 and `docs/07-syllabus.md` where they fix a unit at five lessons. **Not** amended: ADR 0003's fixed guided path, ADR 0002's "the lesson runs exactly as authored", the limit of 7 new items per lesson.

## Context

In each of the sixteen units u09–u24 the last lesson (`l5`, type `real_life`) holds two `dialogue` exercises one after the other or a few exercises apart: a role-play in which the learner speaks, and a story that the learner only follows, with questions about it after. Together with the intro cards the lesson has 16 or 17 counted exercises, and the two dialogues alone are 20 to 25 lines (`u17.l5`: 10 lines, then 13). A learner reported that this is too much for one sitting.

Splitting the lesson at the story leaves both halves under the 12-exercise minimum in all sixteen units: the story and its questions are 5 to 10 counted exercises, what stays in `l5` is 7 to 11. Keeping the minimum would mean writing 150 to 200 new exercises that no report asked for and that a native reviewer would then have to read.

Adding a lesson behind a learner is already safe: completion is stored by step id and the path position is the highest completed step (ADR 0007 §3, `derivePath`), so an inserted lesson is shown as new, never blocks, and never moves the learner back.

## Decision

### 1. A `story` lesson type

`Lesson.type` gains `story` (Hebrew label "סיפור"). A story lesson:

- introduces nothing: `newItems` is empty and it has no `intro_card`;
- has exactly one `dialogue`, which is the story, and it is the first graded exercise (a `tip_card` may precede it);
- is followed only by exercises about that story;
- comes after the lesson that introduces the story's last new item. In u09–u24 it is `l6`, directly after `l5`.

Everything that treats `real_life` as "many valid answers, run as authored" treats `story` the same way: no challenge transforms (ADR 0008, `engine/session.ts`), no exercises taken for the unit test-out (`progress/testout.ts`).

### 2. Lesson length

| Lesson type | Counted exercises | Production ratio |
|---|---|---|
| `intro`, `frame`, `listening`, `grammar` | 12–16 (unchanged) | ≥ 50% from lesson 2 on (unchanged) |
| `real_life` | **8–16** | ≥ 50% (unchanged) |
| `story` | **6–10** | not applied; at least **2** production exercises besides the story itself |

"Counted" keeps its meaning: everything except `grammar_tip` and `tip_card`. These are validator errors, like the rules they replace.

### 3. The sixteen existing lessons

For each of u09–u24, `l5` is divided without writing new Arabic:

- the story `dialogue` and every exercise after it that asks about the story move, in their order, to a new `l6.yaml` (`type: story`), and `l6` is added to `unit.lessons`;
- exercises that practise the lesson's new items without the story stay in `l5`, as do all intro cards and the role-play;
- a `tip_card` moves only if it is about the story;
- `reviewItems` of each lesson list what that lesson actually uses.

No `ar` or `heTranslit` string is changed by the split, so audio clips keep their keys. A lesson that cannot meet §2 after the division stays as it is instead of being padded. **`u13.l5` is the one such lesson:** only four exercises follow its story, so a story lesson would have 5 counted exercises, one under the minimum; it keeps both dialogues until its content is next revised.

### 4. Learners who already passed the lesson

Nothing is migrated. A learner past `l5` of a unit sees its `l6` as a new lesson behind them (ADR 0007 §3); it does not block Continue. A learner who has completed the old, long `l5` keeps that completion. A unit test-out skips the story lesson together with the rest of the unit, as it does `l5`.

## Consequences

- A unit of u09–u24 has six lessons; code, tests and documents that assume five are updated. Units in Sections 5–9 that planned `l6` as a `listening` lesson are not affected: this ADR only says where a story lesson goes when there is one.
- The course gains 16 short lessons, so "unused for 20 lessons" in the section refresh (ADR 0009 §3) is reached slightly sooner in calendar terms. Accepted.
- XP, streak and the daily goal follow their existing rules; a story lesson is a lesson like any other.
- A learner who plays `l5` and `l6` back to back sees the same material as before, with a completion screen between the two.

## Considered and rejected

- **Shorten only `u17.l5`, or shorten all sixteen stories.** Keeps one long sitting with two dialogues; Ben chose the split.
- **Keep 12–16 and write the missing exercises.** 150 to 200 new exercises (or about 50 if only `l5` is topped up) for no reported need, all waiting for native review.
- **Keep `type: real_life` for the story lesson.** One type would then need two length rules, and the path could not label the lesson "סיפור".

## Open questions

- `u17` story: Samira narrates about Karim in the third person while Karim interjects in the first person, and a learner read it as "more than two speakers". Whether stories should have a single narrator is a content question for the native review; the split does not change the lines.
