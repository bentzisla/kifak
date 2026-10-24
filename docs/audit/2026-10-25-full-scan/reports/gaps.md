# Gap hunt: what the other audits did not cover (2026-10-24, origin/main 1.9.80, read-only)

Method: read the finding titles of the 23 other reports, then checked the areas the brief lists (reminders, lifecycle, offline, OS support, iOS, web/PWA, Worker cron/scripts, licensing, the `section4` and `claude/catchup-lessons` branches, `.cursor`/AGENTS.md, `.claude` and memory, contributor onboarding, backup, cost exposure) against the code, git and the local disk. Findings that an earlier report already has were dropped (see "Already covered" at the end). I did not open `.claude/p4/p4-google-token.html` (the permission layer refused it); its risk is stated from its name, size and git status only.

Counts: 15 findings (2 high, 5 medium, 8 low). 3 are owner decisions (GAP-05, GAP-08, GAP-13).

---

## GAP-01 · `section4` (59 commits: u30–u32 and all agent work merged into it) exists only on Ben's PC
- **Severity:** high · **Confidence:** high
- **Location:** local branch `section4` (worktree `C:/dev/ArabicLearning-s4`); `git ls-remote --heads origin section4` prints nothing; `git branch -vv` shows its upstream as `origin/main [ahead 59, behind 70]`.
- **Evidence:** `git rev-list --count section4 --not --remotes` = 59. It holds u30–u32 (3 lexicon files, 3 curriculum specs, 3 units), the 4,525-line change to `tools/tts-azure/manifest.json`, and the merges of 12 `worktree-agent-*` branches. Looping over every local branch, **the only commits not reachable from a remote or from `section4` are 3 stragglers (GAP-03)**, so `section4` is the sole copy of all of that. Its audio is not made yet (Ben's listening is pending), so it cannot merge to main (`tools/tts-eleven/eleven-only.test.mjs` fails while a u25+ clip is missing), and it will stay unpushed for as long as that takes.
- **Why it matters:** u30–u32 are about 10k lines of authored content plus agent time; one disk failure, a `git worktree remove`, `git branch -D` during the OPS-04 cleanup, or a clean-up script that treats `worktree-agent-*` as disposable loses them. Memory says "wait on the `section4` branch", so it is also the branch most likely to be cleaned by mistake.
- **Best fix:** `git push -u origin section4` now (the repo is private). Add one line to CLAUDE.md and to the OPS-04 cleanup plan: "never delete a branch with commits `--not --remotes`". Effort **S**.

## GAP-02 · Ben's irreplaceable inputs sit in gitignored folders and a user profile, with no backup or copy in the repo
- **Severity:** high · **Confidence:** medium (I cannot see his backup setup; nothing in the repo or docs mentions one)
- **Location:** `C:\dev\ArabicLearning\tts-samples\` (355 MB, gitignored): holds `catchup-verdicts.json` (Ben's per-line verdicts, named in memory `catchup-audio-flow`), the `eleven-uNN` take folders, `retake` takes and `mark.html` pages; `C:\dev\Characters\` (42 MB, the AI character JPGs that `tools/char-art` cuts, 9 characters × 5 moods; the command in CLAUDE.md even prints the path as `C:devCharacters`); `C:\Users\bentz\.claude\projects\C--dev-ArabicLearning\memory\` (19 files that hold rules the repo lacks); `tools/tts-triage/` (untracked Python, Gemini second-ear experiment); `.claude/skills/triage-reports` (untracked skill).
- **Evidence:** `.gitignore` has `tts-samples/` and `generated/`; `git status` shows `?? .claude/` and `?? tools/tts-triage/`; only the *accepted* mp3s and `applied/*.json` are in git. The listening Artifact (`claude.ai/artifact/QBGg…`) is the other place his verdicts live.
- **Why it matters:** the applied mp3s are safe, but the non-accepted takes (each cost ElevenLabs credits and a listening round), Ben's verdicts (which say *why* a take was rejected), and above all the character source images (Gemini output he approved; not reproducible) have one copy. A lost verdicts file means re-listening to units he already judged ("don't let me listen to everything in vain" is his stated rule).
- **Best fix:** (1) move the verdict files (small JSON) into the repo under `docs/audio/verdicts/`; (2) copy `C:\dev\Characters` into a private repo or the cloud drive, and put the real path in `tools/char-art/README`; (3) a weekly zip of `tts-samples/` and the memory folder to OneDrive/Drive (a scheduled task); (4) commit `tools/tts-triage` (with `.venv` ignored; it already has its own `.gitignore`). Effort **S**.

## GAP-03 · An unmerged commit with Ben's u24 respelling rows and the `--wasl` rule lives only in an agent worktree
- **Severity:** medium · **Confidence:** high
- **Location:** branch `claude/nostalgic-germain-03e9f1` = commit `ce1e9246` (2026-10-20) in `.claude/worktrees/nostalgic-germain-03e9f1`; touches `tools/tts-eleven/respell.json`, `text.mjs`, `text.test.mjs`. Two other local-only commits: `testing-build` (config, obsolete) and `build/next` (obsolete).
- **Evidence:** `git cherry origin/main claude/nostalgic-germain-03e9f1` = `+`; `git show origin/main:tools/tts-eleven/respell.json | grep -c "قصّة\|رجعت"` = 0, and `grep wasl tools/tts-eleven` on main finds nothing, although `tts-samples/eleven-wasl/` exists and the plan docs refer to it. The commit message says "five respelling rows from Ben's u24 picks".
- **Why it matters:** the applied u24 mp3s are fine, but any regeneration of those lines (a retake, a later unit with `على + ال`, or a catch-up lesson using قصّة/رجعت) silently goes back to the pronunciation Ben rejected ("aṣa" without the gemination).
- **Best fix:** cherry-pick `ce1e9246` onto a PR (tests included), then delete the worktree. Effort **S**.

## GAP-04 · `.claude/` is untracked and not ignored, and holds a 163 KB file named `p4-google-token.html`
- **Severity:** medium · **Confidence:** high on the facts, unknown on what the file contains (not opened)
- **Location:** `C:\dev\ArabicLearning\.claude\p4\p4-google-token.html`; `.gitignore` only ignores `.claude/settings.local.json` and `.claude/worktrees/`; `git check-ignore -v` on the file returns rc 1; `git status` lists `?? .claude/`.
- **Evidence:** `git ls-files | grep -c '^\.claude'` = 0, so the project's only skill (`triage-reports`, which pulls learner reports) is versioned nowhere, and a `git add -A` / `git add .` would stage a file with "google-token" in its name. The repo is private (`gh repo view` → PRIVATE), which limits but does not remove the risk (the Worker serves the same repo's output; forks; a later public release).
- **Why it matters:** a Google token in git history is an incident; the history also cannot be cleaned without a force-push of a repo with 380 branches. And the skill that the weekly learner triage depends on is one `rm -rf` away.
- **Best fix:** check what the file is and delete it if it is a stale OAuth debug page; add `.claude/p4/` and `.claude/*.html` to `.gitignore`; `git add .claude/skills` (a skill is code). Add a pre-commit check (or a line in `tools/doc-lint`) that fails on files matching `*token*`, `*secret*`, `.dev.vars`. Effort **S**.

## GAP-05 · The Android package, iOS bundle id, URL scheme and slug contain "duolingo", and the package id cannot change after the first store upload
- **Severity:** medium-high · **Confidence:** high
- **Location:** `apps/mobile/app.json`: `"package": "com.bentzisla.arabicduolingo"`, `"bundleIdentifier": "com.bentzisla.arabicduolingo"`, `"scheme": "arabicduolingo"`, `"slug": "arabic-duolingo"`; invite deep links `arabicduolingo://add/<code>` in `backend/api/src/routes/invitePage.ts`; Google OAuth Android client and `AUTH-SETUP.md` bind to the package; the GitHub repo is `arabic-duolingo`.
- **Evidence:** grep over apps/backend/packages (excluding node_modules/generated) shows the string in 9 places; `backend/api/src/friends/handleBlocklist.ts` even blocks the handle "duolingo", so the owner knows the name is someone else's. No report, ADR or open item mentions the trademark.
- **Why it matters:** Duolingo is a registered trademark; Google Play and the App Store reject or take down apps whose title, *package* or description suggest affiliation, and a package id is permanent. Renaming later also means a new OAuth client (package + SHA-1), a new install (Ben's rule "never uninstall: it wipes local progress"), and every shared invite link breaks. Every release before the rename raises the cost.
- **Best fix:** owner decision now, while Ben's phone is the only install: pick a neutral id (for example `com.bentzisla.arabic.spoken` / scheme `arabicspoken`), keep the old scheme as a second intent filter for one release, register the new Android OAuth client, and let Ben sign in on the new install to pull his progress through sync (he should sign in first on the old app). Effort **M**.

## GAP-06 · The web app, which is the whole iPhone path, has no service worker: not installable offline, and the shell cannot start without network
- **Severity:** medium · **Confidence:** high
- **Location:** `apps/mobile/public/` has only `manifest.webmanifest` and icons; `grep -rl "serviceWorker\|workbox"` over src, public, backend/api finds nothing; `docs/02-architecture.md` (Web app row) promises "installable from Safari" for "iPhone users until an iOS store build exists".
- **Evidence:** the export is 82 MB (`dist-web`), with a 9.7 MB entry JS; `_headers` makes hashed files immutable for a year, so a *warm browser cache* helps, but the HTML shell (`/`, `/learn`) is not cached for offline, and iOS evicts caches of sites not opened for 7 days (architecture.md:31 already notes the storage side of this). The product's own promise (CLAUDE.md "bundled and usable offline") is true only on Android.
- **Why it matters:** an iPhone learner on a train or abroad opens the home-screen icon and gets Safari's "not connected" page; every cold start on mobile data downloads megabytes again. Audio clips are fetched one by one on first play.
- **Best fix:** a small service worker (Workbox `precache` of the shell + `runtime cache-first` for `/assets/*` and `/content/*`, cap 300 MB), registered from `+html.tsx` on web only, plus an "available offline" line in Settings. Effort **M**.

## GAP-07 · Every web e2e runs in Chromium; the iPhone browser is never exercised
- **Severity:** low-medium · **Confidence:** high
- **Location:** `apps/mobile/e2e/course.web.mjs:7`, `challenge.web.mjs:15` (`import { chromium } from 'playwright'`); CI `e2e-web` job.
- **Evidence:** no WebKit or Firefox project anywhere; the speech check is off on web by design (`features/speech/engine.ts:21`), so web iPhone learners rely on the audio path: `useAutoPlayOnce` (Speak.tsx:21) calls `play()` 250 ms after mount, outside the click's call stack; Safari applies the autoplay/user-activation rules more strictly than Chrome (and `playsInSilentMode` has no meaning in HTML audio).
- **Why it matters:** the only iOS users the course has are on WebKit; a regression there (audio not starting, `100dvh`, `env(safe-area-inset-*)`, localStorage quota/eviction) is invisible to every gate.
- **Best fix:** add Playwright's `webkit` as a second project for a *smoke* subset (`E2E_UNITS=u01` plus the audio-start check), run in CI nightly. Effort **S** (the browser comes with Playwright).

## GAP-08 · Streak and daily reminder ignore Shabbat and Yom Tov, for a Hebrew-speaking audience
- **Severity:** medium · **Confidence:** medium (product judgement; no report or ADR discusses it)
- **Location:** `features/reminder/reminderLogic.ts` (`planReminders` schedules every one of the next 30 days), `packages/core/src/progress/streak.ts`, friend nudges (ADR 0010); grep for שבת / Shabbat in docs finds only the weekday lesson.
- **Evidence:** a reminder is planned for Friday evening and Saturday like any day; a learner who keeps Shabbat cannot study from Friday sunset to Saturday night, so a streak of N days ends every week unless they study on Friday before sunset (and a streak of 7+ needs a Friday-and-Sunday habit). On Yom Kippur and the two-day diaspora Yom Tov the same.
- **Why it matters:** an observant fifth of the target audience gets either a broken streak or a reminder that lands at the wrong time. ADR 0016 rejects streak freezes ("no random rewards, no freeze"); a *calendar-based* exemption is a different thing (the streak does not require a day that the learner cannot take) and fits "honest picture of ability, regular practice without pressure".
- **Best fix:** owner decision first. Cheapest form: Settings "מצב שבת" (off by default) that (a) skips reminders from Friday 16:00 to Saturday 21:00 local, (b) does not count Saturday (and Friday evening) as a missed day in `deriveStreak`, using a fixed local-time window rather than astronomical times. Effort **M**; needs an ADR.

## GAP-09 · The ElevenLabs licence check covers 2 of the 12 voices now in use
- **Severity:** medium-low · **Confidence:** medium
- **Location:** `docs/plans/2026-10-elevenlabs-tts.md` §1–§2 ("checked 2026-10-13" for Hadi N and Salma, "notice period 730 days"); `tools/tts-eleven/voices.json` (12 more `id`s since u27: Sara, Haneen, Faris, Daoud, Layla, Bilal A, Leila, Ghaida and the rest).
- **Evidence:** `voices.json` has no per-voice `licence`, `notice_period`, `category` (library/designed/cloned), `checked` or `creator` field; `voices.mjs` "shows notice period" but its output is not recorded. Two are designed by Ben (fine); the rest are Voice Library voices, whose creators can withdraw them (the plan itself says so), and some library voices are cloned from real people.
- **Why it matters:** Every unit from u27 on is voiced per character, so a withdrawn voice means all of that character's future lines (and any retake) sound different from earlier units, mid-course. Withdrawal does not touch clips already generated, but the plan only stays true if the notice period is known. There is also no note of which ElevenLabs *plan tier* is required for the commercial licence, or that the clips were generated while subscribed.
- **Best fix:** add a table to the plan (voice id, name, category, creator, notice period, date checked, plan active when generated) filled by `voices.mjs --json`; a yearly re-check task. Effort **S**.

## GAP-10 · No third-party licence notices: no LICENSE, no in-app "open source licences" page, font and library notices are not distributed
- **Severity:** low (before any store release: medium) · **Confidence:** high
- **Location:** repo root has no `LICENSE`/`NOTICE`; the app has no licences screen (grep for "רישיונות", "Licen" in `src`); dependencies are MIT (37), Apache-2.0 (1), ISC (1), and `@expo-google-fonts/rubik` and `noto-naskh-arabic` are `MIT AND OFL-1.1` (checked from `node_modules/*/package.json`).
- **Evidence:** the APK bundles Rubik and Noto Naskh Arabic (OFL requires the copyright notice and licence text to travel with the font, and forbids selling the font alone; app use is fine) and React Native, Expo, lucide, drizzle, zod, etc. MIT/Apache require the notice in binary distributions. The course content, audio and character art have no stated owner/licence either (matters if Ben ever lets a second author or a school use it).
- **Why it matters:** a minor compliance gap now, a real one at the first store listing or shared APK. Also `private: true` repo with no licence file means "all rights reserved" by default, which is fine, but should be explicit.
- **Best fix:** a build step that writes `licenses.json` (use `license-checker-rseidelsohn` or `pnpm licenses list --json`), a "רישיונות קוד פתוח" screen under Settings > About, and a `NOTICE` file; a one-line copyright header in `docs/`. Effort **S**.

## GAP-11 · The reminder fails silently when the OS permission is revoked, and the app offers no way to the system settings
- **Severity:** low · **Confidence:** high
- **Location:** `features/reminder/reminder.ts:scheduleNow` (returns `false` when not granted); `app/_layout.tsx:119-128` (the foreground sync passes `requestPermission: false` and swallows the result); `features/profile/SettingsScreen.tsx:116-131,281` (shows "ההתראות חסומות. אפשר לאפשר אותן בהגדרות המכשיר." as plain text only when the toggle is switched on by hand).
- **Evidence:** `grep -rn openSettings src` finds nothing, so there is no `Linking.openSettings()` button. If the learner later turns notifications off in Android settings (or the OEM does, via battery optimisation), `prefs.reminderEnabled` stays `true`, the switch still shows on, and no reminder arrives for good. Android 13+ lets the app ask only twice (`canAskAgain`), and after a denial the in-app switch can never work again without the system screen.
- **Why it matters:** reminders are the retention lever the product spends the most design on (ADR 0002, 0016); this makes the "on" state a lie with no recovery path. (The scheduling design itself is sound: 30 one-shot dated notifications re-planned on every foreground, so timezone change, reboot and DST are handled; POST_NOTIFICATIONS and RECEIVE_BOOT_COMPLETED are in the merged manifest.)
- **Best fix:** on foreground, compare `getPermissionsAsync().granted` with `reminderEnabled`; if they disagree, show a one-line banner on Learn or in Settings with a "פתחו הגדרות" button calling `Linking.openSettings()`. Effort **S**.

## GAP-12 · Single-owner accounts and secrets have no inventory, no rotation procedure and no recovery plan
- **Severity:** low-medium · **Confidence:** medium
- **Location:** `backend/api/README.md` (secret setup, line ~256); `docs/plans/2026-10-elevenlabs-tts.md` §1 (the ElevenLabs key is a Windows user variable); `AUTH-SETUP.md`; `wrangler.jsonc` (D1 id, client ids).
- **Evidence:** the project depends on one person's accounts: Cloudflare (Worker, D1, secrets), Google Cloud (OAuth clients, consent screen), ElevenLabs (paid plan, voices), Azure Speech, Gemini, GitHub (private repo; Actions blocked by billing), and later Play Console. No doc lists them, who may recover them, or 2FA/recovery contacts. `JWT_SECRET` is a single HS256 key: no overlap/rotation procedure, so rotating it signs every user out, and losing it (or `wrangler secret` access) means the same. Keys live only in Windows user env vars and Cloudflare.
- **Why it matters:** bus factor of one for production, with the consent screen, signing keys (SEC-06), D1 backups (API-12 idea 6) and API keys all in the same few accounts; a stolen laptop or a locked Google account stops everything including the ability to ship fixes.
- **Best fix:** `docs/ops/accounts.md` (service, owner email, 2FA type, recovery, where the secret lives, how to rotate), a `kid`-style two-key JWT verify (current + previous) so rotation does not sign out users, and a sealed emergency copy of the keystore + secrets in a password manager shared with one trusted person. Effort **S** (doc) / **M** (two-key JWT).

## GAP-13 · The production origin is a `workers.dev` subdomain baked into every shipped build and every invite link
- **Severity:** low-medium · **Confidence:** high
- **Location:** `apps/mobile/app.json` `extra.apiBaseUrl` = `https://arabic-api.arabic-v1.workers.dev`; `wrangler.jsonc` `APP_ORIGIN`; invite landing pages and share links; web app origin.
- **Evidence:** the owner's account subdomain `arabic-v1` is part of the URL users type, bookmark and add to the home screen (PWA `start_url: "/"` is origin-bound, so moving the origin means every installed web app is a new app with empty storage). SEC-09 and SEC-16 mention App Links and HSTS for "a future custom domain" but nothing plans the move, and no test covers serving the old origin after a move.
- **Why it matters:** the longer the app lives on workers.dev, the more installed copies (APKs, home-screen apps, shared links in WhatsApp) pin it; shifting later breaks them unless the old host keeps serving. workers.dev subdomains can also be flagged by corporate/school filters and by Safe Browsing more easily than a normal domain, and Play review prefers a real privacy policy URL on an owned domain (UX-06/DOC-05).
- **Best fix:** buy a domain now, attach it as a custom domain of the same Worker (both hostnames keep working), make `apiBaseUrl` the new one in the next release, and put the privacy policy there. Effort **S**.

## GAP-14 · The public web app exposes the whole course and audio to crawlers and copying, with no robots, copyright notice or terms
- **Severity:** low · **Confidence:** high
- **Location:** `backend/api/dist-public` (what `assemble-public.mjs` publishes: `_sitemap.html`, `/content/*.json` packs, `/content/audio`, 3,652 mp3s); `robots` / `noindex` appear only in `routes/account.ts`, `auth.ts`, `invitePage.ts`.
- **Evidence:** `grep -rn "robots" apps/mobile/public backend/api/scripts` finds nothing; there is no `robots.txt`, no `X-Robots-Tag` on the static assets, no copyright line anywhere in the app or the web shell.
- **Why it matters:** the whole course (draft, un-reviewed Arabic with open `TODO(native)` marks), the paid-voice audio and the lexicon can be crawled, indexed and mirrored; unreviewed Arabic surfacing in search results is a reputation risk, and ElevenLabs' licence is for use in the app, not for redistributing raw files as a corpus.
- **Best fix:** `robots.txt` (`Disallow: /`, with `X-Robots-Tag: noindex` in the generated `_headers` for `/*`), an "©" line and short terms in About. Effort **S**.

## GAP-15 · Cloudflare static-asset limits are not tracked: 3,877 files today against a 20,000-file free-plan limit
- **Severity:** low · **Confidence:** medium
- **Location:** `backend/api/dist-public` (3,877 files, 138 MB, 3,652 mp3s); `wrangler.jsonc` `assets`.
- **Evidence:** per-unit clip density is about 126 clips (3,652 / 29), and character voices (`char:<id>` keys, from u27) increase the number per unit, so U82 is roughly 10–13k mp3s plus pack JSON, images and the Expo export; the free plan allows 20,000 files per Worker version (and 25 MiB per file), the paid plan 100,000. PERF-* covers the APK/AAB size; nothing covers this limit and `assemble-public.mjs` has no count check (only a hash check).
- **Why it matters:** `wrangler deploy` fails outright at the limit, in the middle of a release, on the day the Worker is the only way to ship the web app and packs. Also the same PC would then be paying for the plan the project was designed to avoid (ADR 0007 "free tier").
- **Best fix:** make `assemble-public.mjs` print the count and fail above 16,000; note the projection in `backend/api/README.md` (D1 costs section). Effort **S**.

---

## Branch status (asked for in the brief)

| Branch | Ahead of origin/main | Behind | Remote copy | Conflicts if merged into main (`git merge-tree`) |
|---|---|---|---|---|
| `section4` (local only) | 59 commits, 29 files, +10,457/-201 | 70 | **none** (GAP-01) | `tools/tts-azure/manifest.json` only (generated: regenerate after merging) |
| `origin/claude/catchup-lessons` | 28 commits, 61 files, +14,729/-177 | 0 (merged 1.9.80 at 22:23) | yes | none |
| `catchup-lessons` x `section4` | | | | `manifest.json` only |

- `section4` cannot reach main until the u30–u32 audio exists (`eleven-only.test.mjs`), so it will keep drifting; merge main into it before each of Ben's listening rounds, then run `pnpm validate-content` on the merged tree (ADR 0019/0021/0022/0023 rules changed on main since 2026-10-23 23:49; u30–u32 contain 12 `say_he_to_ar` each but no `userTask: say` dialogue lines, which I could not confirm is acceptable for u26+).
- Catch-up lessons are released by *copying* approved units' files to a release branch (memory `catchup-audio-flow`); this procedure exists only in memory (DOC-06 lists the memory files but not this recipe). The content branch and main therefore hold different versions of the same files until the last unit ships; test the final merge on a scratch branch before the last release.
- 13 `worktree-agent-*` branches have unpushed commits, all reachable only via `section4` (GAP-01).

## Verified sound (no finding)
- Reminder scheduling (30 dated one-shot notifications, re-planned on every foreground and session, channel created, serialized queue, DST-safe local-component dates, boot receiver and POST_NOTIFICATIONS in the merged manifest; no `setNotificationHandler`, so nothing shows in the foreground, which is intended).
- OS support: merged manifest `minSdkVersion=24`, `targetSdkVersion=36`; all 28 arm64 `.so` files are 16 KB page-aligned (Play's 2025 requirement), checked by reading the ELF program headers in `merged_native_libs/release`.
- The native app starts fully offline (content and audio bundled; accounts initialise in the background).
- Audio focus is requested by `expo-audio` itself; `playsInSilentMode` is set.
- No API keys in tracked files or code (`sk_…`/`AIza…` grep over origin/main), the repo is private, and ElevenLabs/Azure/Gemini keys are read only from the environment.
- Worker: one daily cron (`17 3 * * *`, auth-session sweep), Workers Logs with `invocation_logs:false`, `scripts/` are dev/ops tools not bundled into the Worker.
- iOS: config is a documented deferral (open-items E5, roadmap phase 3), not a hidden defect; apart from the `REPLACE_WITH_IOS_CLIENT_ID` placeholder, the bundle id exists and the permission strings are in the plugin config. `.cursor/` agents and `apps/mobile/AGENTS.md` conflict with `phone-build.ps1` (already DOC-18).

## Already covered elsewhere (dropped from this list)
privacy policy / consent screen (UX-06, DOC-05, SEC-02); web reminder promise (UX-05); mic text vs kept recordings (SEC-01, UX-08); Android permission bloat and auto-backup (SEC-07, SEC-11); release keystore (repo-ops); versionCode rollover (OPS-10); release runbook in memory (DOC-06, OPS-15); phone-install instruction conflict (DOC-18); D1 backups and restore cursor (API-12); free-tier D1 read quota and the dead alert (API-01, API-13); worktree/branch sprawl and repo size (OPS-04, repo-ops mp3 history); age gate (SEC); wide-screen layout (UX-07, UI-07); APK size and R8 (PERF-02..04); source licensing of Curras/Madrasa (SRC-*); native-reviewer docs (DOC-21); Expo SDK age (OPS-13); dependency advisories (SEC-08).
