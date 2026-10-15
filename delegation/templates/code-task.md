# Code task brief: {{WP_ID}} · {{TITLE}}

> Checked against the code on 2026-10-15 (validator, unit-pack importer, schema).

**Tier:** {{T2|T3}} · **Lane:** {{F|A|C|L|S|W|R}} · **Plan:** `docs/plans/2026-10-audit.md` §{{section}} (the current fix plan; `2026-10-next-level.md` is historical) · **Bugs / ADR:** {{BUG-xx, ADR 000x §y}}

> Every code brief is self-contained: a cheaper model should not need to explore. List what to read, what to change, and how "done" is checked. One WP is one brief, one worktree and one squash or cherry-pick into the integration branch.

## 0. Start
1. `git reset --hard {{integration-branch}}` (agent worktrees can start at an older commit).
2. Read `CLAUDE.md`, then the files below.
3. `pnpm install --frozen-lockfile --prefer-offline && pnpm build-content`

## 1. Read first
- `{{path}}` — {{why}}

## 2. Context
{{The bug or feature in 3–6 sentences: what happens today (file:line), why it is wrong, evidence such as the reproduction, audit output or CI log.}}

## 3. Do
1. {{step: concrete change, with the function or type signature when it is an API}}
2. {{tests first when fixing a bug: a test that fails before the fix}}

## 4. Owns (the only files you may change)
- `{{path or glob}}`

If another file must change, stop and report why. Never touch other lanes' files, `docs/` (T3), or any Arabic, Hebrew or transliteration in `content/`, unless this brief owns it.

## 5. Rules
- `packages/core` is pure TS: no React Native, no I/O, no clock (`Date.now()` / `new Date()`), no randomness without a seed.
- Match the surrounding style (comment density, naming, extensionless relative imports in packages/*).
- Hebrew UI copy: `{masc|fem}` for learner gender, `{ar:…}` for Arabic, never « ». No new Arabic.
- No secrets in the repo; no network calls in tests.
- Content (`content/**/*.yaml`) is edited as TEXT, line by line: never load and re-dump YAML (it reorders keys, drops `# TODO(native)` comments and turns a 22-line fix into a 4,000-line diff). The brief states the expected diff size; check it with `git diff --stat`.

## 6. Done when
- [ ] `{{command}}` passes (start with the narrowest test command, end with `pnpm check`)
- [ ] ★ only when the plan marks it (accounts are switched off for e2e): `E2E_NO_ACCOUNTS=1 EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web && CHROMIUM_PATH=/opt/pw-browsers/chromium pnpm --filter @app/mobile e2e:web` (`E2E_UNITS=u01,u02` limits it to a prefix of the course)
- [ ] `git diff --stat` shows only owned files

## 7. Hand back
Commit in the worktree (`git add -A && git commit -m "<one sentence ending with a period>"`), no push. The final message gives:
- the worktree path, branch and commit SHA(s);
- a short summary and any design decisions;
- the tail of each acceptance command's output;
- anything skipped or failing, said plainly.

The reviewer (T2, or T1 for 🔒 WPs) checks it with `delegation/templates/code-review-checklist.md`.
