# ADR 0036 · The path's layout: one line of speaking goals, extension words beside it

- Status: **accepted** (Ben, 2026-12-05, project thread "לתכנן מסלול שמוביל מהר לדיבור"). His ask: "צריך לתכנן את המסלול (גם גרפית) מחדש כדי שיהיה אפשרי באמת להתקדם הכי מהר שאפשר אבל גם לבחור אם ללמוד עוד מילים בכל רמה". On the [design](https://claude.ai/artifact/RYhvyBEKXhim5NFSA7BqQU) (five screens: the path in the middle of A2, Today, the end of A2, A2's extension words, and the path with them chosen into it): "נראה טוב". On a test to skip a whole level, proposed with it: "לא עכשיו, אחר כך".
- Amends: [ADR 0035](0035-speaking-path-and-extension-words.md) §3 (a level the learner puts in the path gets its extension lessons on it) and §4 (the speaking tasks are content, with their own file). **Not** amended: what the path teaches and what a level counts (ADR 0035 §1, §2, §4), the level boundaries, ADR 0027's two markers on the level map, the order of the units.
- ADR 0016: serves goal 1 (each step says what it lets the learner say) and goal 2 (an honest picture of what the learner can do).

## Context

ADR 0035 decided what the path teaches: the grammar, the conversation tools and the core words, with the extension words off it. It left open how the path is drawn and where a learner who wants more words finds them. The Path tab today shows one section at a time behind a picker, each unit as a cover, the current unit's lessons, its checkpoint and the section refresh. The level lives only in Profile's level map. Nothing on the path says what the learner can already say, or what the next thing to say is and how far it is.

The sort of ADR 0035 §2 put numbers on the extension words: 139 belong to the topics of A2's units (u17–u24), about 20 lessons, and 61 of them to u21 alone. Choosing them into the path is a real cost, so it has to be a choice, made per level, with the cost shown.

## Decision

### 1. One line, by level

- The Path tab draws the course as one line, grouped by level: A1 (u01–u16), A2 (u17–u24), B1 (u25–u42), B2 (u43–u62), then the deepening units with no level claim (ADR 0027 §6). The reading units, for a learner whose reading track is on the path (ADR 0025 §3), come first. Sections stay, as names under their level.
- Each level is a **station** on the line:
  - a finished level folds into one row (its name, its sections, its units), which opens on a tap;
  - the level the learner is working through is open: its name and meaning (`MEANING`), its units as segments filled by the share done, and the lessons left to its end with the time at the learner's pace when there is one (`studyPace`). It says the learner is working on it, never that they have it: ADR 0027's markers stay in the level map;
  - a level ahead is one station with its name, its sections and its unit count.
- Inside a level the units are drawn as today: the current unit as the big cover with its lessons, catch-up lessons, checkpoint and "what you will know"; the others as slim covers, a unit ahead faded. The section refresh keeps its row.

### 2. Speaking goals on the line

- Each level's speaking tasks (ADR 0035 §4) are drawn on the line as **goals**, each right after the last unit it names (after that unit's checkpoint when it has one). A goal is:
  - **reached** when every path step of its units is done: "עכשיו אפשר", the task, and a sentence the learner can now say;
  - **next** when it is the first goal not reached: a card with the task, a sentence, the lessons left to it, and a bar of its lessons done;
  - **ahead** otherwise: the task, in one quiet line.
- The lessons left count the path steps of its units not done yet and the open catch-up lessons in them (Continue plays those first). Extension lessons never count toward a goal, wherever they are (§6).
- A goal's data: its level, the Hebrew line of the task, one or two sentences that do it (taught by its last unit, with `heTranslit`, gendered where the text is), its units, and its checkpoint if it has one. 4–6 goals per level (ADR 0035 §4).
- The goals are content, written under [ADR 0033](0033-content-by-the-most-capable-model.md): `content/reference/speaking-goals.yaml`, checked by the validator (the units exist and are on the path in order, every sentence is a taught form by the goal's last unit, the Arabic rules of CLAUDE.md), compiled into the bundle as an optional key. This replaces ADR 0035 §4's "next to `CAN_DO`".

### 3. Today shows the next goal

Under Continue, Today shows the next goal: the task, its sentence, the lessons left and the bar. A tap opens the Path tab at the goal. Continue stays the one big action. No card when the path is finished or the next goal's units are not written yet.

### 4. Extension words beside the line

- After the step that closes a level (its last unit's checkpoint and the section refresh), a dashed **spur** leaves the line: "מילים נוספות ל-{level}", "לבחירה", the lessons and the words it holds (the words learned of them, once started), and a few of its topics. It is not on the line: no node, nothing it blocks, and the path's current step never points at it. A folded level keeps its spur.
- A level's extension words are the extension lessons (`extras`) of the units in its range, whatever the CEFR tag of each word: a unit's extension lessons hold words of its topic (ADR 0035 §3).
- A level with no extension lesson written has no spur.

### 5. The extension area

The spur opens the level's **extension area**: one line on what these words are (not needed to speak at that level, good to know, never blocking and never changing the level), the choice of §6, the words learned of the total, and the extension lessons grouped by unit ("אחרי יחידה 21 · לתאר אנשים ומקומות"), each with its title, a few of its Arabic words and its word count or its progress. A unit's extension lessons open once the unit's last path step is done. A long group shows its first lessons and "ועוד {n}". Practice does not push them (ADR 0035 §3).

### 6. Beside the path or in it: a choice per level

- Each level has a learner preference, **beside the path** (the default) or **in my path**. The area shows the cost where the choice is made ("מוסיף ל-A2 עוד 20 שיעורים").
- For a level in the path, each unit's extension lessons go right after the goal that unit leads to (the first goal at or after the unit), so they never delay a goal. Continue plays them: a new step of [docs/02 §3](../02-architecture.md)'s order, after the catch-up lessons and before the next lesson, for an open extension lesson of a level in the path whose goal is reached. The path draws them with a dashed node and a "מילים נוספות" tag; a unit's finished ones fold into one row. The level's station says the choice, with a link to change it.
- The path's steps and `nextIndex` do not change: extension lessons are a gate like the catch-up lessons, so the path stays the same list for every learner and every device.
- Back to "beside" takes them off the line at once. Nothing learned is lost, and in either place they never count toward a goal, the level cap or the proven marker (ADR 0035).

### 7. The end of a level

When the step that closes a level is done, the app shows once a **level end**: the level's material finished, its meaning, its goals each checked, and two actions: "ממשיכים ל-{next level}" with the next unit (Continue's next step, the main button) and "קודם עוד מילים של {level}" with its lessons and words (opens the extension area; only when the level has extension lessons). A footnote: both are possible, the extension words wait beside the path and do not change the level. The level end says the material is finished; whether the level is proven stays in the level map (ADR 0027 §2).

### 8. No level test-out for now

A test that skips a whole level was proposed with the design, and Ben chose later. ADR 0008 §6's fast track inside a unit stays as it is, and its "a placement test for new learners is later" still holds.

## Consequences

- **Content:** `content/reference/speaking-goals.yaml` with the goals of A1, A2 and B1 (B2 once its units are written), under ADR 0033. The A2 goals on the design are a draft. Extension lessons stay low priority (ADR 0035).
- **Schema and bundle:** the unit's optional `extras` and the optional speaking goals in the bundle and the packs; older apps drop both, so no schema version change.
- **Validator:** `extras` lessons follow the lesson rules; ADR 0035 §3's test rule; the goals file.
- **Core:** the level ranges of the line; the goals' states and lessons left; the extension lessons of a level and their progress; the in-path gate in `continueAction`; the step that closes a level.
- **App:** the Path tab redrawn; Today's goal card; the extension area; the level end; the per-level preference.
- **Docs:** `docs/screens/learn-path.md` for the new layout, a screen spec for the extension area and the level end, docs/02 §3's Continue order, docs/05 for `extras` and the goals file.
- **Release:** a version with a What's new line, together with the sort of ADR 0035 (it changes A2's and B1's ceilings).
