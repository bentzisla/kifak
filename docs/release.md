# Release runbook

How a version of the app gets from a branch to Ben's phone and the web (audit DOC-06). Every release goes through these
steps in this order. Commands run from the repo root unless a step says otherwise.

## 1. On the branch

1. **Version.** Raise `expo.version` in `apps/mobile/app.json` by one patch (`1.9.86` → `1.9.87`). The Android
   versionCode is derived from it (`major*10000 + minor*100 + patch`, so the patch must stay below 100: after `x.y.99`
   comes `x.(y+1).0`). Two branches that bump at the same time collide: the second to merge takes the next number.
2. **What's new.** Two places (open item D9, closed in 1.10.36):
   - **Every version** gets an entry at the top of [changelog.md](changelog.md): the version, the date, and what
     changed, in Hebrew. This is the developer log; the app does not ship it.
   - **Only a change a learner feels** (a new unit, a new feature, a new lesson track) also gets an entry at the top
     of `whatsNew` in `apps/mobile/src/data/changelog.ts`: one short learner-language Hebrew sentence per change (Arabic
     as `{ar:…}`, gendered Hebrew as `{m|f}`), nothing about code, fixes or polish. A version with no such change gets
     no entry, and no sheet opens after the update. The sheet gathers every entry since the version the learner last
     saw; Settings lists the last five, collapsed.
3. **Audio.** No new Azure clip, ever (ADR 0015 §5b). A new or changed line (text, `heTranslit`, `speaker`, voice) needs
   an ElevenLabs take Ben picked (`tools/tts-eleven/README.md`). Until then the line is silent and
   `node --test tools/tts-eleven` fails: the release waits for Ben's ear, or the line goes out of the release.
4. **Schema.** A change an older app cannot show (a new exercise kind, a new required field) raises
   `CONTENT_SCHEMA_VERSION` and `SUPPORTED_SCHEMA_VERSION` together (CLAUDE.md, "Architecture in brief"). The Worker
   serves the packs, so it must be deployed with or before the app (step 3 does that on every push to `main`).
5. **`expo.extra` changed?** Export with `npx expo export --clear …`: Metro's cache is shared by every worktree and keeps
   the old values.
6. **Open items.** Delete the rows of `docs/open-items.md` this release closes; add a row for anything left open.

## 2. The gate

```bash
pnpm check                    # validate-content, build-content, typecheck, every package's tests, ESLint (Turborepo replays unchanged packages)
node --test tools/tts-eleven  # the audio gate
```

Both must pass on the commit that will be merged. e2e (`pnpm --filter @app/mobile e2e:web`) only after large changes:
new exercise kinds, player or engine rewrites, new units (CLAUDE.md, "e2e is slow"). GitHub Actions is off (open item
E1), so nothing else runs these for you.

**On Ben's PC** the global pnpm is 10.34 and cannot switch to the pinned 10.28.0; `managePackageManagerVersions: false`
in `pnpm-workspace.yaml` makes `pnpm check` use the installed pnpm, so the same two commands work there.

## 3. Merge

Ben approves the merge to `main` (he usually says yes). Merge only a commit that passed the gate: every push to `main`
deploys on its own. Cloudflare Workers Builds builds the content, the web app and the packs, applies the D1 migrations
and deploys the Worker (`backend/api/README.md`, "Deploy"). A failed deploy shows in the Cloudflare dashboard and is
emailed to the account. By hand, if ever needed: `pnpm --filter @app/api run deploy` (never plain `pnpm deploy`).

## 4. The phone

Whenever a new version lands on `main`, build and install it on Ben's phone from his PC, without asking (project rule):

```powershell
powershell -File tools/phone-build/phone-build.ps1
```

It builds `origin/main` in `C:\dev\ArabicLearning-build` (never the working tree), runs the gate of step 2 there first
and stops on a failure, installs over adb, and publishes the APK to the app's update channel, so every installed app
offers the new version (`/download` is the link for a new learner). Details, flags and troubleshooting: `tools/phone-build/README.md`. From
a cloud session, run it through Remote Control on `C:\dev\ArabicLearning`.

## 5. After

- Tell Ben what is on the phone (the version and its What's new lines).
- Learner reports the release fixes: mark them handled (`backend/api/scripts/reports.mjs`).
- Now and then, on Ben's PC: `node tools/cleanup-worktrees/index.mjs` (dry run) and then `--apply`, to drop the worktrees
  and branches already in `main` (`tools/cleanup-worktrees/README.md`).
