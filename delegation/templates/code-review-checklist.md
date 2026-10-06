# Code review checklist (T2 reviews T3, T1 reviews 🔒 WPs)

Verdict: **approve** · **fix** (list each item with file:line) · **escalate** (scope, ADR or security question).

## Scope
- [ ] Only the brief's owned files changed (`git diff --stat`). Nothing generated (`generated/`, `dist-web/`, `e2e-shots/`) is committed.
- [ ] The change does what the brief asks, no more: no drive-by refactors, renames or reformatting.
- [ ] Content edits are minimal text edits: `git diff --stat content/` matches the expected size, and no YAML file was re-serialized.
- [ ] No ADR-level change slipped in (new dependency with native code, new backend surface, schema change) without the brief saying so.

## Correctness
- [ ] A bug fix has a test that fails without the fix (check by reading the test against the old code).
- [ ] Edge cases: empty lists, first/last item, day boundaries and DST (use `localDay` helpers, never 24 h arithmetic), learner gender `m`/`f`, signed-out and offline states.
- [ ] Core stays pure: no clock, no I/O, no React Native imports, deterministic output for a given seed.
- [ ] Merges and derivations (sync) are idempotent and order-independent; property tests cover them.
- [ ] Persistence: one transaction per logical write; migrations are additive and tested against an old-schema fixture.

## Security and privacy (backend, auth, sync, friends)
- [ ] Every endpoint authenticates and authorizes by the caller's user id. No user id is taken from the request body for access decisions (IDOR).
- [ ] Inputs are validated with the `@app/sync-protocol` Zod schemas. Limits are enforced (sizes, counts, XP).
- [ ] No tokens, emails or names in logs or error messages. Refresh tokens are stored hashed only.
- [ ] Account deletion removes every row of the user.

## App
- [ ] Hebrew copy follows the conventions (`{masc|fem}`, `{ar:…}`, no « »). Arabic only from the lexicon.
- [ ] Accessibility labels on new controls; 48 dp touch targets; RTL layout.
- [ ] Works on web (the e2e harness runs there) and degrades quietly when a native module is missing.

## Gates
- [ ] `pnpm check` is green on the merged result; e2e ran for ★ WPs.
