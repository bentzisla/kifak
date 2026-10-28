# doc-lint

Keeps the Markdown docs honest against the code. `node tools/doc-lint/index.mjs` prints one `file:line message` per problem and exits 1 when there are any; `pnpm test` runs the same check through `doc-lint.test.mjs` (the last test lints the real repo). No dependencies.

## What it reads

`CLAUDE.md`, `README.md`, `AGENTS.md` at the root, every `.md` under `apps/`, `backend/`, `packages/`, `tools/`, `docs/` (except `docs/adr/` and `docs/plans/`, which are historical records), `delegation/` and `.cursor/agents/`. The file list comes from git (tracked plus untracked-not-ignored), so `node_modules`, build output and other local files never count.

## Checks

1. **Links.** A relative `[text](path)`, `[text](path#anchor)` or `[ref]: path` must point to an existing file or folder (resolved from the Markdown file; a `:line` suffix is stripped). `http(s):`, `mailto:`, `#anchor`-only and absolute links are ignored.
2. **Backticked repo paths.** An inline code span that starts with `apps/`, `packages/`, `tools/`, `backend/`, `content/`, `docs/`, `delegation/`, `.github/` or `.cursor/` must exist. A trailing `:line` or punctuation is stripped; only the first word of the span is read. Spans with `*`, `<…>`, `{a,b}`, `{{X}}`, `…`, `...`, `XX` or `uNN` / `lN` placeholders are patterns and pass when anything matches. Paths through `generated/`, `android/`, `ios/` and `node_modules/`, and paths git ignores (for example a local `.dev.vars`), are not checked. Fenced blocks are not scanned for paths.
3. **pnpm scripts.** In code spans and fenced blocks, `pnpm <name>`, `pnpm run <name>`, `pnpm --filter <pkg> <name>` (also `-F`, `--filter=`) and `pnpm -r <name>` must name a script in the root `package.json` or in the workspace package called `<pkg>` (found through `pnpm-workspace.yaml`). pnpm builtins (`install`, `add`, `exec`, `dlx` and so on) are ignored, except that `pnpm [--filter x] deploy` is flagged when a `deploy` script exists, because the builtin runs instead: write `run deploy`.

4. **ADRs** (`adr.mjs`). An ADR's `- Amends:` / `- Also amends` / `- Supersedes:` lines name the ADRs it changes (links up to "Not amended"); each of those must list it in its own `- Amended by:` header line, and `docs/adr/README.md` must have a row for every ADR whose "Amends" and "Amended by" columns say the same. (The ADR bodies are still not scanned for links and paths.)

Anything the checker cannot interpret with confidence (glob or path filters, `...pkg` selectors, `-C <dir>`, placeholders) is skipped, never flagged.

## Fixing a problem

The code is the truth: update the path or reword the sentence. If the checker is wrong, fix `lint.mjs` and add a test. Only for a deliberate exception, add `{ "file", "text", "reason" }` to `allow.json` (`text` is the exact offending token printed by the check: the path, link target or `pnpm <name>`); an entry that no longer matches is itself reported. The list is kept empty.
