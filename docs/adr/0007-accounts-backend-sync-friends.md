# ADR 0007 · Optional Google accounts, a free backend, offline-first sync, friends and a web app

- Status: **accepted** (Ben, 2026-10-05). Amended by [ADR 0010](0010-friend-day-chart-and-nudges.md) (§6: friend day chart, nudges), [ADR 0011](0011-problem-reports.md) (§7: problem reports go to the Worker).
- Amended by: [ADR 0010](0010-friend-day-chart-and-nudges.md), [ADR 0011](0011-problem-reports.md), [ADR 0018](0018-learning-signals.md), [ADR 0023](0023-catch-up-lessons.md), [ADR 0029](0029-first-party-usage-analytics.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Supersedes: [ADR 0001](0001-no-business-features.md) §2 (no accounts), §4 (progress local only), §5 (no friends), §6 (minimal backend). ADR 0001 §1 (no payments, ads or IAP), §3 (no usage limits) and §7 (no product analytics) still hold.
- Amends: [02-architecture.md](../02-architecture.md) 🔒 *Backend* and *Local data*. ADR 0004 (on-device speech) is unchanged.
- Plan: [docs/plans/2026-10-next-level.md](../plans/2026-10-next-level.md) §3 has the full design; this ADR records the decisions.

## Context
Learners lose everything when they change or reset a phone, cannot learn on two devices, and cannot see friends who learn with them. iPhone users have no build yet. Running costs must stay at zero for now.

## Decision

### 1. Accounts: optional, Sign in with Google
- **Optional.** The app still opens straight into onboarding and the first lesson, with no sign-up. After lesson 1, and from Profile, the app offers "save your progress" with **Sign in with Google**. Friends need an account; nothing else does.
- The client obtains a Google **OpenID Connect ID token**. The backend verifies it against Google's JWKS (`iss`, `aud` in our client ids, `exp`, `email_verified`) and issues its own tokens: an **access token** (JWT, 1 hour) and a **refresh token** (random 256-bit, stored only as a SHA-256 hash, 180 days, rotated on every use, with reuse detection that revokes the session).
- *(Amended 2026-10-23, audit B11:)* a Google ID token is **single-use** (the Worker stores its SHA-256 until its own `exp` and refuses a second use with 401 `invalid_token`), and its `azp` claim, when present, must be one of our client ids; a full nonce bound to the sign-in request is left for the iOS work.
- Tokens live in `expo-secure-store` on native and in `localStorage` on web.
- **Account deletion** is in the app (Profile → Account) and on a web page served by the backend (Google Play requires both). It hard-deletes every row of the user.
- **Sign in with Apple is deferred.** iPhone users use the web app (§5) until an iOS store build exists; Apple sign-in is then required by App Store guideline 4.8.

### 2. Backend: Cloudflare Workers + D1 + Static Assets (free tier)
- One Worker (`backend/api`, TypeScript, **Hono** router, **Drizzle** on **D1**). It serves:
  - the API under `/v1/*`,
  - content packs under `/content/*`,
  - the web app at `/`.
- Free limits: Workers 100k requests/day; D1 100k rows written and 5M rows read per day; static assets unlimited. Since 2026-09-01, D1 queries fail once a daily free limit is exceeded. The app is offline-first, so sync retries later and the learner notices nothing.
- **Write budget rule:** one finished session = one event row (its reviews batched as JSON) plus one `user_stats` upsert.
- **Portable:** Hono and Drizzle run on Node, Bun and Deno with SQLite or Postgres. No Cloudflare-only API is used outside one adapter file per binding.
- GitHub keeps the code and CI, and deploys with `wrangler deploy` from Actions. GitHub Pages cannot run the API.
- **Rejected:**
  - Supabase free tier: pauses after 7 days without activity.
  - Firebase Spark: no SQL, vendor lock-in.
  - Google Identity-Aware Proxy: protects internal web apps behind a paid load balancer; it is not a consumer login.

### 3. Offline-first sync: events, not state
- The device database stays the source of truth for the UI. Each account has its own local database file (`arabic.<userId>.db`, plus the device's primary file `arabic.db`, where a guest plays and the first account that signs in claims the progress; there is no `arabic.guest.db`). Signing out keeps the file by default.
- User progress is stored as **immutable events** with client UUIDv7 ids: one `session` event per finished lesson, review, checkpoint or warm-up. It carries the step id, local day, XP, accuracy, the per-item FSRS grades with timestamps, and latencies.
- Everything else is derived:

  | Derived data | Source |
  |---|---|
  | FSRS cards | replay of `baseline` + `session` reviews, sorted by time |
  | path | set of completed step ids; the next step is the first incomplete step after the furthest completed one |
  | streak and XP history | session `local_day` + `xp` |

- **Account prefs** are last-writer-wins on `updated_at`: name, address gender, Section 0 choice, daily goal, transliteration default, speech check. Device prefs are never synced.
- Merging is a **set union by event id**, so it is commutative, idempotent and order-free. Two offline devices converge, and a guest database merges into an account on first sign-in.
- **Protocol:** one endpoint, `POST /v1/sync {deviceId, schemaVersion, cursor, push[≤200]}` → `{accepted, rejected, pull, cursor, hasMore, stats}`. Shared Zod schemas live in `packages/sync-protocol`.
- **Server checks:** schema validity, XP ≤ 50 per session, ≤ 40 sessions per day, timestamps clamped. The server keeps `user_stats` for friends. *(Amended 2026-10-23, audit B7 / decision D6: every session is still stored and synced to the learner's own devices, however old, but only a session the server received within 3 days of its `local_day` feeds `user_stats`, so back-dating cannot fake a streak or XP that friends see; see `backend/api/README.md`.)*
- **The path is stored as completed step ids** (`lesson:u01.l1`, `checkpoint:u05`), never as an index, so content updates cannot move a learner.
- Recording a session is **one local transaction**.

### 4. Content from the backend, kept offline
- `tools/build-packs` also emits content packs:
  - `manifest.json`
  - `units/uNN.<hash>.json`
  - `lexicon.<hash>.json`
  - one `audio/uNN.<hash>.bin` clip bundle per unit
- Packs are served as immutable static assets.
- The app bundles **Section 1 (U01–U08) and the lexicon** as the first-run baseline. It downloads and keeps:
  - every unit with a completed step (reviews need their exercises),
  - the current unit,
  - the next 2 units.

  Each pack is hash-checked and swapped in atomically; on any failure the app falls back to the bundled content. `getLesson`, `getUnit` and `course` keep their signatures.
- This supersedes ADR 0002's "content and audio are bundled in the app" and its "content packs over a CDN" cut.
- **Packs never replace a newer bundle (2026-10-13).** The manifest's `minAppVersion` is the app version the packs were built with, and the applied manifest records it. When it is older than the running app's version, the bundle came with a newer app than the packs: the app downloads nothing from that manifest and ignores packs already on the device that came from it (a file without `minAppVersion` counts as oldest), audio included, and `contentVersion` reports the bundle. The files stay on disk until a manifest that is not older replaces them. **Narrowed 2026-11-12:** the units the app does not bundle (with `APP_BUNDLE=section1`, U09 on) still come from an older manifest, downloaded and loaded, because an older unit beats no unit; only its core, lexicon and the bundled units are ignored. Before, a Worker deploy that lagged behind the app (the Worker stayed at 1.10.29 while the phone ran 1.10.38) hid every unit after U08. Equal or newer manifests apply as before; a unit pack with an exercise kind the app does not know is left out and the bundled unit is used. Logic in `apps/mobile/src/data/packs/version.ts`, `update.ts` (`runUpdate`, `loadLocal`) and `assemble.ts`.
- **`schemaVersion` rule (2026-10-13).** A change an older app cannot show (a new exercise kind, a new required field) raises the manifest's `schemaVersion`; content edits do not. An app refuses a manifest whose `schemaVersion` is newer than its `SUPPORTED_SCHEMA_VERSION` (`unsupported`: nothing is downloaded and the packs already applied stay in use). ADR 0014's `story` kind raised it to 2 and ADR 0017's `say_he_to_ar` to 3 and ADR 0018's `remedyFor` to 4 and ADR 0015 §1a's `Unit.characterVoices` to 5 (`CONTENT_SCHEMA_VERSION` in `tools/build-packs/src/packs.ts` and `SUPPORTED_SCHEMA_VERSION` in `apps/mobile/src/data/packs/types.ts`; a contract test keeps them equal).

### 5. Web app for iPhone users (for now)
- The Expo web export is deployed as static assets of the same Worker: one origin, so no CORS.
- It is **installable from Safari** ("Add to Home Screen"): web app manifest, icons, `apple-mobile-web-app-*` meta tags, and a standalone display.
- Google sign-in works on web. Progress is stored in per-account `localStorage` namespaces and synced like native.
- Speech check stays off on web: record & compare, and "I said it right", still work.
- A service worker for full offline web use is a later step. The web app needs the network on first load and works from cache after that, as far as the browser keeps it.

### 6. Friends (no chat, no leagues)
- One-way **follow**, by **handle** search (never by email or name) or by **invite link** (`/i/<code>` → `kifak://add/<code>`).
- A **private account** switch makes follows need approval. Users can remove a follower or block someone, and hide from search.
- **Friends tab:** the people you follow, **sorted by recent activity, never ranked by XP**. Each shows streak, active days this week, words strengthened this week, current unit, level and last active day. The friend profile adds the 7- and 30-day activity chart.
- **Out of scope:** chat, leagues, leaderboards, comments, reactions and notifications about friends. Each needs its own ADR.

### 7. Privacy
We now store personal data: Google `sub`, email, display name, optional avatar URL, and learning events. That means:
- data minimisation (no analytics),
- no personal data in logs,
- a privacy policy in Hebrew and English,
- updated App Privacy labels and Play Data Safety,
- deletion as in §1.

This covers GDPR and the Israeli Privacy Protection Law (Amendment 13).

## Consequences
- 02-architecture §1, §2, §4, §6 and §7 are updated. `backend/*` joins the pnpm workspace.
- The store checklist gains account deletion and, before an iOS build, Sign in with Apple.
- The owner creates a free Cloudflare account and a Google Cloud OAuth client (Android, iOS and Web client ids). Until then the app runs exactly as today: guest-only and fully offline.
- Uninstalling no longer loses progress for signed-in learners.
