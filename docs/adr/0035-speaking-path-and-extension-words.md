# ADR 0035 · The path pulls toward speaking; words a conversation can do without go to the side

- Status: **accepted** (Ben, 2026-12-05, project thread "לחשוב מחדש על מבנה הקורס והרמות"). His ask: "האפליקציה מתכוננת להביא לומד ערבית לרמת דובר טוב הכי מהר שאפשר … אין צורך להוסיף כעת את כל המילים, אבל יש לעשות חשיבה מחדש על מבנה האפליקציה … ואז זה לא מסתדר כל כך עם הצהרה של 'אתה ברמה x לפי CEFR'". On the [proposal](https://claude.ai/artifact/AE7cuGeexAvLBHGRHzaK2C) (option A: CEFR by ability, core and extension words): "ההצעה שלך טובה, אבל אני רוצה שבאופן כללי המסלול עצמו ימשוך לכיוון של דיבור כמה שיותר מהר, וששיעורים 'אקסטרה' שמלמדים מילים לא קריטיות יהיו בצד ולא יסיטו את תשומת ליבו של הלומד מלהתקדם".
- Amends: [ADR 0022](0022-level-vocabulary-standard.md) (a level is its core words and its speaking tasks, not every word of its list), [ADR 0023](0023-catch-up-lessons.md) §4–§5 (the Continue gate and the level cap count core words only), [ADR 0027](0027-cefr-levels-two-markers.md) §2–§3 (what the proven marker counts, and the speaking tasks on the level map). **Not** amended: the level boundaries (A1 U16, A2 U24, B1 U42, B2 U62), the order of [ADR 0034](0034-conversation-first-order.md), ≤ 7 new items per lesson, the lexicon as the only registry of learnable items.
- Amended by: [ADR 0036](0036-path-layout-speaking-goals.md) (what it changes: its "Amends" line; the index is [README.md](README.md)).
- Builds on: the Oxford 3000 coverage check of 2026-12-03/04 (project files `coverage/`): 682 words of A1–B1 had no place in the course; added as catch-up lessons under ADR 0022–0023 they come to about 110 lessons, every one played before the next path lesson, and no level could be proven until all were written.
- ADR 0016: serves goal 1 (practice that builds the skill) and goal 2 (an honest picture of ability).

## Context

ADR 0022 defined a level as knowing every word of its list, and ADR 0023 put every missing word into a catch-up lesson that Continue plays before the next lesson. The lists were drafted against word lists made for learners of English (Oxford 3000 grades words by what English learners meet), where museum, theatre, euro and school subjects are A1. So a learner who can already tell what they did yesterday and what they will do tomorrow is held back to learn nuts and snacks, and is told they are not yet at the level.

CEFR does not make that demand. It names no words for any language; it describes what a speaker can do. Its vocabulary range for A2 is enough for routine everyday transactions in familiar situations, and for B1 enough to express oneself, "with some circumlocutions", on most topics of everyday life. Telling about past events and explaining plans and opinions is B1. The conflict is between the app's own rules and its goal, not between CEFR and the goal.

## Decision

### 1. The path pulls toward speaking

The path (Continue and the units on it) teaches the grammar, the frames, the conversation tools and the **core words**; nothing else. ADR 0034 §1's rule ("conversation tools before a field") now holds for the whole course, the released units and the words added to them included.

### 2. Core words and extension words

Each row of `content/reference/level-vocab.yaml` is core unless it carries `extra: true`.

- **Core:** a word a conversation at that level meets in many situations (function words, common verbs and adjectives, time, people, places of daily life), or one without which a speaking task of the level (§4) cannot be done. Core rows keep ADR 0022's rules: a unit by the level's deadline, a catch-up lesson when it belongs to a released unit.
- **Extension:** a word of one field that a speaker can do without or talk around (nuts, a museum, a bridge, a continent, a curtain). An extension row needs no unit and no deadline; it may name the unit of its topic (`plan` or `catchUp`) so the extension lesson knows where it belongs, and the validator's late-word rules do not apply to it.

Whether a word is core is a content judgment, made under [ADR 0033](0033-content-by-the-most-capable-model.md). The existing rows (A1–B2) and the 682 rows of the Oxford check are sorted row by row; a sorted row says why in a comment only when it is not obvious.

### 3. Extension lessons live off the path

A lesson that teaches extension words is an **extension lesson**. It is listed under the unit's `extras`, not its `lessons`, so it is not on the path:

- Continue never plays it, the path never draws it, and it has no catch-up card, no "new" mark and no gate.
- It never holds the level back (ADR 0023 §5 counts core words only).
- The learner finds extension lessons in one place of their own, by topic (the unit they belong to), with the count of extension words learned. Practice does not push them.
- A path lesson never tests an item that only extension lessons introduce; the validator checks this. The rule is about where an item is introduced, not about its row: an item of an extension row that a path lesson introduces stays a path item, as in the released lessons (the sort found 37 such items, reviewed by 44 released lessons; its record, PR #360, §8). Reviews use an item of an extension lesson only once the learner has played that lesson, as for any item (`deriveIntroduced`).
- An extension lesson follows the same content rules as any lesson (≤ 7 new items, 12–16 exercises, ElevenLabs takes Ben picked).

Older apps drop the unknown `extras` key, so they never see an extension lesson; no schema version change.

A catch-up lesson already released whose words are now mostly extension words moves from `lessons` to `extras` under the same id, so a learner who played it keeps the completion, once no path lesson depends on it: a path lesson introduces the core words it also teaches, and no later path lesson tests its extension words. Until then it stays on the path. The sort found three such lessons (u09.l7, u12.l8, u16.l10), and none can move as it is.

### 4. A level is what the learner can do in a conversation

A level is its core words and its **speaking tasks**: four to six things a speaker at that level does in spoken Levantine Arabic (for A2: tell what you did at the weekend, plan tomorrow, describe a person and a place; for B1: tell an experience, explain a condition, report what someone said, talk around a word you do not know). Each task names the units that teach it and the checkpoint that asks for it. The tasks sit next to `CAN_DO` in `apps/mobile/src/features/learn/levelFormat.ts`.

The proven marker (ADR 0027 §2, §2a) counts core words only; from B1 its speaking share and its checkpoint stay as they are.

### 5. The level map

- The label stays CEFR, with a fixed line: the level is a level of speaking, what the learner can do in a conversation, not every word of the level.
- The level shows its speaking tasks, with a mark on each task whose units and checkpoint the learner has finished.
- Extension words are one separate line ("מילים לפי נושא: {n} מתוך {m}"), never a level and never a share of one.

## Consequences

- The sort (PR #360): 104 of the Oxford check's 682 rows are core (15%, under the quarter to a third this ADR first estimated), and the level list is 787 core and 277 extension rows. 184 core rows of released units wait for a catch-up lesson on the path, about 31 lessons instead of about 110. The extension rows wait for extension lessons, written later at low priority.
- Some learners' proven level rises on update, because extension words stop counting against it; "What's new" says why.
- Code: `extra` in the level file and its validator rules; `extras` in the unit schema and the course bundle; core-only counting in `packages/core/src/progress/proven.ts` and `packages/core/src/progress/catchUp.ts`; the extension area; the speaking tasks and the new lines on the level map. With the first extension lessons (2026-12-14) the engine holds §3's line too: a path lesson never counts or glosses a word that only an extension lesson introduces, and an extension lesson knows the path of its unit and the unit's extension lessons before it (`introducedByLesson` in `packages/core/src/engine/answers.ts`, `introducedIdsAt` in `packages/core/src/text/word-gloss.ts`).
- Content: the sort of §2 (PR #360); a path lesson for the core words of the three lessons §3 names, before they move; then extension lessons for the extension rows, at low priority.
- The pending Oxford rows (project files `coverage/oxford-patches/`) are not applied as they are; their rows enter after the sort, each core or `extra: true`.
