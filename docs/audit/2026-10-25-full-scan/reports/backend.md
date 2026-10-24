# Backend audit: `backend/api` + `packages/sync-protocol` (2026-10-24)

Scope: Worker (Hono + Drizzle on D1): auth, sync, me, friends/follows/blocks/invites/reports/nudges, problem reports, client errors, content packs and web assets, wrangler config, migrations vs `src/db/schema.ts`, scripts, tests; `packages/sync-protocol`. Checked against ADR 0007, 0010, 0011, 0018. Read-only; nothing edited or deployed.

Prior work read first: `docs/plans/2026-10-security-review.md` (F1-F19), `docs/plans/2026-10-audit.md` §1.3 (B1-B15; all fixed except B7 -> fixed later by migration 0009, B11 -> single-use token added, nonce still open), `docs/open-items.md` (I21 = ADR 0018 step 2 `/v1/learning-stats` not built; E1 CI blocked; E3 CRLF test).

Test state (run locally, `npx vitest run` in backend/api, fixtures already assembled): **518/519 pass**; the one failure is E3 (`assets.test.ts` CRLF, see API-18). `packages/sync-protocol`: 116/116 pass.

**Headline:** no authentication bypass, IDOR, SQL injection, cross-account read or blocked-user leak found. Google ID token verification (RS256 pinned, iss, aud, azp-when-present, exp, email_verified, single use), access JWT (HS256 pinned, exp required, session row checked on every request), refresh rotation with CAS and reuse detection, revocation on logout and delete, uniform 404s for block/unknown, parameterised SQL everywhere (raw `sql` templates bind values), and no PII in logs all hold. The real risks are (again) **free-tier exhaustion**, this time of **D1 reads** (and writes via account deletion), which the F1/F2 limits do not cover, plus a handful of correctness edges in budgets, refresh grace and future-dated sessions.

Severity counts: critical 0, high 0, medium 1, low 16, nit 7 (24 findings).

---

## Findings

### API-01 One account can exhaust the D1 free-tier daily READ quota for everybody
- **Severity:** medium · **Confidence:** high · **NEW** (F1/F2 budget writes and storage, not reads)
- **Location:** `backend/api/src/routes/sync.ts:94-124` (pull from any client-chosen cursor), `:206-236` (reconcile subqueries), `src/lib/rateLimit.ts` (per-isolate), `src/sync/limits.ts:75` (`SYNC_REQUESTS_PER_MINUTE = 10`)
- **Evidence:** the client controls `cursor`; `cursor: null` (or `"0"`) makes every sync read a full page: README's own cost table says "sync pulling n events ~5 + 5n" rows read, i.e. ~2,500 rows per request at the 500-event page. Separately, any duplicate id in `push` sets `reconcile = true` (`sync.ts:206`), and the stats upsert then evaluates `logXp`, `logCount`, `logBytes` (`length(CAST(payload AS BLOB))` over every row of the user) and `logBaselines` (`type = 'baseline'`, not indexed) : ~3-4 rows read per stored event, on every such push. The only brakes are the in-memory, per-isolate limiters (10 syncs/min, 60 req/min). At 10 syncs/min in ONE isolate with 500+ stored events (2 days at the 300/day budget): 25k rows/min, so the 5,000,000 rows/day free limit is gone in ~3.3 h; more isolates or a few accounts make it minutes. README ("Since 2026-09-01 D1 queries fail once a daily free limit is exceeded") confirms fail-closed: sign-in, refresh (the gate reads a session row), sync, friends all fail for every user until 00:00 UTC.
- **Why it matters:** a trivially scripted loop with one Google account takes the whole backend down daily. Offline-first keeps lessons working, but accounts, sync and friends stop.
- **Best fix:** (1) A globally consistent limiter: the Workers Rate Limiting binding (`"ratelimits": [{ "name": "SYNC_RL", "namespace_id": "1001", "simple": { "limit": 10, "period": 60 } }]`, available on Free) keyed by user id for `/v1/sync` and by user id for the gate; keep the in-memory one as a first line. (2) A per-user daily READ budget riding on `user_stats` like `ins_count` (e.g. `pull_day`, `pull_rows`; cap ~20k rows/day, then answer `hasMore:false` with the cursor unchanged / 429 `Retry-After` to next UTC day). (3) Make reconcile conditional and cheap: run it only when a duplicate was received after the stats row was last written (`SELECT max(received_at) FROM events WHERE id IN (dupes)` > `stored.updated_at`, O(k) via the unique id index), and at most once per user per day; replace `logBaselines` with an indexed form or drop it (baselines are capped at 3). (4) Add a Cloudflare WAF rate rule on `/v1/*` (Free plan has one rule), as F2 already recommended. Trade-off: the binding is per-location eventually consistent but far better than per-isolate. Effort M.

### API-02 Every session push walks up to 400 active days: organic read cost caps the free tier at a few thousand long-term learners
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `src/sync/activity.ts:28-56`, `src/sync/limits.ts:91` (`STREAK_LOOKBACK_DAYS = 400`), `sync.ts:212-215`
- **Evidence:** the recursive CTE does one index seek per active day (README: "~2 per active day"; 60 days = ~140 reads). A learner with a year of daily use costs ~800 rows read per synced session. The app syncs after every session, so 5,000,000 / 800 ≈ 6,000 session pushes/day, i.e. ~1,200 daily learners at 5 sessions/day, before anything else (gate reads, pulls, friends lists) is counted.
- **Why it matters:** growth hits the fail-closed read limit (API-01 consequence) without any abuse.
- **Best fix:** incremental stats. When every inserted counted session has `localDay >= stored.last_active_day` (the normal case), derive streak/last day from the stored row (`streak_current + 1` if `localDay = last+1`, unchanged if equal) and only read the 30-day window for `activity_mask`/`recent_days` (already a narrow range scan). Fall back to the walk only for out-of-order (late) sessions, and bound that walk to the current run plus the 30-day window (streakLongest only needs the walk when a late session bridges an old gap; accept the rare under-count or walk then). Effort M; tests exist to lock behaviour.

### API-03 Daily budgets and caps are read-then-write: parallel pushes overshoot them
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `src/routes/sync.ts:110-147` (read stats, plan), `:155-193` (inserts in a later batch), `:239-302` (counters in a third call); `src/sync/plan.ts:251-301`
- **Evidence:** `planInserts` decides against the `user_stats` row read in the first batch; the inserts and the counter increments are separate later calls. N concurrent requests from one account all see the same `ins_count`/`ins_bytes`/`baseline_count`/per-day session counts and each insert up to 200 events / 1 MB. The only concurrency test (`syncLimits.test.ts:386`) checks that increments add up, not that caps hold. With 10 req/min per isolate (more across isolates) the 300 events / 1 MB per day, 40 sessions per local day, 3 baselines and 100 prefs caps can be exceeded several-fold per day. The 400 MB global guard still bounds total damage.
- **Why it matters:** F1/F2's per-account write bound (the thing that keeps one account from spending the 100k writes/day) is soft.
- **Best fix:** reserve the budget atomically in the same D1 batch as the inserts: first `UPDATE user_stats SET ins_count = (CASE WHEN ins_day = ?today THEN ins_count ELSE 0 END) + ?k, ins_bytes = ..., ins_day = ?today WHERE user_id = ? AND (CASE ...) + ?k <= 300 AND ... RETURNING 1` (upsert the row first if missing), then make each `INSERT ... SELECT ... WHERE changes() = 1`-style guarded insert (or `WHERE EXISTS (SELECT 1 FROM user_stats WHERE user_id=? AND ins_day=?today AND ins_count <= 300)`). This also folds the B1 "counters written after inserts" gap into one transaction, so reconcile (API-01) becomes a repair path only. Per-day session cap: same trick with a guarded `INSERT ... SELECT ... WHERE (SELECT count(*) ... local_day = ?) < 40`. Effort M.

### API-04 Sessions dated up to 3 days in the future are accepted and count for friends
- **Severity:** low · **Confidence:** high · **NEW** (B7/D6 closed back-dating, not forward-dating)
- **Location:** `src/sync/screen.ts:49-69` (createdAt may be +24 h; localDay may be ±2 days from createdAt's UTC date), `src/sync/counting.ts:10-13` ("A localDay in the future ... is fine"), `src/routes/nudges.ts:143-147`
- **Evidence:** createdAt ≤ now + 24 h ⇒ createdDay ≤ today+1 ⇒ localDay ≤ today+3, and `countsForFriends` accepts any negative `dayDiff`. `deriveStats` then sets `last_active_day = today+3`. Friends see a future "last active", a streak padded by up to 3 days that stays "alive" (displayStreak shows it while lastDay ≥ yesterday) for 3 extra days, and `POST /v1/nudges` answers `already_active` to everyone for those days. Real time zones only justify localDay ≤ UTC date + 1 (UTC+14).
- **Why it matters:** cheap streak inflation visible to friends; blocks nudges (ADR 0010) to the cheater.
- **Best fix:** in `screenPush`, reject (`bad_local_day`) or store with `counted = 0` any session whose `localDay > serverUtcDate + 1`; keep the ±2-day createdAt drift for the past side. Add a test next to `sync.test.ts:503`. Effort S.

### API-05 Refresh grace window lets a replay of the previous token take over the session silently
- **Severity:** low · **Confidence:** medium · **NEW** (side effect of the B5 fix)
- **Location:** `src/routes/auth.ts:283-330`
- **Evidence:** a presentation of `prev_refresh_hash` within 30 s of rotation gets a fresh token and the CAS replaces `refresh_hash`, killing the token the rightful client already holds (T1). When the rightful client later presents T1, it matches neither `refresh_hash` nor `prev_refresh_hash`, so it gets plain `invalid_refresh` (signed out) and the session is NOT revoked; whoever replayed T0 keeps a 180-day session. Reuse detection only triggers for the immediately previous hash after the window.
- **Why it matters:** the grace window converts "stolen old token used in a 30 s window" from detected theft into a silent takeover.
- **Best fix:** on a grace re-issue, also store the hash being superseded (`superseded_hash` column, migration 0011) and treat a later presentation of it as reuse (revoke). The genuine lost-response client never presents the superseded token, so nothing changes for it. Add a test "replay in grace, then rightful T1 ⇒ session revoked". Effort S.

### API-06 Two truly simultaneous refreshes with the same token revoke the whole session
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `src/routes/auth.ts:309-331` (`if (rotated.length !== 1) return reused();`), test `test/auth.test.ts:385` asserts the loser gets `refresh_reused`
- **Evidence:** both requests read `refresh_hash = T0` (`previous = false`), the first CAS wins, the second's CAS fails and calls `reused()`, which revokes the session, so the winner's brand-new tokens die too. The app single-flights refresh (`apps/mobile/src/features/account/api.ts:80`, `navigator.locks` on web), so it does not happen today; any client without that (a browser lacking Web Locks, a future iOS extension, scripts/e2e) signs itself out.
- **Best fix:** on CAS failure, re-read the row; if `prev_refresh_hash = presented` and `rotated_at` is within `REFRESH_GRACE_MS`, serve it as a grace retry instead of reuse. Effort S.

### API-07 Account deletion is one cascading DELETE that can spend the whole free-tier daily write budget
- **Severity:** low · **Confidence:** medium · **NEW**
- **Location:** `src/routes/me.ts:82-85`; cascade via migrations 0001/0003/0007/0008
- **Evidence:** `DELETE FROM users WHERE id = ?` cascades to every `events` row; README bills ~5 rows written per event (row + 3 indexes + unique id). A learner with ~3 years of 5 sessions/day (~5,500 events) costs ~27k rows written in one statement; ~20k events (67 days at the 300/day budget, or 4 such learners) reach the 100k/day free limit, after which every write (sign-in session insert, sync) fails for everyone until 00:00 UTC. The per-user daily budgets do not cover it, and very large cascades also risk D1's per-statement time limit (a 500 would leave the account undeleted).
- **Best fix:** delete immediately what makes the account visible or usable (sessions, follows, blocks, invite code, nudges, profile row content or a tombstone flag), and purge `events` in bounded chunks (`DELETE ... WHERE rowid IN (SELECT seq FROM events WHERE user_id=? LIMIT 2000)`) from the daily cron until none are left, then the `users` row. Update the deletion page wording ("removed immediately from the account and erased from storage within N days"). Trade-off: a few days' delay in physical erasure, which privacy law allows if disclosed. Effort M.

### API-08 Abuse reports are write-only: no reader, no alert, and nudge text cannot be reported in context
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `src/routes/reports.ts`, `scripts/reports.mjs` / `reportsLib.mjs` (problem_reports only), `src/friends/sweepNudges.ts` (7-day delete), sync-protocol `ReportRequest` (`userId`, `reason`, `note` only)
- **Evidence:** README: "Stored in `reports` for manual handling; nobody is notified". No script or skill lists the `reports` table. ADR 0010 allows custom nudge text "behind a hidden switch" (the server accepts it from any client) and says "reports stay available", but a report cannot reference the nudge, and the nudge is swept after 7 days.
- **Why it matters:** the moderation path ADR 0007 §6 relies on ("the report button does the rest") is not operable; evidence of abusive custom text disappears.
- **Best fix:** add `reports list|handle` to `scripts/reports.mjs` (same pattern as problem reports, plus `handled_at` column) and to the triage skill; add optional `nudgeId` to `ReportRequest` and copy the nudge text into the report row (or exempt reported nudges from the sweep). Effort S-M.

### API-09 Privacy gaps: no data export, no retention limit on friend reports, unused device labels
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `src/routes/me.ts` (no export), migration 0003 `reports` (no sweep), `auth_sessions.device_label` (stored, never returned)
- **Evidence:** the server holds the learner's full event log, but there is no `GET /v1/me/export`; access/portability requests (GDPR Art. 15/20, Israeli Privacy Protection Law access right) would be handled by hand with raw SQL. `reports` rows (notes about another person) are kept until either account is deleted; problem reports got a 180/365-day sweep (ADR 0011) but these did not. `device_label` is collected and never used (see API-10 for a use).
- **Best fix:** `GET /v1/me/export` streaming the user's profile, stats, follows, and events (paged, rate-limited to a few per day); a cron sweep for `reports` (e.g. 365 days, or 180 after handling); either surface or stop storing `device_label`. Effort S-M.

### API-10 No session management: a lost device keeps a 180-day refresh token
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `src/routes/auth.ts` (only `logout` of the calling session), `src/routes/me.ts`
- **Evidence:** there is no endpoint to list sessions or revoke another one, and no "sign out everywhere". The only remote kill switch is deleting the account.
- **Best fix:** `GET /v1/auth/sessions` (id, device_label, created_at, last rotation), `DELETE /v1/auth/sessions/:id` (caller's own sessions only, `user_id = me` in the WHERE), `POST /v1/auth/logout-all`; a Settings row in the app. Effort S (server) + S (app).

### API-11 Per-IP limits on sign-in and refresh will 429 learners behind CGNAT / school Wi-Fi
- **Severity:** low · **Confidence:** medium · **NEW**
- **Location:** `src/auth/gate.ts:15-23` (`POST /v1/auth/google` 10/min/IP, `web-callback` 10, `refresh` 30 per IP per isolate)
- **Evidence:** Israeli mobile carriers use carrier-grade NAT widely and a class signs in from one public IP; 30 devices refreshing after a lesson break, or a class signing in together, exceed these. The app treats a refused refresh as non-fatal (only `invalid_refresh`/`refresh_reused` sign out), so the cost is delays and failed first sign-ins, not data loss.
- **Best fix:** key the refresh limit on a prefix of the presented token's hash (per session) instead of the IP; raise the sign-in limit (Google tokens are single use and verified before any write, so a flood costs CPU, not D1) or combine IP with a Rate Limiting binding at a higher ceiling. Effort S.

### API-12 Pull cursor after a D1 restore: seq reuse and lost own events are not detected
- **Severity:** low · **Confidence:** medium · **NEW** (follow-up of B6)
- **Location:** `src/routes/sync.ts:317-323`
- **Evidence:** B6 resets a cursor that is ahead of the user's head. After a Time Travel restore, `sqlite_sequence` is restored too, so new events reuse seqs the devices already passed; if another device pushes enough to bring the head back above an old cursor before this device syncs, `cursor > head` is false and events between the restored head and the cursor are silently skipped. Events a device pushed after the restore point are marked synced on that device and never re-sent, so other devices never get them.
- **Best fix:** put an epoch in the cursor (`"<epoch>:<seq>"`, epoch in a one-row `meta` table that the owner bumps on restore); on epoch mismatch answer cursor `"<new>:0"` plus a `resync: true` flag that makes the app re-push its whole log once (duplicates are cheap once API-01's conditional reconcile exists). Document it in the restore runbook. Effort M.

### API-13 The free-tier quota alert does not run
- **Severity:** low · **Confidence:** medium (repository variable not checked remotely) · **NEW** (consequence of KNOWN E1)
- **Location:** `.github/workflows/quota.yml:13,21` (`if: vars.CF_DEPLOY == '1'`), open-items E1 (Actions blocked by billing); the Worker is deployed by hand per release (memory notes)
- **Evidence:** the only alert on D1/Workers usage is a GitHub Actions cron gated on `CF_DEPLOY`, and Actions do not run on this account. API-01, API-02 and API-07 would therefore show up only as user reports after the day is lost.
- **Best fix:** run `scripts/quota-check.mjs` from a local scheduled task on the owner's PC (or a Claude scheduled task) with the token in the OS credential store; optionally also add Cloudflare Notifications for Workers/D1 usage where offered. Effort S.

### API-14 Missing pack files fall back to index.html (200), cached as immutable for a year
- **Severity:** low · **Confidence:** medium · **NEW**
- **Location:** `wrangler.jsonc` (`not_found_handling: "single-page-application"`), `scripts/assemble-public.mjs:89-120` (`/content/units/*`, `/content/audio/*` immutable rules), `assemble-public.mjs:131` (`rmSync` of the old output: each deploy drops the previous pack generation)
- **Evidence:** a request for a pack name that is not in the current deploy (a client holding a manifest from before the deploy, up to 5 min old; a pack from a concurrent APP_BUNDLE build) is answered with the SPA's index.html, status 200, and the path-matched `_headers` rule gives it `public, max-age=31536000, immutable`. The app hash-checks packs, so nothing wrong is applied, but downloads fail around every deploy and the browser keeps a year-long wrong entry under that URL.
- **Best fix:** keep the previous generation's hashed pack files in `dist-public/content` (copy them from the last deploy or keep N generations in `generated/packs`), and make `/content/*` misses a 404: add `"/content/*"` to `run_worker_first` and in the Worker return `ASSETS.fetch` unless it fell back to HTML (costs one Worker request per pack file, a few dozen per install). Effort S.

### API-15 Handle existence can be probed through PATCH /v1/me
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** `src/routes/me.ts:57-76`
- **Evidence:** `409 handle_taken` tells whether any handle exists, including non-searchable accounts, at the gate's 60/min, bypassing F8's search restrictions. It reveals existence only, not identity, and a free probe actually takes the handle.
- **Best fix:** a tight per-user limit on handle changes (e.g. 10/hour, in the in-memory limiter plus a `handle_changed_at` column if needed). Effort S.

### API-16 schema.ts claims SQL CHECK limits on problem reports that do not exist
- **Severity:** nit · **Confidence:** high · **NEW** (B14 left the comment)
- **Location:** `src/db/schema.ts:4-11` vs `migrations/0008_problem_reports.sql`
- **Evidence:** the header lists "the size limits of problem reports" among SQL CHECKs; 0008 has none, so Zod in the Worker is the only guard on field sizes.
- **Best fix:** correct the comment (or add CHECKs in a migration). Effort S.

### API-17 clientError.ts says the scrubbers use no lookbehind; DIGIT_GROUPS does
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** `packages/sync-protocol/src/clientError.ts:11` (header) vs the `DIGIT_GROUPS` regex `(?<![0-9...])`
- **Evidence:** the module is imported by the app (Hermes) and the Worker. A JS engine without lookbehind would throw at import and take error reporting down with it; current Hermes supports it, so this is a wrong comment plus a portability trap.
- **Best fix:** rewrite with a capture of the preceding character (as `QUERY` does) or fix the comment. Effort S.

### API-18 E3 root cause: the fixture `.bin` is treated as text
- **Severity:** nit · **Confidence:** high · **KNOWN(E3)**
- **Location:** `.gitattributes` (`* text=auto eol=lf`, no `*.bin`), `backend/api/scripts/fixtures/packs/audio/u01.fedcba9876543210.bin` (`git ls-files --eol`: `i/lf w/crlf`, `core.autocrlf=true`)
- **Best fix:** add `*.bin binary` (and `backend/api/scripts/fixtures/** -text`) to `.gitattributes`, then re-checkout the file (`git rm --cached` + `git checkout`) so the working tree matches the index; the test passes on Windows. Effort S.

### API-19 Prefs over the daily cap are rejected for good although the limit clears the next day
- **Severity:** low · **Confidence:** high · **NEW**
- **Location:** `src/sync/plan.ts:271-279`, README "Sync semantics"
- **Evidence:** the 100 prefs/UTC-day cap is counted by receipt day, so it passes with time, yet it returns `quota_exceeded`, which the app treats as final. With last-writer-wins, the newest setting of such a day never reaches other devices. The file's own rule says limits that pass with time are deferred.
- **Best fix:** move the prefs/day check into the deferred branch (with the event and byte budgets). Effort S.

### API-20 Unseen nudges from someone who unfollowed still show for up to 7 days
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** `src/routes/nudges.ts:173-200`
- **Evidence:** GET filters blocks only; sending required a mutual follow, showing does not re-check it.
- **Best fix:** add `EXISTS` on both active follow rows to the GET (two PK seeks per row, at most 20 rows). Effort S.

### API-21 Web refresh token lives in localStorage and the web app has no script CSP
- **Severity:** low · **Confidence:** high · **KNOWN(F3)**
- **Location:** `scripts/assemble-public.mjs:29-34` (CSP without `script-src`), privacy notes in the security review ("tokens ... `localStorage` on web")
- **Evidence:** any XSS in the web app reads a 180-day refresh token. No XSS sink was found in the Worker-rendered pages (all escaped, hashed-script CSP on the handoff page), but the Expo web bundle is unconstrained.
- **Best fix:** the planned script CSP (`script-src 'self' https://accounts.google.com/gsi/client`, `connect-src 'self'`, `frame-src https://accounts.google.com`), shipped as `Content-Security-Policy-Report-Only` first. Effort M.

### API-22 No nonce on Google ID tokens; account deletion needs only an access token
- **Severity:** low · **Confidence:** high · **KNOWN(B11 remainder, F19)**
- **Location:** `src/auth/google.ts`, `src/routes/me.ts:82`
- **Evidence:** accepted for v1 in README §Security notes; single-use tokens (migration 0010) narrow the window. Listed so it stays visible; tighten with a nonce and recent-sign-in check when accounts hold anything not rebuildable (ties into the iOS work, E5).

### API-23 Rate limiter `makeRoom` scans all keys on every new key once full
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** `src/lib/rateLimit.ts:23-34, 57`
- **Evidence:** with 5,000 keys held, every request with a new key (rotating IPs on public routes) runs an O(5,000) scan. Cheap per request, but it is CPU on a 10 ms budget during the exact flood the limiter is for.
- **Best fix:** evict only the first (LRU) key when full and let expired entries age out lazily on their next hit. Effort S.

### API-24 Daily sweeps are full-table scans
- **Severity:** nit · **Confidence:** high · **NEW**
- **Location:** `src/friends/sweepRequests.ts` (`status = 'pending' AND created_at < ?`, no usable index), `sweepNudges.ts` (`created_at`), `problemReports/sweep.ts` (`created_at` half), `auth/sweep.ts`
- **Evidence:** fine at today's size; each reads its whole table daily (e.g. 100k follows = 100k reads/day, 2% of the free read limit).
- **Best fix:** partial index `CREATE INDEX idx_follows_pending_created ON follows(created_at) WHERE status = 'pending'`; index `nudges(created_at)`. Effort S.

---

## Verified as sound (no finding)
- Google token: RS256 only, both issuer spellings, aud in configured ids, azp checked when present, exp required, `email_verified === true`, sub length bound, JWKS errors 503 vs token errors 401, single use via `used_google_tokens` with race-safe `ON CONFLICT DO NOTHING RETURNING`, nothing from the token logged.
- Access JWT: HS256 pinned, `exp`/`iat`/`sub` required, secret ≥ 32 chars or 503, session row (not revoked, not expired, same user) checked on every request, so logout and account deletion are immediate.
- Refresh: 256-bit random, SHA-256 stored, rotation with compare-and-set, reuse revokes only that session, 20-session cap per user, sliding 180 days, daily sweep.
- Authorization: every friends query puts the caller on one side; UUID path validation; blocks hide both sides everywhere (search, summary, invite info, following, followers, requests, nudges); uniform 404/204 answers (F7); summary honours `searchable` (B8); approve/remove only where `followee = me`.
- Sync: user id only from the token; events re-serialised from Zod (unknown keys stripped); per-event rejection; `ON CONFLICT DO NOTHING RETURNING` with foreign-id detection; 11 rows/statement under D1's 100 parameters; `json_each` single-parameter IN lists; byte budget in SQL; device echo filter; schema-version 409 before full parse.
- Web callback: double-submit CSRF before any work, tokens only in a JSON data block, hashed-script CSP, no-store, no-referrer; failure page has no request data.
- Errors and logs: generic messages, route pattern not path, invocation logs off (F4), client-error and problem-report scrubbers applied again server-side.
- Migrations vs schema.ts: every column and index mirrored (checked by `test/migrations.test.ts`); only CHECKs/WITHOUT ROWID differ, as documented (except API-16's comment).
- Caching: `/v1/*` `no-store` + `nosniff`; hashed packs immutable, manifest 5 min, HTML no-cache; Worker pages keep their own stricter headers.
- ADR 0018 step 2 (`/v1/learning-stats`) does not exist yet: KNOWN(I21); `ReviewEntry.mistake`/`contrast` are already in the protocol, so the Worker no longer strips them.

## Test coverage gaps
- No test that concurrent pushes respect the daily and per-day caps (API-03).
- No test for future-dated `localDay` counting (API-04); `friendCounting.test.ts:29` asserts future days count.
- No test for replay-in-grace followed by the rightful token (API-05), or for the winner's tokens after a concurrent refresh (API-06).
- No D1 read-cost test for a pull from cursor 0 at a full page, or for reconcile on a large log (API-01); `friendsCost.test.ts`/`syncLimits.test.ts` meter only normal paths.
- No test for a cursor after seq reuse (API-12) or for a missing pack path (API-14).
- `assets.test.ts` CRLF (API-18).

## Improvement ideas
1. Use the Workers Rate Limiting binding for every per-user and per-IP limit (one config, consistent across isolates), keep the in-memory limiter as a cheap first line.
2. One atomic sync write: counters + guarded inserts in a single batch (fixes API-03 and the B1 class of bugs for good; reconcile becomes a rare repair).
3. Incremental friend stats (API-02), with the full walk as a nightly or on-demand repair.
4. Account settings: device list, sign out other devices, sign out everywhere (API-10); data export (API-09).
5. Moderation tooling: `reports list/handle`, nudge context in reports, an owner action to reset a handle or display name (API-08).
6. Owner-side safety nets: daily `wrangler d1 export` backup kept off Cloudflare (Time Travel is 7 days on Free); local quota alert (API-13); a log line per 429 with the route pattern so abuse is visible in Workers Logs.
7. A cursor epoch and `resync` flag in the sync protocol (API-12) before the first real D1 restore is ever needed.
8. When ADR 0018 step 2 is built: separate table keyed by a random stats id (not user id), its own daily row budget on `user_stats`, opt-in flag checked server-side, and no join path from stats id to user in any route.
