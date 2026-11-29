# ADR 0033 · Explanations and new content: the model that writes them best, at maximum effort

- Status: **accepted** (Ben, 2026-11-29, project thread "לשפר את ההסברים בקורס": "שים לב להכניס כחוק מעכשיו שההסברים ויצירת תוכן חדש מ-0 חייבים להיות ברמת מאמץ מקסימלית ובמודל הכי חזק שיודע לעשות את זה").
- Amends: [ADR 0006](0006-full-syllabus-to-c2.md) §6 (the models of the three content subagents) and [delegation/README.md](../../delegation/README.md) (its tiers, which split content between T2 and T3).
- ADR 0016: serves goal 1 (the explanations and the exercises are what the learner learns from).

## Context

ADR 0006 §6 and `delegation/README.md` split the work by cost: expensive models make the few decisions that matter and cheaper ones do the volume. For content that meant unit specs and lesson YAML at T2, exercise variants, distractors and transliterations at T3, and a T3 subagent (`pack-formatter`) that builds every exercise of a unit, explanations included.

From 2026-11-28 the course's explanations were rated and rewritten with Ben, who chose the new wording of 30 of them (1.10.72); the rating passes also found content errors. On 2026-11-29 he made the rule above.

## Decision

### 1. What the rule covers

1. **Explanations of every kind, new or rewritten:** `explainHe`, `tip_card`, a unit's `grammarTip`, the notes of an `intro_card`, culture cards, a deep lesson's tutor beats (ADR 0026), the reading track's cards, and any other Hebrew that tells the learner what something means or why.
2. **Content written from scratch:** unit specs (`docs/curriculum/uNN.md`), unit packs and lesson YAML, lexicon items, exercises and their distractors, dialogues, stories, sentence banks, and the translations and transliterations of new Arabic.
3. **The review of that work** (`content-reviewer`, `delegation/templates/review-checklist.md`): its fix lists are wording too.

Not covered: code, tests, tools, screen specs, docs that are not content, and mechanical work that writes no new wording (an import, a field moved for the validator, a rename).

### 2. Who does it

1. The work is done by the **most capable model available** for it, at the **maximum effort** setting, and never handed to a cheaper model or a lower effort.
2. "Most capable" means the model that does this work best on the evidence: Ben's ratings of what it wrote, or a side-by-side of two models on the same brief that he picks from. It is not the newest model, the largest, or the one a vendor ranks first. A session moves this work to another model only when there is evidence that the other one writes it better (Ben, 2026-11-29, asked whether to move this thread's explanations to a newer model: only if it will do the job better).
3. A session asked for such work checks its own model and effort first. If either is lower, it says so and asks to switch before it writes anything.
4. A subagent that writes or reviews such work runs on the session's model at maximum effort. The Cursor subagents in `.cursor/agents/` take `model: inherit`, so they run on the model of the chat that starts them.
5. This ADR names no model: which one writes best changes faster than the docs. When it is not clear, the session asks Ben, and can offer him a side-by-side.

### 3. What keeps the tiers

Code, tests, screen and feature specs, mechanical refactors, and checks that write no learner-facing wording keep the tiers of `delegation/README.md`.

## Consequences

- `delegation/README.md` has a content tier above T1–T3; T2 and T3 no longer own unit specs, lesson YAML, exercise variants, distractors or transliterations. The flow, the subagent table and the templates table say so, and so do the two briefs `delegation/templates/unit-spec.md` and `lesson-content.md`, the review checklist and `delegation/unit-pack/FORMAT.md`.
- `.cursor/agents/unit-designer.md`, `pack-formatter.md` and `content-reviewer.md` take `model: inherit`.
- CLAUDE.md states the rule among its hard rules.
- A unit costs more to write and may take longer. The gate is unchanged: the validator, the review checklist, Ben's listening and his review of explanations.

## Considered and rejected

- Keeping the cheaper tiers for content, with a strong reviewer after them: the reviewer rewrites what it rejects, so the work is done twice, and what it misses reaches the learner.
