# Plan · Next level: bug fixes, accounts + backend + offline sync, friends, retention and challenge

> **Status on 2026-10-15: historical, done.** The work packages below were carried out and released (see the version history in `apps/mobile/src/data/changelog.ts`). Where it disagrees with the ADRs it names, or with later ones, the ADRs win: in particular the **Continue review-debt rule (Q6, section 4 item 6, WP L-06) is withdrawn**: a due review is never started by Continue and never comes before the next new step (ADR 0009 §2, 2026-10-07); what Continue does now is the section-refresh gate, then the next lesson, then the checkpoint. The current fix plan is [2026-10-audit.md](2026-10-audit.md).

- Status: **APPROVED** (Ben, 2026-10-05) with the answers recorded under "Decisions". Scope changes are in [ADR 0007](../adr/0007-accounts-backend-sync-friends.md) and [ADR 0008](../adr/0008-retention-and-challenge.md).
- Date: 2026-10-05 · Base: `main` @ `8784026`
- Author tier: T1 (architect). Implementation is split into work packages (WPs) for T1/T2/T3 agents (§7).

## 0. Summary

1. **Fix what is broken first** (§1). CI on `main` has been red for the last 3 pushes. The audit also found learning-logic bugs, the worst being that **36% of taught items (162 of 447) never reach spaced repetition**, and that reviews show exercises from lessons the learner has not reached yet.
2. **Accounts with Google sign-in** (§3.2), optional: the app still opens straight into a lesson, and an account saves progress and turns on friends.
3. **A real backend** (§3.1) on **Cloudflare Workers + D1 + Workers Static Assets**. All three have free tiers, never sleep, and deploy from GitHub Actions. GitHub can host the code, CI and (optionally) a static mirror of the content, but it **cannot run an API**. GitHub Pages is static-only.
4. **Offline-first sync** (§3.3). Every learner has a local SQLite database per account. Progress is written locally first, as append-only events, and synced when a network is available. Merges are deterministic: event union, FSRS replay, and derived streak and path.
5. **Content pulled from the backend** (§3.4). Units are delivered as versioned packs (JSON plus an audio bundle). Section 1 stays bundled for the first run. Completed units, the current unit and the next 2 units are kept on the device.
6. **Friends pane** (§3.5): follow by handle or invite link, and see each other's streak, weekly activity, current unit, level and words strengthened. No chat, no leagues, no ranked leaderboard.
7. **Retention engine** (§4): every taught item enters SRS. Items get an `importance` tier (everyday core words first), with a higher target retention, priority picking, leech re-teaching, and generated single-item reviews so that nothing is left unreviewable.
8. **Challenge engine** (§5): the learner is kept in a 75–85% first-try accuracy band. Exercises escalate from recognition to production, transliteration fades per item, grading is latency-aware, and XP rewards learning, so replaying easy lessons ("playing the app") earns almost nothing. Checkpoints become real mastery gates, and strong learners can test out of a unit.

Two new ADRs carry the scope changes: **0007** (accounts, backend, sync, friends) and **0008** (retention and challenge). See §6.

### Decisions (answered 2026-10-05)

| # | Question | Recommendation |
|---|---|---|
| Q1 ✅ | "Google IAP": Google **Identity-Aware Proxy** protects internal web apps behind a paid Google Cloud load balancer. It is not a consumer mobile login. If you meant **In-App Purchases**, that is payments, which ADR 0001 rules out. | **Sign in with Google** (OpenID Connect ID token verified by our backend). This plan assumes it. |
| Q2 ✅ | Accounts optional or required? | **Optional.** Guest mode works fully offline, and the app offers "save your progress" after lesson 1. Friends need an account. This keeps the "first lesson in under a minute" principle from 00-vision. |
| Q3 ✅ | Hosting | **Cloudflare (free)**: Workers + D1 + Static Assets. Firebase Spark is the fallback (§3.1). You need to open a free Cloudflare account. |
| Q4 ✅ | iOS App Store: guideline 4.8 requires Sign in with Apple when Google is the only social login. | **Answered: a web app for now.** iPhone users use the web build in Safari, installable to the home screen (WP W-01). Apple sign-in (R-01) waits until an iOS store build is made. |
| Q5 ✅ | Friends privacy default | Profiles are visible to followers and findable by handle (never by email). There is a "private account" switch where follows need approval, plus remove follower and block. |
| Q6 ✅ | Review debt: may a large review backlog pause new lessons? | **Soft cap.** Continue picks reviews first while the backlog is high, but the next lesson can still be opened from the path. |
| Q7 ✅ | Checkpoints as real gates | **Yes, ≥ 70% to pass**, with unlimited retries and a targeted review of the weak items between tries. |

## 1. Bug audit (found 2026-10-05)

Method: read the core engine, SRS, practice, store, repos and screens. Ran `pnpm check`, read the CI logs on `main`, ran a content audit script against `generated/content/course.json` (core's own `testedItems`/`buildReviewLesson`), and reproduced the engine bugs in a Vitest harness. Severity: **S1** blocks or corrupts, **S2** wrong learning behaviour, **S3** minor.

| ID | Sev | Bug | Evidence | Fix WP |
|---|---|---|---|---|
| BUG-01 | S1 | **CI `check` red on `main`** (runs #50, #51, #53). `g.arabizi` has `heTranslit: —`, so `phoneticArabicFromTranslit` returns `""` and `tts.test.ts` "every output is clean Arabic" fails. The validator does not catch it, and TTS would get an empty string. | `content/lexicon/items.u15.yaml:517`, `packages/core/src/tts/tts.test.ts:87` | F-01 |
| BUG-02 | S1 | **Tapping an answer's text opens a gloss instead of selecting the answer** (lesson 1, exercise 8, and every select exercise with Hebrew options). Since commit `7d73257`, each option's text is a `GlossableHebrew` word with its own `onPress`. The tap lands on the word, the option `Pressable` never fires, and "בדיקה" stays disabled; only the card's margins select. This is also why **CI `e2e-web` is red on `main`**. | reproduced locally (§1.1); `ListenSelect.tsx:32,49`, `ChoiceList.tsx:51` | F-02 |
| BUG-03 | S2 | **162/447 taught items (36%) never get an FSRS card**, so they are never reviewed and are forgotten. Cards are created only for items `testedItems` can match in graded exercises (exact Arabic equality), and items inside sentences or only on intro cards are skipped. Examples: `w.ya`, `w.inta`, `w.shway`, `w.shi`, `c.ma_biddi`, `f.ana_min_X`. | `store.ts:151` `gradeItems` + `engine/answers.ts` `testedItems`; audit script | L-03 |
| BUG-04 | S2 | **Reviews use exercises from lessons not played yet.** `startReview` passes every lesson in the course to `buildReviewLesson`. A learner at `u02.l1` got exercises from `u06.l5` and `u08.l5`, testing the unmet chunk `c.mish_ghali`. | `store.ts:301`, `practice/review.ts:79` | F-03 |
| BUG-05 | S2 | **Reviews grade items that were not picked, and create cards for never-taught items** (every item an exercise happens to contain is graded). This inflates `learnedCount` and reschedules items that were not due. | `store.ts:151`, `engine/finish.ts` `itemGrades` | F-03 |
| BUG-06 | S2 | **11 items are graded in lessons before their `introducedIn`**, e.g. `f.ana_mood_X` tested in `u02.l1` but introduced in `u16.l3`, and `c.sakker` in `u04.l1` (intro `u14.l2`). The validator rule only checks declared ids, not Arabic text matches, so glosses and cards are wrong. | audit; `tools/validate-content/index.mjs:349` | F-11 |
| BUG-07 | S2 | **"Can't speak now" inflates accuracy and XP.** Reproduced: 3/3 choices right, the first `speak` self-graded wrong, then "can't speak now" gives **accuracy 1.0 and 15 XP (perfect bonus)**. `dropFromHere` removes the wrong slot from `totalGraded`, and `speakCount` still counts the skipped speak exercises for the 80–99% bonus. | `engine/session.ts:229`, `engine/finish.ts:23` | F-05 |
| BUG-08 | S2 | **Female learners see masculine Hebrew in reviews.** `ALL_LESSONS` is computed once at module load from the `m`-resolved course, and `setContentGender` rebuilds `course` but not this list. | `store.ts:53` | F-04 |
| BUG-09 | S2 | **The path is a bare index** (`path.next_lesson_index`). Any content update that inserts a lesson or checkpoint before the learner's position silently moves them forward or back, and an index cannot merge across devices. | `repo.native.ts:68`, `core/progress/path.ts` | A-03 |
| BUG-10 | S2 | **Day-dependent state goes stale.** There is no `AppState` foreground or midnight refresh, so `todayXp`, `goalXp`, `xpHistory`, the displayed streak and `dueCount` keep yesterday's values after a resume. Practice refreshes `dueCount` only on its first mount, and Continue can miss a due review. | `store.ts` (no listener), `PracticeScreen.tsx:28` | F-07 |
| BUG-11 | S3 | **DST off-by-one.** `daysBefore` subtracts multiples of 24 h. Around Israel's 23-hour spring-forward day it skips "yesterday" and repeats an older day, so the adaptive goal and pace use the wrong days. | `store.ts:128-129` | F-06 |
| BUG-12 | S3 | **Continue → review when no review can be built** still pushes `/review`, and the stale `reviewLesson` from earlier the same day (same id `review.<day>`) replays. If due items are unreviewable, Continue would stay on "review" forever. That cannot happen today but becomes possible as content grows. | `LearnScreen.tsx:392`, `store.ts:291` | F-08 |
| BUG-13 | S3 | **`init()` failure means a blank app forever**: the error is only logged and `ready` stays false. | `_layout.tsx:42,66` | F-09 |
| BUG-14 | S3 | **Checkpoint and review lessons use section-1 defaults.** The section is looked up from `lesson.id.split('.')[0]`, which is `checkpoint` or `review`, so transliteration is forced on for checkpoints of section ≥ 3 units. | `LessonPlayer.tsx:62` | F-10 |
| BUG-15 | S3 | **784 validator warnings, mostly false positives.** `tools/translit` does not assimilate `ال` before sun letters (it expects `אלדכתור` where the content correctly has `אדכתור`), so the real issues drown. | `pnpm validate-content` | F-12 |
| BUG-16 | S3 | `pnpm-lock.yaml` has no `tools/translit` importer (`pnpm install` rewrites it). | `git diff` after install | F-13 |
| BUG-17 | S3 | **Full card-table scans.** Every lesson end loads and `JSON.parse`s every FSRS card 3–4 times (`gradeItems`, `learnedCount`, `refreshDue`). That is O(items) and grows to thousands of items at C2. | `store.ts:153,192,242,274,333` | F-14 |
| BUG-18 | design | Checkpoints always "pass" and advance (0% gives "עברת את נקודת הביקורת!"). Lesson replays earn full XP without limit, review XP is a flat 10, and the FSRS `easy` grade is never used. These feed §5. | `LessonCompleteScreen.tsx:43`, `progress/xp.ts` | L-08, L-09 |
| BUG-19 | design | Install size: 1,477 bundled TTS clips are already **31 MB for 16 of 83 units**. At C2 that is about 160 MB, well over the 80 MB target in 02 §6. Content packs (§3.4) fix this. | `apps/mobile/assets/audio/tts` | C-07 |
| BUG-20 | S2 | **65 utterances have no audio clip.** 64 are story lines changed in commit `8784026`, plus `g.arabizi`. The committed TTS manifest was stale, so this was hidden; the app falls back to the device voice. | refreshed `tools/tts-azure/manifest.json` | Ben: `pnpm tts:manifest && pnpm tts:generate` (Azure key) |
| BUG-21 | S2 | **Arabic shadda/kasra characters typed inside Hebrew `heTranslit`** (23 strings, units 12–16). They split words in answer matching. | `docs/curriculum/audit/translit-warnings-2026-10.md` row 1 | F-15 |
| BUG-22 | S3 | Transliteration inconsistencies (feminine yod, construct ة, names, one probable Arabic typo `منحكى`). | same audit, rows 2–8 | content lane + native review |

### 1.1 e2e local reproduction

Local run on 2026-10-05 (`export:web` + `e2e:web`, Chromium) gives the same failure as CI: `VERDICT u01.l1#8 listen_select no-verdict` / `FAIL … locator.click: Timeout`. The failure screenshot shows the gloss card for "שלום" (مرحبا · מַרְחַבַּא) open, no option selected, and "בדיקה" disabled. Playwright clicks the centre of `option-1`, which is the glossable word, exactly where a learner taps.

Proposed fix (F-02, your call on UX): **a tap anywhere on an option selects it.** The gloss moves to a long-press, or to a second tap on the option that is already selected. Keep the "gloss every option" rule so a missing gloss never singles out the answer.

## 2. Principles that do not change

- Learning logic stays in pure-TS `packages/core`. Time is passed in, and core never calls `Date.now()`.
- Offline is a first-class state, not an error. Every screen except "add friend" works offline. Sync and content download are opportunistic.
- Lessons still run as authored, except for the transforms ADR 0008 allows explicitly. Generated exercises use only lexicon data, never new Arabic.
- No payments, ads, hearts, leagues, chat or ranked leaderboards (ADR 0001 keeps those parts).
- Linguistic rules (CLAUDE.md "Hard rules for any Arabic", 04-curriculum) are unchanged. `native_approved` stays human-only.

## 3. Target architecture

```
 ┌──────────── Expo app (offline-first) ────────────┐        ┌──────── Cloudflare (free tier) ───────┐
 │ UI ── zustand slices ── packages/core (pure)     │        │ Worker "api" (Hono + Drizzle)         │
 │            │                                     │ HTTPS  │  /v1/auth/*  /v1/sync  /v1/me         │
 │ SQLite per account: events, cards cache,         │◀──────▶│  /v1/users/* /v1/follows/* /v1/content│
 │   completed_steps, prefs, friends cache, packs   │        │ D1 (SQLite): users, sessions, events, │
 │ expo-secure-store: tokens                        │        │   step_completions, stats, follows    │
 │ FileSystem: content packs + audio bundles        │◀───────│ Static Assets: manifest, packs, audio │
 └──────────────────────────────────────────────────┘  GET   └───────────────────────────────────────┘
        ▲ Google ID token (Sign in with Google)                 ▲ wrangler deploy from GitHub Actions
```

### 3.1 Hosting choice and free-tier budget

**Choice: Cloudflare Workers (API) + D1 (SQLite database) + Workers Static Assets (content packs and audio).**

- Free, with no cold-start sleep. **Supabase's free tier pauses projects after a week of inactivity**, which rules it out for a small user base.
- D1 is SQLite, like the app, so one Drizzle mental model covers both sides.
- Static asset requests are **free and unlimited** and don't count against the Worker request quota, so content and audio downloads cost nothing.
- **Portable:** the API is written with Hono and Drizzle, so it can move to Node, Bun or Deno with SQLite, libsql or Postgres by changing the adapter. D1 exports to SQL.

| Free-tier limit (2026) | Our use per daily active user (DAU) | Capacity |
|---|---|---|
| Workers: 100,000 requests/day, 10 ms CPU per request | about 10 (1 sync on open, 1 per session × ~5, 2 friends refreshes, 1 manifest) | ~10,000 DAU |
| D1: 100,000 rows written/day | **measured (A-07): ~6 rows per finished session** (event row + its index entries + the stats upsert; reviews are batched as JSON in the event), × ~5 sessions ≈ 30 | **~3,300 DAU** |
| D1: 5M rows read/day, 5 GB storage | pulls by `(user_id, seq)` index, friends list ≈ number of friends | well above |
| Static Assets: unlimited requests (25 MiB/file, 20,000 files/version) | 1 JSON + 1 audio bundle per unit version | fits |

Since 2026-09-01, D1 queries **fail** once the daily free limit is exceeded. Because the app is offline-first, sync simply retries the next day. A Workers Paid plan (about US$5/month) lifts the limits when needed. **Fallback if Cloudflare is rejected:** Firebase Spark (Auth + Firestore, free, no pausing). It costs vendor lock-in and a non-SQL model, and the sync design below would map to Firestore documents.

**GitHub's role:** the repository, CI (validate, test, e2e), deploy (`wrangler deploy` from Actions with `CLOUDFLARE_API_TOKEN`), and optionally a GitHub Pages mirror of the content packs as a second CDN. GitHub Pages cannot run the API.

### 3.2 Accounts: Sign in with Google

- **Client:** WP D-04 spike picks the library on Expo SDK 57:
  - (a) `expo-auth-session` (system browser, OAuth code + PKCE, also works on web and in e2e), or
  - (b) `@react-native-google-signin/google-signin`. Its free edition uses the deprecated legacy Android sign-in API; Credential Manager is in the paid edition.

  Exit criterion: a Google **ID token** with our `aud` on an Android release build, an iOS simulator and web.
- **Server:** `POST /v1/auth/google {idToken}`:
  1. Verify with `jose` against Google's JWKS: `iss`, `aud` ∈ our client IDs, `exp`, `email_verified`.
  2. Upsert the user by Google `sub`.
  3. Return our own **access token** (JWT, 1 h, Worker secret) and **refresh token** (random 256-bit, stored as a SHA-256 hash, 180 days, rotated on every use with reuse detection).

  Also: `POST /v1/auth/refresh`, `POST /v1/auth/logout`, `GET /v1/me`, `PATCH /v1/me`, and **`DELETE /v1/me`** (hard delete of every row; required by Apple 5.1.1(v) and Google Play, which also needs a web deletion page served by the Worker).
- **Device:** tokens live in `expo-secure-store` (localStorage on web, which is used only for dev and e2e).
- **Guest mode stays.** On first sign-in the guest database is merged into the account (events are union-mergeable, §3.3). If the account already has progress on the server, both are merged.
- **Per-account local data:** `arabic.<userId>.db` per account plus `arabic.guest.db`. Switching accounts switches the file. Sign-out asks "keep my progress on this device" (default) or "remove".
- **Apple sign-in** (WP R-01) reuses the same session layer (`POST /v1/auth/apple`).

### 3.3 Offline-first sync model

The local SQLite database stays the source of truth for the UI. User data is stored as **immutable events** with client-generated UUIDv7 ids, plus caches derived from them:

| Data | Local storage | Merge rule (pure functions in `packages/core/src/sync/`) |
|---|---|---|
| Finished session (lesson, review, checkpoint, warm-up) | `session_events(id, kind, step_id, local_day, xp, accuracy, reviews_json, created_at, synced)` | Set union by `id` |
| FSRS cards | `item_state` becomes a **cache** | `replayCard(baseline?, reviews sorted by at)`, deterministic on every device |
| Pre-sync installs | one `baseline` event per item (current card + time), written by the migration | Replay starts from the latest baseline |
| Path | `completed_steps(step_id, completed_at, best_accuracy)` with step ids `lesson:u01.l1` / `checkpoint:u05` | Union, max accuracy, min date. `derivePath(steps, content)` = first incomplete step after the furthest completed one; lessons inserted earlier show as "new", never block (fixes BUG-09) |
| XP, streak, daily history | derived from `session_events` (`local_day`, `xp`) | Recomputed, never synced as state |
| Account prefs (name, address gender, Section 0 choice, daily goal, transliteration default, speech check) | `account_prefs(json, updated_at)` | Last writer wins on `updated_at` |
| Device prefs (audio, mic, theme, Arabic size, reminder, typing mode) | `device_prefs` | Not synced |

- **Protocol** (`packages/sync-protocol`, Zod, shared by app and Worker): `POST /v1/sync {deviceId, schemaVersion, cursor, push: Event[≤200]}` → `{accepted, rejected[{id, reason}], pull: Event[], cursor, hasMore, stats}`. Push and pull happen in one round trip. Pagination is by server `seq`.
- **When:** on app open, after every finished session, when the network returns, and on pull-to-refresh on Profile/Friends. Exponential backoff. A sync failure is never shown as an error, only as a quiet "last synced" line.
- **Server checks:** schema-valid events only, `xp ≤ 50` per session, ≤ 40 sessions/day, timestamps clamped to [account created, now + 1 day]. Friends see XP, so this blocks trivial cheating. `user_stats` is recomputed after each push.
- **Atomicity:** recording a session result becomes **one SQLite transaction** (today it is 5 separate writes).

**D1 schema (v1):**

| Table | Columns |
|---|---|
| `users` | id, google_sub (unique), apple_sub, email, display_name, handle (unique), avatar_url, visibility, searchable, created_at, deleted_at |
| `auth_sessions` | id, user_id, refresh_hash, device_label, created_at, expires_at, revoked_at |
| `events` | seq (autoincrement), id (unique), user_id, type, created_at, payload_json; index (user_id, seq) |
| `step_completions` | user_id, step_id, completed_at, best_accuracy |
| `account_prefs` | user_id, json, updated_at |
| `user_stats` | user_id, total_xp, week_xp, week_start, streak_current, streak_longest, last_active_day, current_step_id, level, learned_items, strengthened_week, updated_at |
| `follows` | follower_id, followee_id, status (`active`/`pending`), created_at |
| `blocks` | blocker_id, blocked_id |
| `invite_codes` | code, user_id, created_at |

### 3.4 Content from the backend and offline packs

- **Build** (`tools/build-packs`, extended):
  - `generated/packs/manifest.json`: `{contentVersion, schemaVersion, minAppVersion, lexicon: {hash, url}, units: {uNN: {hash, url, size, audio: {hash, url, size}}}}`
  - `units/uNN.<hash>.json` (unit + lessons)
  - `lexicon.<hash>.json`
  - `audio/uNN.<hash>.bin`: one file per unit, an index plus concatenated MP3 clips keyed by the existing `ttsKey`, which keeps the file count tiny.
- **Serve:** packs go to Workers Static Assets (immutable, hashed URLs, long cache). `GET /v1/content/manifest` is small and cacheable for 5 minutes. A CI job deploys when `content/` or `tools/build-packs` changes on `main`.
- **App:**
  - `src/data/contentStore` assembles the same `CourseBundle` shape the app already uses, from the **bundled baseline (Section 1, U01–U08, and the lexicon)** plus downloaded packs. Each pack is checked against its hash and `schemaVersion` and swapped in atomically. The old version stays until the new one is verified, and on any failure the app falls back to the bundled version. `getLesson`, `getUnit` and `course` keep their signatures, so screens do not change.
  - **Keep-local policy:** every unit with a completed step (reviews need their exercises), the current unit, and the **next 2 units**. Downloads are prefetched after each lesson and on app open, preferring Wi-Fi, under a storage cap, and older pack versions are garbage-collected.
  - Unit cards show a "download for offline" state when a locked-next unit is missing and the device is offline.
- **Audio:** `useArabicAudio` resolves a downloaded clip, then a bundled clip, then device `expo-speech` (the existing fallback).

### 3.5 Friends pane (no chat, no leagues)

- **New 4th tab "חברים".** When signed out it shows a sign-in call to action. When signed in it shows the people you follow, **sorted by recent activity (not by XP rank)**. Each row has avatar or initials, name, streak, this week's active days (7 dots), words strengthened this week, current unit and level (from `useLevel`), and "last active today / yesterday / N days".
- **Friend profile:** the same stats, the level-map position, completed units, a 7- and 30-day activity chart (reusing `ProgressHistory`), and follow / unfollow / remove follower / block.
- **Add friend:** search by **handle** (never by email or name), or share an **invite link** (`https://<worker>/i/<code>` → deep link `arabicduolingo://add/<code>`).
- **Privacy:** visibility can be followers or private (private means follows need approval) and searchable can be switched off. Handles are moderated with a length and charset rule plus a blocklist. Every friends endpoint checks the follow relationship and blocks (IDOR tests).
- **Offline:** the last fetched friends list is cached per account and shows "updated N ago".

## 4. Retention engine: don't forget, everyday words first (ADR 0008)

1. **Every taught item enters SRS** (fixes BUG-03):
   - When a lesson completes, every `lesson.newItems` id gets a card, graded by in-lesson evidence or `good` on first exposure.
   - Sentence exercises credit their **constituent items** through token matching (reusing `word-gloss` `hitsFor`). The answer diff assigns blame when there is one; otherwise every item in a wrong sentence gets `hard`.
2. **Importance tiers.** A new lexicon field `importance: 1..5` (1 = everyday core, 5 = rare), added to docs/05, the Zod schema and the validator. `tools/importance` drafts the values from (a) how many lessons, exercises and dialogues across the course use the item (spiral reuse), (b) kind (chunks and frames weigh more for speaking), and (c) a curated core list from 07-syllabus. A native reviewer confirms the tier-1 list (human).
3. **Importance-weighted scheduling.** Each tier has its own FSRS target retention: 0.95 / 0.93 / 0.90 / 0.87 / 0.85, so core words come back more often and are almost never forgotten. Picking uses `priority = w(importance) × (1 − R(now))` from the FSRS retrievability curve instead of "most overdue".
4. **Leeches.** An item with ≥ 4 lapses is re-taught: its intro card is shown again, then an easier exercise, before it returns to normal review.
5. **Generated single-item reviews** (amends ADR 0002's "no generated exercises"). These are deterministic, use lexicon data only, and draw distractors from learned items of the same kind and part of speech:
   - meaning → choose the Arabic
   - audio → choose the meaning
   - type the item (Arabic or transliteration)

   Every learned item is then reviewable, and authored exercises are still preferred when one exists **from a completed lesson** (fixes BUG-04).
6. **Interleaving** (amends ADR 0002's "no SRS inside lessons"). A lesson opens with up to 3 due review exercises, high importance first. **Review debt:** while the due backlog is ≥ 30 or tier-1 items are below R 0.85, Continue picks review first (soft cap, Q6).
7. **Later (spike):** personal FSRS parameter optimisation from the learner's own review log once there are ≥ 1,000 reviews.

## 5. Challenge engine: learn faster, don't "play the app" (ADR 0008)

1. **Desirable-difficulty controller** (`packages/core/src/challenge/`). It keeps a rolling first-try accuracy per skill (recognition, production, listening, speaking) over the last 30 exercises and holds the learner in a **75–85%** band:
   - **Above 90%, escalate:**
     - `translate_select` → `type_translit`
     - `tile_build` → `type_ar` (same authored answers)
     - `listen_select` → `listen_type`
     - fewer word-bank tiles
     - per-item **transliteration fading** once an item's stability is above 21 days (amends ADR 0002)
     - the slow-audio button is hidden on the first listen
   - **Below 65%, ease:** the reverse, with an extra recap card before a re-queued exercise.
   - Transforms are pure, whitelisted per kind, and tested on every lesson.
2. **Latency-aware grading** (time passed in from the UI). A fast correct production answer is graded `easy`. A slow one, or a first-try multiple-choice answer after more than 12 s, is graded `hard`. This feeds FSRS and the controller.
3. **XP v2: XP pays for learning, not tapping:**
   - XP = base + production share + items strengthened (ΔR summed, capped).
   - Replaying a lesson completed less than 24 h ago with ≥ 95% earns ≤ 2 XP.
   - Review XP scales with items reviewed × accuracy, replacing the flat 10.
   - Accuracy can never be gamed by skipping (BUG-07).
4. **Mastery gates and fast track:**
   - A checkpoint needs **≥ 70%** (Q7); a failed try schedules a targeted review of the missed items.
   - **Test-out:** two consecutive lessons in a unit at ≥ 95% first-try (production ≥ 50%) offer "jump to the checkpoint". Passing it completes the unit's remaining lessons, and their items enter SRS.
   - A placement test for learners who already speak some Arabic comes later.
5. **Honest metrics** on Profile and Friends: words strengthened this week, core-word retention (average R of tier 1), production share, and accuracy band. XP and streak stay, but the learning numbers lead.

## 6. Documents and ADRs to write first

| WP | Doc | Content |
|---|---|---|
| D-01 | `docs/adr/0007-accounts-backend-sync-friends.md` | Supersedes ADR 0001 §2 (accounts), §4 (local-only), §5 (no friends) and §6 (minimal backend). Amends 02 🔒 *Backend* and *Local data*. Records §3 above: Cloudflare, Google OIDC, optional accounts, event-sourced sync, packs, friends scope (no chat, no leagues, no ranked boards), privacy rules. ADR 0001 §1 (no payments) and §3 (no limits) stay. |
| D-02 | `docs/adr/0008-retention-and-challenge.md` | Amends ADR 0002 rows: SRS in lessons (interleaving), generated exercises (single-item only), transliteration fading, test-out. Adds `importance` to docs/05 and records §4 and §5. |
| D-03 | `docs/02-architecture.md`, `docs/05-content-schema.md`, `docs/01-product-spec.md`, `CLAUDE.md` | Stack table, monorepo layout (`backend/api`, `packages/sync-protocol`), data model, NFRs (privacy now covers personal data), store checklist (account deletion, Apple sign-in), schema changes. |
| D-05 | `docs/screens/{account,friends,friend-profile,add-friend,offline-storage}.md` | Screen specs (template `delegation/templates/screen-spec.md`), Hebrew copy with `{masc\|fem}`. |
| D-06 | `delegation/templates/code-task.md`, `delegation/templates/code-review-checklist.md`, agent definitions | Templates for code briefs (the existing ones are content-focused) and agent definitions for code roles (§7.2). |

## 7. Work breakdown for many agents

### 7.1 Tiers (as in `delegation/README.md`)

| Tier | Model class | Gets | Reviewed by |
|---|---|---|---|
| **T1** | Opus-class | ADRs, schema and protocol decisions, security review, sync/merge and scheduler review, final integration review | Ben |
| **T2** | Sonnet-class | Non-trivial modules: migrations, sync engine, backend endpoints, content store, core algorithms, investigations, specs | T1 (core, sync, security, backend) or another T2 |
| **T3** | Haiku-class | Leaf tasks from an exact brief: small bug fixes with given tests, UI screens from a spec, mechanical content metadata | T2, using the review checklist |

**Rules:**
- One WP gives one branch `wp/<id>-<slug>` and one PR to `main`.
- **Done when:** `pnpm check` is green, plus the WP's own acceptance checks, plus `pnpm --filter @app/api test` for backend WPs, plus e2e for WPs marked ★ (CLAUDE.md: e2e only after large changes).
- A brief lists the files the WP **owns**. Two WPs that own the same file never run at the same time (§7.4).

### 7.2 Agent roles

| Role | Tier | Use |
|---|---|---|
| `orchestrator` | T1 | Keeps the WP board (GitHub issues, one per WP), dispatches briefs, merges in dependency order, resolves conflicts between docs |
| `code-implementer` | T2 | Implements a WP from its brief |
| `code-executor` | T3 | Leaf WPs |
| `code-reviewer` | T2, read-only | Applies the code checklist and returns approve, fix or escalate |
| `architect-reviewer` | T1, read-only | Required review for WPs marked 🔒 |

Content roles (`unit-designer`, `pack-formatter`, `content-reviewer`) are unchanged and keep producing units in parallel.

### 7.3 Work packages

Legend: ★ runs e2e · 🔒 needs T1 review · "→" means depends on.

**Phase F: stabilise (start now, all in parallel)**

| WP | Tier | Title | Owns | Done when |
|---|---|---|---|---|
| F-01 | T3 | BUG-01: replace `g.arabizi` `heTranslit: —` with the transliterations of its Arabic words, **copied from the existing lexicon items** (no invented Arabic). Add a validator error: `heTranslit` must contain ≥ 1 Hebrew letter. | `content/lexicon/items.u15.yaml`, `tools/validate-content/index.mjs`, its `test.mjs` | `pnpm check` green |
| F-02 | T2 ★ | BUG-02: a tap anywhere on an option selects it (`ChoiceList`, `ArabicChoices`, `MatchPairs`); the gloss moves to long-press or a second tap (§1.1). | `features/lesson/components/{ChoiceList,WordGloss}.tsx`, `exercises/{ListenSelect,ArabicChoices,MatchPairs}.tsx` | both `e2e:web` runs (m, f) green; manual check on Android |
| F-03 | T3 | BUG-04/05: `startReview` uses only lessons with a completed step. `buildReviewLesson` drops exercises that test unlearned items. Review grading is limited to picked items that have cards. | `core/src/practice/review.ts`, `store.ts` (`startReview`, `gradeItems`) | new tests: a learner at `u02.l1` gets no exercise from later lessons, and no card is created for an unlearned item |
| F-04 | T3 | BUG-08: derive the lessons list from the current `course` at call time. | `store.ts` | test or e2e with `G=f`: no `{m\|f}` leftovers or masculine forms in review |
| F-05 | T3 | BUG-07: `dropFromHere` keeps already-answered slots in `totalGraded`. `speakCount` counts only speak slots that were answered. | `core/src/engine/{session,finish}.ts` | the reproduction from §1 gives accuracy 0.75, not 1.0 (failing first, then passing) |
| F-06 | T3 | BUG-11: `daysBefore` uses `addLocalDays(today(now), -k)`. | `store.ts` | unit test across 2027-03-26 (Asia/Jerusalem) |
| F-07 | T3 | BUG-10: `AppState` "active" listener plus a local-midnight timer call a new `store.refreshDay(now)`. Practice refreshes on focus. | `store.ts`, `_layout.tsx`, `PracticeScreen.tsx` | test of `refreshDay` with a day change |
| F-08 | T3 | BUG-12: clear `reviewLesson` when no review can be built; Continue falls through to the next lesson. | `store.ts`, `LearnScreen.tsx` | test |
| F-09 | T3 | BUG-13: init error screen with "retry" and "start fresh (keeps a backup copy of the DB)". | `_layout.tsx`, new `features/boot/InitError.tsx` | manual + typecheck |
| F-10 | T3 | BUG-14: `LessonPlayer` takes `unitId` and section from route context (checkpoint unit id; review = learner's current section). | `LessonPlayer.tsx`, routes | typecheck + test of the section helper |
| F-11 | T2 | BUG-06: make the validator use core's `testedItems` resolution (or a build-step check) for "tested before introduced", then fix the 11 cases by correcting `introducedIn` or the duplicate item. Arabic doubts become `# TODO(native)`. | `tools/validate-content/*`, `content/lexicon/*` | validator reports 0 such cases; `pnpm check` green |
| F-12 | T2 | BUG-15: sun-letter assimilation in `tools/translit`; re-baseline warnings and list the remaining real ones in the PR. | `tools/translit/*` | warnings drop by ≥ 70%, translit tests green |
| F-13 | T3 | BUG-16: regenerate the lockfile importer. | `pnpm-lock.yaml` | `pnpm install --frozen-lockfile` leaves the tree clean |
| F-14 | T3 | BUG-17: `countCards()` and `getCards(ids)` on `ProgressRepo` (native and web); the store uses them. | `data/repo.*`, `data/types.ts`, `store.ts` | typecheck + existing tests |
| F-15 | T3 | BUG-21: replace Arabic `ّ`/`ِ` inside `heTranslit` with Hebrew dagesh `ּ` / hiriq `ִ` (mechanical), and add a validator error for any Arabic-script character in `heTranslit` | `content/**` (heTranslit only), `tools/validate-content/*` | 0 such strings; `pnpm check` green |

F-03/F-04/F-06/F-07/F-08/F-14 all touch `store.ts`, so run them **one after another, in that order**, or merge them into one T2 WP. Everything else in Phase F runs in parallel.

**Phase D: decisions (parallel with F)**

D-01, D-02, D-03 (T1) · D-04 (T2 spike: Google sign-in on Expo SDK 57, results go into ADR 0007) · D-05 (T2, one WP per screen spec) · D-06 (T1).

**Lane A: local data, accounts, sync** (→ D-01)

| WP | Tier | Title | → |
|---|---|---|---|
| A-01 | T2 🔒 | SQLite migration framework (`PRAGMA user_version`, ordered migrations, tests against a fixture DB of the 1.2.x schema) plus web repo parity | F-* |
| A-02 | T2 ★ | Split `store.ts` into slices (`progress`, `review`, `prefs`; later `account`, `friends`, `content`) with no behaviour change. This unblocks parallel work. | F-* |
| A-03a | T2 🔒 | Core `sync/`: `replayCard`, `derivePath` (step ids, frontier rule), `deriveStreak`/`deriveXp` from sessions, `mergePrefs`, with **property tests** (merge is commutative, associative and idempotent; two simulated devices converge) | D-01 |
| A-03b | T2 🔒 ★ | Local event model: `session_events`, `completed_steps`, `baseline` migration from existing cards/path/xp, one transaction per session, `item_state` as a cache | A-01, A-02, A-03a |
| A-04 | T2 🔒 | `packages/sync-protocol`: Zod schemas for every endpoint and event plus `schemaVersion` | A-03a |
| A-05 | T2 | `backend/api` skeleton: Worker, Hono, Drizzle (D1), migrations, `wrangler.toml` (staging/prod), `@cloudflare/vitest-pool-workers`, `/health`, CI test job, deploy job on `main` | D-01 |
| A-06 | T2 🔒 | Auth endpoints (§3.2) with `jose` JWKS, refresh rotation and reuse detection, logout, `GET/PATCH/DELETE /v1/me`, per-user rate limit, web deletion page; tests with a fake JWKS | A-04, A-05 |
| A-07 | T2 🔒 | `POST /v1/sync` (idempotent by event id, cursor pagination, validation and clamping, `user_stats` recompute), plus a two-device convergence test | A-06 |
| A-08 | T2 | App auth client per D-04: sign-in, `expo-secure-store`, refresh, `apiClient` with backoff | D-04, A-06 |
| A-09 | T3 | Sign-in UI from the D-05 spec: onboarding "save your progress" (skippable) and Profile → Account (sign in/out, delete account) | A-08, D-05 |
| A-10 | T2 🔒 | Per-account database files, guest → account merge, account switching, sign-out keep/remove | A-03b, A-08 |
| A-11 | T2 🔒 ★ | Sync engine in the app: outbox flush and pull triggers (§3.3), apply remote events (replay only affected cards), "last synced" line; e2e with two browser contexts against `wrangler dev` | A-07, A-10 |
| A-12 | T1 | Security and privacy review of lane A (token storage, IDOR, deletion completeness, logging of personal data) | A-11 |

**Lane C: content from the backend** (→ D-01; can start with A-05)

| WP | Tier | Title | → |
|---|---|---|---|
| C-01 | T2 | `tools/build-packs` emits manifest, unit packs, lexicon pack and per-unit audio bundles (§3.4) with tests | D-01 |
| C-02 | T2 | Serve packs from Static Assets plus `GET /v1/content/manifest`; CI content deploy on `main` | C-01, A-05 |
| C-03 | T2 🔒 ★ | `contentStore`: bundled baseline plus verified packs into a `CourseBundle`, atomic swap, `schemaVersion` guard, fallback | C-01, A-02 |
| C-04 | T2 | Keep-local policy and prefetch (completed + current + next 2), Wi-Fi preference, storage cap, GC | C-03 |
| C-05 | T2 | Audio from bundles: unpack, then downloaded → bundled → `expo-speech` | C-03 |
| C-06 | T3 | Unit-card download states and Settings → "storage and offline" screen (D-05 spec) | C-04, D-05 |
| C-07 | T2 ★ | Bundle only Section 1 audio; check the install size target | C-05 |

**Lane L: retention and challenge** (→ D-02, F-03; no backend dependency, **runs in parallel with A and C**)

| WP | Tier | Title | → |
|---|---|---|---|
| L-01 | T2 | `importance` in schema, validator and docs/05, plus `tools/importance` (usage-frequency draft report) | D-02 |
| L-02 | T3 | Apply `importance` values to `content/lexicon/*.yaml` from the L-01 report (mechanical; T2 review; tier-1 list to a native reviewer) | L-01 |
| L-03 | T2 🔒 | BUG-03: cards for every `newItems` id on completion; constituent-item credit in sentences (token matching plus diff blame) | F-03, A-03a |
| L-04 | T2 🔒 | Importance-weighted FSRS (per-tier retention), priority picking by `w × (1−R)`, review-debt rule, leech re-teach. Includes a **365-day simulated-learner test**: tier-1 average R ≥ 0.9 | L-01, L-03 |
| L-05 | T2 🔒 | Generated single-item review exercises (lexicon data only, deterministic, same-kind distractors) | L-03 |
| L-06 | T2 ★ | Interleaved warm-up (≤ 3 due exercises at lesson start) plus the Continue review-debt soft cap | L-04, L-05 |
| L-07 | T1 → T2 🔒 | Challenge controller and exercise transforms (§5.1). T1 writes the transform whitelist and thresholds as a spec; T2 implements it in `core/challenge/` with tests over every lesson | D-02 |
| L-08 | T2 | Latency-aware grading: the engine takes `answeredAt`/`shownAt` and maps them to `easy`/`hard` | A-03a (latency stored in session events) |
| L-09 | T2 🔒 | XP v2 (§5.3) and checkpoint mastery gate (≥ 70%, targeted review) | L-07, F-05 |
| L-10 | T2 ★ | Test-out / fast track to the checkpoint | L-09 |
| L-11 | T3 | UI chips: words strengthened, challenge level, core words at risk; setting "challenge: adaptive / gentle" | L-06, L-09, D-05 |
| L-12 | T3 | Profile "learning report" card (core retention, production share, accuracy band) | L-04 |

**Lane S: friends** (→ A-07, D-05)

| WP | Tier | Title | → |
|---|---|---|---|
| S-01 | T2 🔒 | Backend profiles, handles (moderation), visibility, follows with pending state, blocks, invite codes; IDOR tests | A-07 |
| S-02 | T2 | `GET /v1/following` (one query with stats), `GET /v1/users/:id/summary`, followers list, search by handle | S-01 |
| S-03 | T2 | App `friends` slice, per-account offline cache, refresh | S-02, A-11 |
| S-04 | T3 | Friends tab (list, empty and signed-out states) | S-03 |
| S-05 | T3 | Friend profile screen (follow, unfollow, remove, block) | S-03 |
| S-06 | T3 | Add friend: handle search, share invite link, deep link `arabicduolingo://add/<code>` | S-03 |
| S-07 | T3 | Profile → choose handle, visibility, searchable | S-01, A-09 |

**Lane W: web app for iPhone users** (Q4, ADR 0007 §5)

| WP | Tier | Title | → |
|---|---|---|---|
| W-01 | T2 ★ | Serve the Expo web export from the same Worker: static assets at `/`, SPA fallback, API kept under `/v1`. Add the web app manifest, icons and `apple-mobile-web-app-*` meta so Safari installs it. CI deploys it with the API. | A-05 |
| W-02 | T2 | Web persistence per account (namespaced `localStorage`, size guard, migration of the current `arabic.*` keys) and Google sign-in on web | A-08 |
| W-03 | T2 | Later: a service worker caching the app shell, packs and audio for offline web use | W-01, C-04 |

**Lane R: release** (→ A-12)

R-01 T2: Sign in with Apple (deferred until an iOS store build; iPhone users use W-01 meanwhile). · R-02 human + T2: privacy policy (Hebrew/English), App Privacy labels, Play Data Safety, account deletion URL. · R-03 T2: Sentry in the app, Worker error logging, alert at 70% of D1/Workers free quota. · R-04 T1 ★: final integration review, full-course e2e m/f, two-device sync e2e.

### 7.4 Ordering, parallelism and hot files

```
Week 1   F-01 F-02 F-11 F-12 F-13 │ F-03→F-04→F-06→F-07→F-08→F-14 (store.ts, serial) │ D-01 D-02 D-04 D-05 D-06
Week 2   A-01  A-02  A-03a  A-04  A-05  C-01 │ L-01 L-07(T1 spec)
Week 3   A-03b A-06  C-02  C-03 │ L-02 L-03  L-08
Week 4   A-07  A-08  C-04  C-05 │ L-04 L-05  L-07(T2)
Week 5   A-09  A-10  C-06  C-07 │ L-06 L-09  S-01
Week 6   A-11  S-02  S-03 │ L-10 L-11 L-12
Week 7   A-12  S-04..S-07  R-01 R-02 R-03
Week 8   R-04 → release
```

At most about 6 agents run at once. Weeks are a sequencing aid, not a promise.

Files that serialise WPs:

| Hot file | WPs that touch it |
|---|---|
| `apps/mobile/src/data/store.ts` | F-03..F-14, A-02 (after A-02 each slice has one owner) |
| `apps/mobile/src/data/repo.native.ts` | F-14, A-01, A-03b, A-10 |
| `packages/content-schema/src/schema.ts` | L-01, C-01 |
| `packages/core/src/engine/*` | F-05, L-03, L-07, L-08, L-09 |
| `apps/mobile/src/features/lesson/LessonPlayer.tsx` | F-10, L-06, L-07, L-08 |
| `tools/validate-content/index.mjs` | F-01, F-11, L-01 |

### 7.5 Brief contents (every WP)

Each brief is built from `delegation/templates/code-task.md` (D-06) and contains:
- the bug ID(s) or plan section it implements;
- the exact files to read and the files it owns;
- the core functions' signatures (for T2/T3);
- the acceptance commands;
- "do not touch" (other lanes' files, `docs/` for T3, any Arabic for code agents).

## 8. Your setup checklist (one-time, about 30 minutes)

1. A **Cloudflare** account (free). Create a D1 database (`wrangler d1 create`) and an API token with Workers + D1 edit rights. Add GitHub secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
2. A **Google Cloud project** (free):
   - OAuth consent screen (External; app name, privacy policy URL),
   - OAuth client IDs: **Android** (package `com.bentzisla.arabicduolingo` plus the SHA-1 of the release keystore and of the debug keystore), **iOS** (bundle id), and **Web** (for `expo-auth-session` and e2e).
3. A Worker secret `JWT_SECRET` (`wrangler secret put`). The client IDs go into `app.json` `extra` (public).
4. Later, for iOS: an Apple Developer account and the Sign in with Apple capability (R-01).

## 9. Risks and open questions

| Risk | Mitigation |
|---|---|
| A Google sign-in library on Expo SDK 57 / RN 0.86 breaks or uses deprecated Android APIs | D-04 spike before A-08; `expo-auth-session` fallback works everywhere |
| Data loss in the local migration (existing users) | A-01 fixture tests on a real 1.2.x database; backup copy of the DB file before migrating; baseline events keep the current cards exactly |
| Free-tier limits | Batched session rows; offline-first so failures are invisible; quota alert (R-03); $5/month path |
| Sync bugs that corrupt progress | Event union plus deterministic replay (no destructive merges); property tests (A-03a); T1 review of every 🔒 WP |
| Privacy law (Amendment 13, GDPR) now applies to stored personal data | Data minimisation (no analytics, email only for account identity), deletion endpoint, privacy policy (R-02), no personal data in logs |
| Social pressure features turning into "playing the app" | No leagues or ranks; friends list sorted by recency; learning metrics first (§5.5) |
| Generated exercises showing wrong Arabic | Only lexicon items (already reviewed data) are shown; no new strings are generated; validator-style tests over every item |

## 10. Progress (updated by the orchestrator)

| Lane | Done (merged into `ccr-b4b4f393-v9a57x`) | Next |
|---|---|---|
| F | F-01 … F-15 (all) | BUG-20 (65 clips need `pnpm tts:generate` with the Azure key), BUG-22 (native review) |
| D | D-01 … D-06; docs for the new modules | — |
| A | A-01 … A-12 (review + backend and app fixes, S-08 follow-ups) | — |
| C | C-01 … C-07 | — |
| W | W-01, W-02 | W-03 service worker (later) |
| L | L-01 … L-12, L-07b, W1a, W1b | — |
| S | S-01 … S-08 | — |
| R | R-03, R-04 (full course e2e m/f: every exercise correct, only missing clips reported; `e2e:sync` two devices; `e2e:testout`; `e2e:challenge`) | R-01 Apple sign-in (before an iOS build), R-02 privacy policy (human) |
