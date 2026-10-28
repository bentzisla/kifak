# Delegation Protocol (model tiers)

> Checked against the code on 2026-10-15: every command, path and rule below was compared with `tools/validate-content`, `tools/unit-pack`, `package.json` scripts and `.cursor/agents/`. The contents a brief asks for (exercise counts, production ratio, story lesson shape, required fields) are the ones the current validator accepts.

This project is designed so that expensive models make the few decisions that matter and cheap models do the volume.

## Tiers

| Tier | Models | Owns | Never does |
|---|---|---|---|
| **T1 Architect** | Opus-class | `docs/00-vision.md`, `02`, `04`, `05`, ADRs, templates in this folder, final review of T2 output, resolving conflicts between docs | Bulk content, boilerplate |
| **T2 Specifier** | Sonnet-class | Unit specs (`docs/curriculum/uXX.md`), screen/feature specs, design system, lesson YAML for new units, code for non-trivial modules (lesson engine, sync, speech), reviewing T3 output | Changing a 🔒 decision or the curriculum constitution (`04-curriculum.md` §2–4) — escalate instead |
| **T3 Executor** | Haiku, Gemini Flash, DeepSeek, etc. | Exercise variants & distractors from an approved unit spec, translations/transliterations to check, UI components from a screen spec, tests from a spec, mechanical refactors | Inventing new vocabulary, deciding dialect questions, touching `docs/` |

**Humans:** a native Levantine speaker approves Arabic (`reviewStatus: native_approved`); no model can set that status. No reviewer is available for now ([ADR 0024](../docs/adr/0024-work-without-a-native-reviewer.md)): Arabic merges as `draft` after the validator, the review checklist and Ben's listening, and every doubt goes to [docs/native-review-backlog.md](../docs/native-review-backlog.md) or a `# TODO(native)`.

## Flow

```
T1 writes/updates constitution docs + template
  └─▶ T2 receives: task brief (templates/*.md) + the docs it references  →  produces spec / YAML / module
        └─▶ automated gate: tools/validate-content, typecheck, tests
        └─▶ T2 splits leaf work into T3 briefs (templates/t3-task.md)  →  T3 output
              └─▶ automated gate  →  T2 reviews with templates/review-checklist.md
  └─▶ T1 spot-checks (≥ 1 in 5 units fully, all grammar tips, all msaContrast cards)
  └─▶ merge as draft  (native review deferred, ADR 0024)
```

## Cursor subagents (ADR 0006)

The flow above runs as three project subagents in `.cursor/agents/`, driven unit by unit from `docs/07-syllabus.md`:

| Subagent | Tier / model | Input → output |
|---|---|---|
| `unit-designer` | T2, Sonnet-class | unit id → `docs/curriculum/uNN.md` (sub-topics, frames, items, sentence bank, dialogue, story, Hebrew bridge, audio notes, open questions) |
| `pack-formatter` | T3, Flash-class | approved spec → `delegation/unit-pack/out/uNN.pack.yaml` → import → validator green |
| `content-reviewer` | T2, Sonnet-class, read-only | spec + pack + content → `approve` / `fix` / `escalate-to-T1` |

The orchestrator (T1) runs them in order per unit, spot-checks specs (≥ 1 in 5), sends `fix` lists back to the formatter (or the designer when the fix is linguistic), and never lets a model set `native_approved`. Audio comes afterwards from ElevenLabs, never Azure (ADR 0015 §5b): `pnpm tts:manifest`, then the flow in `tools/tts-eleven/README.md` up to a listening page for Ben; a new line stays silent (and `node --test tools/tts-eleven` red) until he picks a take.

## Rules for every brief

1. **Self-contained.** List exact files to read (paths), the output path, and the acceptance criteria. Cheaper models don't explore well — give them what they need.
2. **One output per brief.** One unit spec, one screen, one component.
3. **Cite the constitution, don't paraphrase it.** "Follow `docs/04-curriculum.md` §3 MSA Guard" — never restate rules partially.
4. **Unknowns are flagged, not guessed.** Any Arabic the model is <90% sure is used in Palestinian speech gets `# TODO(native): …` and `reviewStatus: draft`.
5. **Machine-checkable acceptance criteria** first (`pnpm check`, or at least `node tools/validate-content/index.mjs content` with 0 errors, and its warnings read; tests green), human-judgment criteria second.

## Templates

| Template | Used by → for |
|---|---|
| [templates/unit-spec.md](templates/unit-spec.md) | T1→T2: write a unit spec (`docs/curriculum/uNN.md`; 24 exist, u01–u24). Exemplar: [docs/curriculum/u01.md](../docs/curriculum/u01.md) |
| [templates/lesson-content.md](templates/lesson-content.md) | T2→T2/T3: turn a unit spec into lesson YAML |
| [unit-pack/FORMAT.md](unit-pack/FORMAT.md) | Any model: write a WHOLE unit (vocab, translations, transliteration, lessons, dialogue) as one `.pack.yaml`; start from [TEMPLATE.yaml](unit-pack/TEMPLATE.yaml); `node tools/unit-pack/index.mjs import` turns it into `content/` |
| [templates/screen-spec.md](templates/screen-spec.md) | T1→T2: specify a screen |
| [templates/t3-task.md](templates/t3-task.md) | T2→T3: leaf task |
| [templates/code-task.md](templates/code-task.md) | T1/T2→T2/T3: one code work package from `docs/plans/2026-10-audit.md` (the current fix plan) (worktree, owned files, acceptance) |
| [templates/code-review-checklist.md](templates/code-review-checklist.md) | T2/T1: review a code WP before it is merged |
| [templates/review-checklist.md](templates/review-checklist.md) | T2/T1: review output |
