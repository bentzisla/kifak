# @app/api

The backend of the app: one Cloudflare Worker (Hono router, Drizzle on D1) that serves the API under `/v1/*` and, as static assets of the same origin, the web app and content packs. Decisions are in [ADR 0007](../../docs/adr/0007-accounts-backend-sync-friends.md) and [the plan, section 3](../../docs/plans/2026-10-next-level.md).

It has Sign in with Google, the sync endpoint, the profile endpoints, the friends endpoints (follows, blocks, search, invites, reports), the invite landing page and the account deletion page. It also serves the web app at `/` and the content packs at `/content/`. The wire format shared with the app lives in `packages/sync-protocol`.

```
src/index.ts          the deployed Worker: createApp() with the real dependencies, and scheduled() for the daily Cron Trigger (five sweeps: auth sessions, nudges, follow requests, problem reports, usage days)
src/app.ts            createApp(deps): request id, /v1 router, /account, asset fallthrough, error handler
src/deps.ts           AppDeps (Google key set, clock): what tests replace; defaultDeps() is production
src/routes/v1.ts      everything under /v1 (mount new routers above the 404 catch-all)
src/routes/auth.ts    /v1/auth/google, /refresh, /logout
src/routes/me.ts      /v1/me (GET, PATCH: name, handle, visibility, searchable; DELETE)
src/routes/sync.ts    /v1/sync
src/routes/friends.ts /v1/follows, /following, /followers, /blocks
src/routes/users.ts   /v1/users/search and /v1/users/:id/summary
src/routes/invites.ts /v1/invites (the caller's code, what a code leads to, accepting it)
src/routes/reports.ts /v1/reports
src/routes/nudges.ts  /v1/nudges (send, unseen list, mark seen; ADR 0010)
src/routes/problemReports.ts /v1/problem-reports (a learner's report of an exercise or a screen; ADR 0011)
src/routes/invitePage.ts GET /i/:code, the public landing page of a shared invite link
src/routes/account.ts GET /account/delete (static Hebrew/English page)
src/routes/clientErrors.ts POST /v1/client-errors (the app's error reports; public, mounted in app.ts before the auth gate, no D1)
src/routes/usage.ts   POST /v1/usage (the anonymous daily usage batch, ADR 0029; public, mounted before the auth gate, writes usage_days)
src/usage/            sweep.ts (the daily fold of usage days older than 180 days into monthly totals, then their deletion)
src/auth/             gate.ts (the auth middleware), google.ts (ID token check), tokens.ts (access/refresh tokens), sweep.ts (the daily cleanup of dead sessions), view.ts
src/sync/             screen.ts (per-event checks), plan.ts (duplicates, caps, quota), counting.ts (does a session count for friends), activity.ts + stats.ts (user_stats), limits.ts
src/friends/          relations.ts (relation + block checks), follow.ts and block.ts (the atomic writes), views.ts (friend rows and their order),
                      inviteCode.ts, handleBlocklist.ts (reserved and offensive handles), http.ts (404 and 429 helpers),
                      sweepNudges.ts (the daily deletion of nudges older than 7 days), sweepRequests.ts (the daily deletion of follow requests pending over 60 days)
src/problemReports/   sweep.ts (the daily deletion of problem reports handled over 180 days ago or created over 365 days ago)
src/lib/              rate limiter, bounded body reader, uuidv7, text helpers
src/http.ts           apiError() and the error handler (never leaks stack traces or personal data)
src/env.ts            Env: the bindings (DB, ASSETS, GOOGLE_CLIENT_IDS, APP_ORIGIN, JWT_SECRET)
src/db/schema.ts      Drizzle tables; migrations/*.sql are the hand-written twins, keep them in step
src/db/client.ts      db(env): the only D1-specific file besides env.ts
scripts/assemble-public.mjs   builds the static assets dir (see "Static assets" below)
scripts/quota-check.mjs       the free-tier quota alert (see "Monitoring"); quota.mjs is its pure part, quota.d.mts its types
scripts/usage.mjs             prints the usage report through wrangler (see "Usage data"); usageLib.mjs is its pure part (SQL, medians, Markdown)
scripts/reports.mjs           reads and handles problem reports through wrangler (see "Problem reports"); reportsLib.mjs is its pure part (SQL, Markdown), reportsLib.d.mts its types
public-placeholder/   the page served at / when there is no web export yet
dist-public/          the assembled static assets (build artefact, git-ignored)
```

## Endpoints

Every non-2xx body is `{"error": {"code", "message"}}` (`ApiError`). Everything under `/v1` needs `Authorization: Bearer <access token>` **except** `GET /v1/health`, `POST /v1/auth/google`, `POST /v1/auth/google/web-callback` and `POST /v1/auth/refresh` (the list is `PUBLIC_ROUTES` in `src/auth/gate.ts`; a route that is not on it is private by default, unknown paths included). The two other public routes are `POST /v1/client-errors` and `POST /v1/usage`: they are mounted in `src/app.ts` **before** the `/v1` router, so the gate never sees the request (a stolen or garbage `Authorization` header is not even read), and they are not in `PUBLIC_ROUTES`. Their `GET` and every other method fall through to the gate and answer 401.

| Route | Body → response |
|---|---|
| `POST /v1/auth/google` | `GoogleAuthRequest {idToken, deviceLabel?}` → `AuthResponse {accessToken, accessTokenExpiresAt, refreshToken, user}`. 401 `invalid_token` (also for a token already used once, or whose `azp` is not one of our client ids); 503 `auth_not_configured` (no client ids or no `JWT_SECRET`), `auth_unavailable` (Google's keys unreachable). A NEW account gets a random (v4) id, `visibility: 'private'`, and as its display name the Google `given_name`, else `name`, else an empty string (never the email's local part; the app shows its own word for an empty name). Both claims are cleaned like any name (below). An existing account keeps its id and visibility, and a name that is not its own still follows Google but is never replaced by an empty one |
| `POST /v1/auth/refresh` | `RefreshRequest {refreshToken}` → `AuthResponse` (the refresh token is rotated). 401 `invalid_refresh`, `refresh_reused` (the previous token was replayed more than 30 s after the rotation: the session is revoked; within 30 s it is a retry of a lost response and gets a fresh token) |
| `POST /v1/auth/google/web-callback` | Google Identity Services redirect sign-in for the web app: form POST `credential` + `g_csrf_token` (double-submit cookie checked first) → a no-store HTML page whose one hashed script puts the `AuthResponse` in `sessionStorage['auth.handoff']` and opens `/account?signedIn=1`. Tokens never appear in a URL or header. 400 CSRF/body, 401 bad token, 503 not configured; 10/min per IP |
| `POST /v1/auth/logout` | none → 204; revokes the session of the access token |
| `GET /v1/me` | → `MeResponse` |
| `PATCH /v1/me` | `{displayName?, handle?, visibility?, searchable?}` → `MeResponse`. `handle`: after trimming and lower-casing `^[a-z][a-z0-9_]{2,19}$`, or 3 to 20 Hebrew letters (א-ת) with no mixing, and not on the blocklist: 400 `handle_invalid`; taken (case-insensitively) 409 `handle_taken`. `visibility`: `followers` or `private`. `searchable`: boolean. `displayName` (at most 40 after trimming): control characters and every Unicode format character (category Cf: zero-width space, LRM/RLM, bidi marks, overrides and isolates, soft hyphen, word joiner, BOM) are removed, except ZWNJ and ZWJ (U+200C, U+200D); what is left needs at least one letter or digit in any script, else 400 `invalid_name`. A bad field changes nothing |
| `DELETE /v1/me` | → 204; deletes the user row, the foreign keys cascade to events, sessions, prefs and stats |
| `POST /v1/sync` | `SyncRequest` (`{deviceId, schemaVersion, cursor, push[≤200], clientStats?}`) → `SyncResponse` (`{accepted, rejected[{id, reason}], pull, cursor, hasMore, stats}`). 409 `upgrade_required`, 413 over 1 MB, 429 beyond 10 sync requests a minute per user |
| `POST /v1/client-errors` | `ClientErrorReport {appVersion, platform, kind, name, message, stack?, route?, at}` → 204, no sign-in. 400 for a body the strict schema refuses, 413 over 8 KB, 429 beyond 10 reports a minute from one `cf-connecting-ip` or 30 in all, both counted per isolate (not logged). Written to Workers Logs only, never to D1 (see "Monitoring") |
| `POST /v1/usage` | `UsageBatch {analyticsId, appVersion, platform, contentSchemaVersion, days[1..7]}` → 204, no sign-in (see "Usage data"). 400 for a body the strict schema refuses, 413 over 48 KB, 429 beyond 5 batches a minute from one `cf-connecting-ip`, 30 a minute in all or 5,000 a day in all, counted per isolate |
| `POST /v1/problem-reports` | `ProblemReport {id, source, reason, note?, at, appVersion, platform, contentVersion?, route?, lessonId?, exerciseId?, exerciseKind?, prompt?, answer?, verdict?, screenshot?}` (strict; ADR 0011; `screenshot` is base64 of a JPEG, at most 400 KB decoded, §4a) → 200 `{ok: true}`, or `{ok: true, duplicate: true}` when this user already stored that `id` (a retry; nothing is written, also at the daily limit), or `{ok: true, screenshotDropped: true}` when the report was stored without its screenshot (the screenshot limits below). Signed in only: 401 without a valid access token. 400 for a body the schema refuses (a `reason` that is not in its `source`'s list, an exercise report without `lessonId`, `exerciseKind` or `verdict`, an id, kind or version outside the plain code alphabet, a screenshot that is not base64 of a JPEG or is over 400 KB), 413 over about 550 KB (a maximal report with a maximal screenshot; a report without one stays under 4 KB by its field limits), 429 `rate_limited` beyond 5 a minute per user (before the body is read, so invalid bodies count; `Retry-After`), 429 `report_limit` at 30 stored reports in the last 24 hours. Mounted at `/v1/problem-reports` because `/v1/reports` is the friends feature's report of a handle (below). See "Problem reports" |
| `GET /account/delete` | static page (Hebrew RTL, with an English part) on how to delete the account; no sign-in |
| `GET /i/:code` | the landing page of a shared invite link (Hebrew RTL HTML, strict CSP, no sign-in): the inviter's display name and handle, a button to `kifak://add/<code>` and a link to `/add/<code>`. An unknown or malformed code gets the same page without the inviter. 60 views a minute per IP |

Access token: HS256 JWT, claims `sub` (user id), `sid` (auth session id), `iat`, `exp` = 1 hour; the gate checks the signature, then the live session row (not revoked, not expired). Refresh token: 32 random bytes, base64url; only its SHA-256 is stored; 180 days from the last rotation; each use rotates it and moves the old hash to `prev_refresh_hash`. The client must refresh single-flight per device and store the new token before using it: a lost response or two simultaneous refreshes look like a replay and end the session.

### Friends (ADR 0007 §6)

All of these need a token. The caller is always the token's user; a person in the path or body is only ever the *other* side. A path id that is not a UUID is a 404. `Relation` is `none | following | requested | follows_you` (`self` is added for summaries and invites of oneself).

| Route | Body → response, errors |
|---|---|
| `GET /v1/users/search?handle=` | → `{users: {id, displayName, handle, relation, private}[]}`: the exact handle first, then handles that start with it, at most 10, only `searchable` people, never the caller or anyone in a block with the caller. 3 to 20 characters after trimming and lower-casing (a leading `@` is ignored): 400 under 3, an empty list for text no handle can match. From 3 characters only the **exact** handle is looked up; handles that merely start with the text are listed only from 5 characters, so a short probe cannot list everybody called "dana...". 20 searches a minute per user: 429. No avatar |
| `POST /v1/follows/:userId` | → `{relation: 'following' \| 'requested'}`. A private account makes it `requested` (pending); a repeat is harmless; a pending request to an account that has since opened becomes `following`; an active follow is never downgraded. 404 (unknown, malformed, or blocked either way), then 409 `handle_required` (the caller has no handle: checked after the 404 cases, so a caller without a handle cannot tell a blocked or unknown person from any other), 409 `following_limit` (200 follows and requests), 400 `self_follow` |
| `DELETE /v1/follows/:userId` | → 204 always: unfollows or cancels a request |
| `GET /v1/following` | → `{following: FriendRow[], requests: {id, displayName, handle}[], followersCount}`. Only ACTIVE follows, most recent activity first (people with none last), then name, never XP. `FriendRow = {id, displayName, handle, avatarUrl, streakCurrent, lastActiveDay, weekDaysMask, weekStart, strengthenedWeek, currentStepId, completedLessons, mutual}` and has no XP field. `mutual` is true when that person follows the caller back (both follows active; an `EXISTS` on the follows primary key): the people one may nudge. `weekDaysMask` bit i (0 = Sunday) is a session on day i of the week starting `weekStart`; a reader whose current Sunday is later shows the week empty. `requests` are the incoming pending requests (a private account holds at most 200; a new one past that is refused like an unknown person, and requests unanswered for 60 days are dropped by the daily sweep); `followersCount` counts active followers up to 1000 |
| `GET /v1/followers[?cursor=]` | → `{followers: {id, displayName, handle, avatarUrl}[], nextCursor?}`: active followers, newest first, 200 a page; `nextCursor` (present only when more follow) goes back as `?cursor=`. A caller can block at most 200 people, the size of the unpaged `GET /v1/blocks` list |
| `POST /v1/followers/:userId/approve` | → 204 (also when already active); 404 when that person has no request to the caller |
| `DELETE /v1/followers/:userId` | → 204 always: removes a follower or declines a request, silently |
| `POST /v1/blocks/:userId` | → 204. Also removes every follow and request between the two, both ways, in one transaction. Idempotent; looks the same whether or not the other person had blocked first. 400 `self_block`, 404 for a malformed id, 409 `block_limit` (200; given to any new id alike once the caller is at the cap). **An id that is not an account also gets 204** (nothing is stored), so the answer does not tell which ids are accounts |
| `DELETE /v1/blocks/:userId` | → 204 always; follows are not restored |
| `GET /v1/blocks` | → `{blocked: {id, displayName, handle, avatarUrl: null}[]}`: the caller's own blocks, newest first, at most 200 |
| `GET /v1/users/:userId/summary` | the caller themselves (`relation: 'self'`) or an active follower: `{...FriendRow, relation, locked: false, private, streakLongest, totalXp, activity30, recentDays?}`; `activity30` is the learner's active days among the 30 that end on `lastActiveDay` (ascending `LocalDay[]`, days only, no XP; `[]` for someone who has not played), drawn by the profile as 7- and 30-day charts, and it is in neither a list nor a locked summary. `recentDays` (ADR 0010) is `{d, xp, n}[]`, at most 7, oldest first: the days with a session among the 7 that end on `lastActiveDay`, with that day's XP and number of sessions (days without a session are absent); it is read from `user_stats.recent_days` and left out when that is NULL (not computed yet) or unreadable, and it is, like `activity30`, only on the full summary (the one place per-person XP appears). Everyone else: `{id, displayName, handle, relation, locked: true, private}`. 404 for unknown, malformed and blocked-either-way, all with the same body |
| `POST /v1/invites` | → `{code, url}`: the caller's code (10 characters of `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, from the CSPRNG), created on the first call and the same afterwards until it is dropped; `url` is `<APP_ORIGIN or the request origin>/i/<code>`. No handle needed |
| `DELETE /v1/invites` | → 204, no body, always (also when there was no code). Drops the caller's code: the old link and `/accept` then answer as for an unknown code and the landing page shows no inviter, the next `POST /v1/invites` mints a new code, and follows already made through the old one stay. Rotation of a leaked or over-shared link |
| `GET /v1/invites/:code` | → `{inviter: {id, displayName, handle}, relation}`. Codes are read in any case. 404 unknown, malformed or the inviter is in a block with the caller. 30 lookups and accepts a minute per user: 429 |
| `POST /v1/invites/:code/accept` | → `{userId, relation: 'following' \| 'requested'}`: follows the inviter under the rules of `POST /v1/follows`, **except that a private inviter does not make it a request**: handing out their own link is the approval, so it is `following` (a pending request to the same person becomes `following` too). 400 `self_invite`, 404 as above (a block either way is that 404, and it is answered before the caller's `handle_required`), 409 `handle_required` |
| `POST /v1/nudges` | `NudgeRequest {userId, template, text?, today}` → 201 `{id}`. `template` is one of `wake_up`, `alone`, `five_min`, `streak`, `coffee`, `missing`, or `custom` with a one-line `text` of 1 to 80 characters (trimmed first; `text` if and only if `custom`); `today` is the sender's local day. `today` must be within 2 days of the server's UTC date (400 `bad_local_day`, checked first; otherwise a sender could pick a fresh day for every nudge and dodge both limits). Then, in this order: 404 for oneself, an unknown id, a pair that does not follow each other actively both ways, or a block either way (one body for all of them, so nobody learns which ids are accounts or who blocked whom); 409 `already_active` when the recipient's `last_active_day` is `today` or later (no stats row is allowed); 409 `already_nudged` when the sender already nudged this person on `today`; 429 `nudge_limit` at 20 nudges by the sender on `today`. 400 for a body the schema refuses (a malformed `userId` is a 400 too, since the schema checks it before any lookup) |
| `GET /v1/nudges` | → `{nudges: {id, from: {id, displayName, handle, avatarUrl}, template, text, createdAt}[]}`: the caller's unseen nudges, newest first, at most 20, without senders in a block with the caller. No XP |
| `POST /v1/nudges/seen` | `{ids: string[1..50]}` → 204: marks the caller's own nudges with those ids as seen; other people's ids and unknown ids change nothing |
| `POST /v1/reports` | `{userId, reason: 'handle' \| 'name' \| 'other', note?: ≤ 300}` → 204. The reporter is the token's user. At most 5 per reporter per 24 hours, enforced in the INSERT itself (so it holds across isolates; the in-memory limiter is only a first line): 429 with `Retry-After` when the reporter is at the limit, **whoever the id belongs to**. 400 for oneself or a bad body. An id that is not an account gets 204 like a stored report (nothing is stored). Stored in `reports` for manual handling; nobody is notified |

Privacy and relationship rules, all enforced on the server:

- **Who sees what.** Stats (streak, week, step, level, XP caption) go only to the person themselves and to people who actively follow them. A pending request, a stranger and a blocked person get the locked summary or a 404. `avatarUrl` appears only for active relations and never in search. No response carries an email, a Google subject or XP in a list. **New accounts are private** (`visibility: 'private'`, set at sign-in; the column default stays `followers` for rows made before and nothing migrates them), so a new learner has to approve followers until they open the account. A private account only changes how a follow starts (pending, until approved), and a follow through the owner's own invite link is the exception (immediately active: sharing the link is the approval); people who already follow stay when an account turns private, and pending requests stay pending when it opens (the owner can still approve them).
- **Blocks.** One block removes every follow between the two people and no follow can be made while it exists: the follow is one conditional `INSERT ... SELECT` that checks the block, the target and the caller's handle in the same statement, and the block is written before the follows are deleted, in one transaction, so a racing follow either goes away with the block or writes nothing. On top of that every query that returns another person's data checks both directions of `blocks` itself (`notBlockedWith`), so even a stale follow row would not show someone. A block hides each person from the other in search, summaries, lists and invites, and the answer is the same 404 as for a person who does not exist.
- **No IDOR.** Every write names the caller on one side: unfollow deletes `follower_id = me`, approve and remove-follower use `followee_id = me`, block and unblock use `blocker_id = me`, the report's reporter is the token's user. The only ids that come from a path or body are the other side, and an id that is not a UUID is a 404 without a query.
- **Deletion.** Every foreign key is `ON DELETE CASCADE`: deleting an account removes the follows it is on either side of, the blocks it made or received, its invite code and the reports it made or that name it.
- **Handles** are stored lower-case (Hebrew as it is) and are unique case-insensitively (`users.handle UNIQUE` plus a unique index on `lower(handle)`). The blocklist (`src/friends/handleBlocklist.ts`) holds words that look official ("admin", "support") and a short list of slurs and profanity; long words match anywhere in the handle, short or ambiguous ones only as the whole handle, digits are read both as dropped and as letters ("adm1n"). A few innocent names that contain a long listed word are refused too; the person picks another handle.

### Problem reports (ADR 0011)

A signed-in learner reports an exercise (after a graded answer) or a screen from the app. One row per report in `problem_reports` (migration `0008_problem_reports.sql`): the report's fields, `user_id` (foreign key, `ON DELETE CASCADE`, so deleting the account deletes its reports), `reported_at` (the device's time), `created_at` (the server's time), `handled_at` (NULL until handled). The primary key is `(user_id, id)`: `id` is made by the app (a UUIDv7), so a retry is stored once and one user's id can never collide with another's. The free text (`note`, `prompt`, `answer`) is scrubbed on the device and again in the Worker with `scrubUserText` (Hebrew and Arabic are kept; emails, `@handles`, tokens and runs of 24 or more base64 or hex characters or of 9 or more digits are replaced), the route with `scrubRoute`; ids, kinds and the content version are limited to `A-Za-z0-9._:#/+=-`. Limits: body 4 KB, 5 a minute per user (the in-memory limiter, so per isolate, best effort) and 30 per rolling 24 hours (counted in the database in the INSERT itself, so it holds across isolates). The daily Cron Trigger runs `sweepProblemReports` (`src/problemReports/sweep.ts`): rows handled more than 180 days ago, or created more than 365 days ago, are deleted (a row exactly at a limit is kept), logging `{"type":"problem_report_sweep","deleted":N}`. The `created_at` half of that statement scans the table once a day.

**Screenshots** (ADR 0011 §4a, migration `0011_problem_report_screenshots.sql`). A report may carry one `screenshot` (base64 of a JPEG, at most 400 KB decoded; the schema checks the size and the JPEG start bytes `FF D8 FF`). It is stored in its own table `problem_report_screenshots (user_id, report_id, bytes, created_at, jpeg BLOB)`, keyed by the report's `(user_id, id)` with `ON DELETE CASCADE`, so it lives exactly as long as its report: the daily sweep and account deletion remove it with the report, and `problem_reports` stays small (listing reads no image; `jpeg` is the last column). It is written by a second statement right after the report's, which only finds a report row created by this request, so a retry never adds a screenshot to a stored report. Limits, counted in that statement from the index `idx_problem_report_screenshots_user_day`: 25 screenshots per user per rolling 24 hours and 300 stored per user (raised from 10 and 100 on 2026-11-06: Ben's testing reached 10 in one evening); and none while the database is over 300 MB (`MAX_DB_BYTES_FOR_SCREENSHOTS`, the size from `meta.size_after` as for sync, below the events' 400 MB guard so screenshots can never be what stops sync). Past a limit, or if that statement fails (logged as `{"type":"problem_report_screenshot_failed","error":"<class>"}`, nothing else), the report is still stored and the answer is `{ok: true, screenshotDropped: true}`. Worst case per user: 300 x 400 KB = 120 MB; in practice a phone screenshot is 60 to 150 KB. An app sending a screenshot to a Worker from before this change gets 413 (the old 4 KB limit) and sends the report again without it.

There is no read endpoint. The owner reads the reports with `scripts/reports.mjs`, which runs `wrangler d1 execute` with the owner's own Cloudflare login (`wrangler login`):

```bash
pnpm --filter @app/api reports list                  # unhandled reports, newest first, grouped by lesson then exercise, as Markdown
pnpm --filter @app/api reports list --json --all     # as JSON; --all also lists handled ones; --limit N (default 200, at most 5000)
pnpm --filter @app/api reports list --shots C:/tmp/shots   # also saves every listed screenshot there as <user_id>_<id>.jpg and prints its path
pnpm --filter @app/api reports shot <user_id:id> [C:/tmp/shot.jpg]   # saves one report's screenshot (default: <user_id>_<id>.jpg in backend/api)
pnpm --filter @app/api reports handle <user_id:id> [<user_id:id>...] # sets handled_at on those reports (at most 100; the id must be a lowercase UUIDv7)
# add --local to either to use the local D1 of `wrangler dev` / `pnpm db:migrate:local` instead of the remote one
```

Each report prints its reason, verdict, prompt, answer, note, whether it has a screenshot (the JSON has `has_screenshot` 0 or 1, from the screenshots table's primary key; with `--shots`, `screenshot_file`), platform and app version, device time, content version and `user_id:id` (the primary key is user + id, and the id is chosen by the sender, so `handle` takes the pair exactly as `list` prints it). The references are checked against a strict pattern before they are put into SQL, and wrangler is started without a shell, so the SQL is one argument. The SQL and the Markdown are in `scripts/reportsLib.mjs` and are tested in `test/reports.test.ts` (the SQL against a real D1).

**Deploying this needs a remote migration first** (`pnpm --filter @app/api db:migrate:remote`, then `pnpm --filter @app/api run deploy`; plain `pnpm deploy` is pnpm's own command, not this script); an app that sends a report to a Worker without the route gets a 404 and keeps the report queued.

### Sync semantics

- The user id always comes from the token. Events are stored as the validated, re-serialised object (unknown keys are dropped), `INSERT ... ON CONFLICT DO NOTHING`, so a re-push is accepted again and changes nothing (the first copy of an id wins). An id that already belongs to another account is rejected `id_conflict`.
- Per-event rejections (the rest of the batch still goes through): `invalid_event: <field>`, `created_in_future` (more than 1 day ahead), `created_too_old` (before 2025), `updated_in_future` (prefs), `bad_local_day` (a session whose `localDay` is more than 2 days from the UTC date of `createdAt`), `event_too_large` (the stored JSON over 64 KB for a session, 2 KB for prefs, 512 KB for a baseline), `too_many_sessions` (40 per local day, stored plus earlier in the batch; duplicates never count), `quota_exceeded` (100,000 events or 40 MB stored per user, more than 3 baselines per user ever, more than 100 prefs events per user per UTC day), `id_conflict`.
- **Deferred, not rejected.** Three limits pass with time: 300 new events and 1 MB of new payload per user per UTC day, and the database being over 400 MB. An event that only hits one of these is in neither `accepted` nor `rejected`: the app (`syncNow`) marks only the ids it is told about, so the event stays unsynced on the device and is sent again on the next sync (next UTC day for the budget). `rejected` is final for the app (it marks the event synced and never sends it again), which is why these are not rejected. A duplicate of a stored event is always accepted, whatever the limits. Checks that no later day can fix (per-user storage, baselines, prefs per day, sessions per local day) come first, so a deferred event is never one that could never be stored.
- Pull: this user's events with `seq > cursor` in seq order, at most 500 events and about 2 MB per page, never including the ids pushed in the same request and, once the device has a cursor, never the events this device pushed earlier (`events.device_id` = the request's `deviceId`, stored on insert; rows from before migration 0004 have NULL and are always sent; the filter is in SQL, so skipped events do not count against the page). `cursor` is the last returned seq while `hasMore`, and at the end of the log the newest seq of the user's log as read, so skipped events at the tail are not scanned again (never lower than the input cursor). A null cursor (fresh install, or a reset that kept the device id) sends everything, the device's own events included. `deviceId` must therefore be unique per install and cleared together with the local log; the merge on the device is a set union by id either way.
- Account prefs are not stored a second time: a device merges the pulled `prefs` events with core's `mergePrefs` (last writer wins per field). The `account_prefs` table is unused for now.
- `user_stats` is updated only when a push inserted something (or `clientStats` changed): **It holds what friends see, and only sessions that count feed it (audit B7, decision D6):** every stored event gets `received_at` (the server clock) and `counted` (migration `0009_event_received.sql`), and a session has `counted = 1` only if the UTC date it was received on is at most `FRIEND_COUNT_GRACE_DAYS` (3, `src/sync/limits.ts`) after its `localDay`. It is decided once, at first receipt (`src/sync/counting.ts`); a re-push of a stored event never changes it. An uncounted session is stored in full, is accepted, counts for the per-day session cap and the quotas, and comes back on the learner's own pulls exactly as sent (the pull never looks at `counted`), so an offline phone loses nothing; it is only left out of `total_xp`, the streak, `last_active_day`, the week, `week_days_mask`, `activity_mask` and `recent_days` described here, which are also the `stats` in the learner's own sync answer (the app does not draw its own progress from them). Rows stored before 0009 have `counted = 1` and `received_at` NULL: they cannot have been back-dated by more than the 2 days `screen.ts` allows, but fakes already stored stay counted. The streak and chart queries read `counted = 1` rows from the covering index `idx_events_user_counted_day_xp (user_id, counted, local_day, xp)`, which replaced `idx_events_user_day_xp`, so uncounted rows are never scanned and a write costs the same rows. `total_xp` is incremented in SQL by the XP of the newly inserted sessions that count (a reconcile sums the `counted = 1` rows); streak, `last_active_day` and `week_xp` are recomputed from the log (the newest 400 active days). `weekStart` is the Sunday of the week of `last_active_day` (Israeli weeks), so a reader that sees a `weekStart` older than the current Sunday shows the week as 0, and `streak_current` is the run that ends on `last_active_day` (show 0 when that is before yesterday). `week_days_mask` (bit i = a session on day i of that same week, Sunday = 0) is derived from the same query as the week's XP, so it costs no extra read and starts over by itself when a session opens a new week; a session from an earlier week sets no bit. `clientStats` (learned items, strengthened this week, current step, and the optional `completedLessons` that friends turn into a level; an older client that leaves it out keeps the stored value) are stored as given and are display-only. Baseline events are stored and synced but do not feed the server stats yet. `activity_mask` (migration 0006) is the same idea over 30 days: bit i is a session on the day i days before `last_active_day` (bit 0 is that day), recomputed from the same active-days query on every push that stores a session (so a late session of an older day sets its own bit, and a newer `last_active_day` slides the window), at no extra read or row; migration 0006 also fills it once for learners who already had sessions. The summary turns it into `activity30` (days). `recent_days` (migration 0007, ADR 0010) is the friend day chart: a JSON text `[{"d":"2026-10-09","xp":35,"n":3},...]` with the days that have a session among the 7 that end on `last_active_day`, oldest first, with each day's XP and session count (every kind of session). It comes from the same narrow range scan as `week_xp` (the query only adds `count(*)` to its `GROUP BY local_day`, so no extra statement or read), is recomputed from the log on every push that stores a session, so a late session of an older day updates its own entry and a newer `last_active_day` slides the window, and rides on the same stats upsert (no extra row written). NULL means not computed yet (a learner who has not pushed a session since migration 0007): the summary then has no `recentDays`. The quota counters (`event_count`, `event_bytes`, `ins_day`, `ins_count`, `ins_prefs`, `ins_bytes`, `baseline_count`, migrations 0005 and 0006) are columns of the same row and are incremented in the same upsert, in SQL; `ins_count`, `ins_prefs` and `ins_bytes` are read as 0 when `ins_day` is not today (UTC), so the day rolls over without a job. They are written after the event inserts, in the stats upsert, not in the insert batch: a failure between the two (a D1 error) leaves events stored and uncounted, as it already did for `event_count` and `event_bytes`.

### Limits and abuse

- Rate limit: 10 requests/minute per IP on `/auth/google`, 30 on `/auth/refresh`, 60 per signed-in user on everything else, and tighter budgets on the routes that can be used to probe or write in bulk (sync 10 a minute per user, search 20 a minute, invite lookups 30 a minute, reports 5 per 24 hours (also in the database), invite page 60 a minute per IP). A sync answers 429 `rate_limited` with `Retry-After` before it reads the body. The app (`syncNow` can run up to 20 rounds of 50 events for a big backlog, so it can reach 10 in a minute) treats that as pacing, not as a failure: the run stops at the first 429, `syncStatus` goes back to `idle`, and one continuation is scheduled after the `Retry-After` (clamped to 1 s to 10 min, a minute when the header is missing) that carries on with what is still unsynced; other triggers do nothing in the meantime. It is an in-memory sliding window **per isolate**, so best effort only (several isolates multiply it, a recycled isolate forgets it); it blunts a noisy client, it is not a security boundary.
- Database growth (F1, F2; `src/sync/limits.ts`, `src/sync/plan.ts`). `events` is the only table that grows without a natural bound and a Workers Free D1 database holds 500 MB in all, so:

  | Limit | Value | On breach |
  |---|---|---|
  | one event, stored JSON | session 64 KB, prefs 2 KB, baseline 512 KB | rejected `event_too_large` |
  | stored per user, in all | 100,000 events and 40 MB | rejected `quota_exceeded` |
  | baseline events per user, ever | 3 | rejected `quota_exceeded` |
  | prefs events per user per UTC day | 100 | rejected `quota_exceeded` |
  | new events per user per UTC day (all types) | 300 | deferred |
  | new payload bytes per user per UTC day (all types) | 1 MB | deferred |
  | database size | 400 MB | no new events for anyone: deferred |

  What that means in practice (measured): a finished session is about 2 KB with 15 reviews and 4 KB with 30. A card in a baseline is about 230 bytes, so a baseline holds about 2,300 cards (the lexicon has 703 items on 2026-10-15). A prefs event is under 300 bytes (the cap is a backstop), a session with the most reviews the schema allows (300) is about 38 KB.

  **Why the lifetime cap is high and the daily budgets are the real limit.** A rejected event is final for the app (it marks the event synced and never sends it again), so a lifetime cap that a real learner can reach means that learner silently stops syncing for good. The cap used to be 10,000 events and 4 MB, about a year of daily use; it is now 100,000 events and 40 MB (decades: 40 MB is 10,000 to 20,000 sessions) and only has to stop pathological growth. What bounds abuse is what an account can add per day, 300 events and 1 MB (about 250 sessions of 4 KB, far above honest use: 40 sessions per local day is already capped and one session is one event), which are **deferred**, not rejected, so nothing is lost on the device, together with the 400 MB global guard below: 100 accounts at the daily budget add at most 100 MB a day and are stopped by the guard long before the 500 MB database is full. The daily budgets exist for an account that spreads back-dated events over many days; a learner whose device syncs a long history for the first time (3,000 sessions of 4 KB, 12 MB) simply takes about 12 days, and `test/syncLimits.test.ts` pushes exactly that.

  The size guard reads D1's `meta.size_after`, which every D1 batch returns, in `src/db/client.ts` (the binding is wrapped, Drizzle's `batch` is observed, nothing else changes): the last value this isolate saw is kept in memory, the sync route starts with a batch, so its decision uses the size as of its own first read, and there is no query of its own. An isolate that has not run a batch yet has no value and does not block. Reads, pulls, sign-in, friends and profile writes are never blocked by it.
- Bodies: 16 KB on auth and profile routes, 1 MB on sync, 8 KB on client error reports, about 550 KB on problem reports (4 KB of report fields plus a 400 KB screenshot in base64; the header and the stream are both checked).
- Nothing from a token, an email, a name or a request body is logged or put in an error message. The only log lines are the error handler's (request id, method, route pattern, status, error class), the sweeps' counts, a failed screenshot write (`problem_report_screenshot_failed` with the error class only) and the client error reports below (Cloudflare's automatic invocation logs are switched off, see "Monitoring").

### D1 cost (rows read / written, index entries included; measured with the local emulator)

| Request | Read | Written | D1 calls |
|---|---|---|---|
| any authenticated request (the gate) | 1 | 0 | 1 |
| sync with nothing to send, cursor current | ~6 (one of them the newest-seq read) | 0 | 2 |
| sync pulling n events | ~5 + 5n (2 per event, 3 for the byte-budget running total) | 0 | 2 |
| sync skipping n of the device's own events (once, then the cursor moves past them) | + ~n | 0 | 2 |
| sync pushing 1 session, 60 active days of history | ~140 (about 2 per active day) | 6 (event 5, stats 1: the quota counters ride on this upsert) | 6 |
| sync pushing k sessions | as above | 5k + 1 | 6 |
| sync pushing 1 prefs event | ~6 | 6 (event 5, stats 1) | 4 |
| sync refused by the sync rate limit (429) or deferred by a budget | 1 (the gate) / as a no-op sync | 0 | 1 / 2 |
| sign-in (new / existing user) | 2 / 8 | 10 / 6 | 2 |
| refresh | ~4 | 3 | 2 |
| `GET /v1/following`, 50 friends + 3 requests + 20 followers | ~180 (3 per friend, 1 per follower counted, 2 per request) | 0 | 2 |
| `GET /v1/following`, 50 friends who all follow back (and 50 followers) | ~250 (as above, plus about 1 per friend for `mutual`) | 0 | 2 |
| `GET /v1/following`, 200 friends + over 1000 followers | ~1,600 (the count stops at 1000) | 0 | 2 |
| `GET /v1/followers`, 50 followers | ~100 | 0 | 2 |
| `GET /v1/users/search`, 400 handles share the 5+ character prefix / a 3 or 4 character probe | 11 (one per result, at most 10) / 1 | 0 | 2 |
| `GET /v1/users/:id/summary`, `GET /v1/invites/:code` | ~4 / ~3 | 0 | 2 |
| send a nudge (`POST /v1/nudges`) | 4 (the gate; the target with both follow rows, blocks and stats in one join; the sender's count of the day) | 4 (the row, its text primary key entry and two indexes) | 4 |
| `GET /v1/nudges`, 1 unseen | 3 (the gate, then about 1 per nudge: the index entry; the sender's user row) | 0 | 2 |
| `POST /v1/problem-reports` (stored) | ~3 (the gate; the user's last-24-hours count: an index range of at most 30 entries; estimated, not measured) | 4 (the row, its primary key entry and two indexes) | 2 |
| ... with a screenshot (stored) | + ~2 to ~100 (the report row, then the user's screenshot counts: index ranges of at most 25 and 300 entries; estimated) | + 3 (the row, its primary key entry and one index) and the image's bytes in storage | 3 |
| follow (new / repeat), accept an invite | ~7 / ~15, ~8 | 2 / 0, 2 | 2 / 3, 3 |
| unfollow, block, block of an id that is not an account, unblock | ~2, ~7, ~7, ~2 | 1, 2, 0, 1 | 2, 2, 3, 2 |
| create the invite code (new / existing), `GET /i/:code` | 2 / ≤5, 2 | 2 / 0, 0 | 3 / 2, 1 |
| `DELETE /v1/invites` (a code / none) | 2 / 2 | 1 / 0 | 2 |
| report (stored), `PATCH /v1/me` with a handle | 6, 3 | 3, 3 | 2 |
| report refused at the 24 hour limit | 14 (the gate, and the reporter's last 5 reports counted twice) | 0 | 3 |

The friends reads are index-only seeks (the link tables are `WITHOUT ROWID`), the Friends list is sorted in code, and a block is checked with two separate `NOT EXISTS`: `test/friendsMigration.test.ts` asserts the query plans (no table scans, no sort step) and `test/friendsCost.test.ts` asserts the row counts above. D1 bills a sort step and the one-`NOT EXISTS`-with-`OR` plan at an extra row per person, which is why neither is used.

So the free tier's 100,000 rows written per day is about 16,000 finished sessions, and the plan's "10 rows written per user per day" is closer to 30 (5 sessions x 6).

## Local development

```bash
pnpm install
pnpm --filter @app/api dev                  # wrangler dev on http://localhost:8787
pnpm --filter @app/api db:migrate:local     # create the local D1 tables (needed for routes that use the DB)
curl localhost:8787/v1/health
```

Local secrets go in `backend/api/.dev.vars` (git-ignored), for example `JWT_SECRET=` followed by at least 32 random characters (the Worker answers 503 `auth_not_configured` with a shorter secret). Sign-in also needs `GOOGLE_CLIENT_IDS` (set it in `.dev.vars` too to try it locally).

## Tests and typecheck

```bash
pnpm --filter @app/api test         # vitest inside workerd (Miniflare), local D1, no network
pnpm --filter @app/api typecheck
```

The tests read `wrangler.jsonc` and apply `migrations/` to a local D1 in `test/setup.ts`; the static assets come from `dist-public`, assembled in fixture mode by the `test` script (see "Static assets"). The pool bundles an older workerd than `wrangler deploy`, so `vitest.config.ts` pins an older `compatibilityDate` for tests only.

## Static assets: the web app and content packs

The Worker's `assets.directory` is `./dist-public`, a **build artefact** (git-ignored) that `scripts/assemble-public.mjs` assembles from three places:

| In `dist-public/` | Comes from | How it is built |
|---|---|---|
| `/` (`index.html`, `learn.html`, `/_expo/static/*`, `/assets/*`, `manifest.webmanifest`, `icons/*`) | `apps/mobile/dist-web/` | `EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web` |
| `/content/manifest.json`, `/content/units/uNN.<hash>.json`, `/content/audio/uNN.<hash>.bin`, `/content/lexicon.<hash>.json` | `generated/packs/` | `pnpm build-content` |
| `_headers` | generated by the script | (security headers and cache rules, below) |

If `dist-web/` is missing the script warns and serves `public-placeholder/index.html` instead; if `generated/packs/manifest.json` is missing it stops and tells you to run `pnpm build-content`. The script also refuses to publish a pack file that has no content hash in its name, because those are served as immutable.

```bash
pnpm build-content
EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web
pnpm --filter @app/api assemble       # -> backend/api/dist-public
pnpm --filter @app/api dev            # runs assemble first, then wrangler dev on http://localhost:8787
```

`dev` and `deploy` run `assemble` first, so after `export:web` or `build-content` just restart them. `test` runs `assemble --fixture` (the placeholder page plus a tiny set of fixture packs in `scripts/fixtures/packs`, nothing from the build), so the tests do not depend on what was built before and need no Expo export. Run tests with `pnpm test`, not bare `vitest`, so the assets dir exists.

What is served where (`wrangler.jsonc` keeps `not_found_handling: "single-page-application"` and `run_worker_first: ["/v1/*", "/i/*", "/account/*"]`):

- `/v1/*` (and later `/i/*`, `/account/*`): the Worker code, never an asset and never the SPA fallback.
- `/content/*`: packs, exact files only. A missing pack is the SPA fallback page, so clients must check the status and the hash, not just "got a response".
- Everything else: a file from the web export, and for any other path (a deep link such as `/lesson/u01.l1`) the web app's `index.html`, which routes on the client. The exported route files all have the same bytes (the app renders on the client).

Cache rules (`_headers`; the rules do not overlap, because values of one header from several matching rules are joined):

| URL | `Cache-Control` |
|---|---|
| `/content/units/*`, `/content/audio/*`, `/content/lexicon.*` (hashed names) | `public, max-age=31536000, immutable` |
| `/_expo/static/*`, `/assets/*` (Metro hashes every file name) | `public, max-age=31536000, immutable` |
| `/content/manifest.json` | `public, max-age=300` |
| `/`, `/index.html` and every exported page (`/learn`, `/learn.html`, ...) | `no-cache` |
| anything else (`manifest.webmanifest`, `icons/*`, `favicon.ico`, SPA fallback) | the asset layer's default, `public, max-age=0, must-revalidate` |

Security headers (`_headers`, one `/*` rule, sent with every static asset and sharing no header name with the cache rules, so nothing is joined): `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` and `Content-Security-Policy: frame-ancestors 'none'; base-uri 'none'; object-src 'none'`. The CSP has **no** `script-src`, `connect-src` or `default-src` on purpose: the Expo web export and Google Identity Services need a carefully built allowlist, which is a later step (a wrong one would break the app or sign-in).

Which responses get them: `_headers` is applied by Workers Static Assets to responses the asset layer serves (the web app, the packs, the SPA fallback, and whatever the Worker hands on with `env.ASSETS.fetch`). A response the Worker's own code makes does not pass through it. With `run_worker_first: ["/v1/*", "/i/*", "/account/*"]` those three prefixes go straight to the Worker, so `/i/<code>`, `/account/delete` and the API keep exactly the headers their code sets (the strict `default-src 'none'` CSPs and `Referrer-Policy: no-referrer` included) and nothing from `_headers` is added to or joined with them (`test/assets.test.ts` asserts it). This is read from the asset worker's source (`attachCustomHeaders` in `@cloudflare/workers-shared`, bundled in Miniflare) and shown by the tests, which run that same code; it has not been checked against a deployed Worker, so look at the response headers of `/` and `/i/<code>` after the first deploy.

`/assets/__node_modules/@expo-google-fonts/...` is requested with a literal `@`, which the asset layer answers with a 307 to the `%40` form (then 200, immutable). It costs one extra round trip per font on a cold cache and is harmless.

### The web app on iPhone

The web app is served from the Worker's own URL (`https://arabic-api.<account>.workers.dev/`, or a custom domain later), one origin with the API, so there is no CORS. On an iPhone, open that URL in Safari, tap Share, then **Add to Home Screen**: it installs as a standalone, full-screen app named "כיפכ". What makes that work lives in `apps/mobile`: `src/app/+html.tsx` (the root HTML of the export: `lang="he" dir="rtl"`, `viewport-fit=cover`, the `apple-mobile-web-app-*` meta tags, the touch icon and manifest links), `public/manifest.webmanifest` and `public/icons/` (Expo copies `public/` to the export root). The web app needs the network on first load; a service worker for full offline use is a later work package (W-03). It bundles the text of Sections 0–1 only and, at startup, fetches every later unit's pack from `/content/units/` (immutable, so the browser keeps each one until its content changes); a unit that cannot be fetched reads "soon" on the path until the next load.

## One-time setup (Ben)

1. Create a free Cloudflare account and log in: `pnpm --filter @app/api exec wrangler login`.
2. The database: `wrangler.jsonc` already names the owner's D1 database (`database_id`). To run your own copy, create one with `pnpm --filter @app/api exec wrangler d1 create arabic` and paste the printed `database_id` over that value.
3. Set the signing secret (never put it in the repo): `pnpm --filter @app/api exec wrangler secret put JWT_SECRET` and paste a long random value of at least 32 characters (for example the output of `openssl rand -base64 48`). Rotating it invalidates every access token at once; clients simply refresh and carry on (sessions and refresh tokens are not affected).
4. In `wrangler.jsonc` set `vars.GOOGLE_CLIENT_IDS` to the comma-separated Google OAuth client ids (Android, iOS, Web) and `vars.APP_ORIGIN` to the Worker's public origin. Neither is secret.
5. Deploy once by hand (below) to check it works. The first `wrangler deploy` prints the `*.workers.dev` URL.

## Android update channel

`GET /v1/app/android/latest` (the `AndroidRelease` descriptor of `@app/sync-protocol`, or 404 `no_release`),
`GET /v1/app/android/kifak-<version>.apk` (the APK, streamed from R2) and `GET /download` (a 302 to the newest APK) are
public: no sign-in, no D1 (`src/routes/appRelease.ts`). They read the R2 bucket `kifak-releases` (binding
`APP_RELEASES`), which `tools/phone-build/phone-build.ps1` fills after a build of `origin/main`. Create the bucket once,
before the first deploy that has the binding: `npx wrangler r2 bucket create kifak-releases` (R2's free tier: 10 GB
stored, downloads free; enabling R2 on the account may ask for a payment method).

## Deploy

```bash
pnpm build-content && EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web   # the web app and the packs
pnpm --filter @app/api db:migrate:remote    # wrangler d1 migrations apply arabic --remote
pnpm --filter @app/api run deploy           # assemble, then wrangler deploy (`run`: plain `pnpm deploy` is a pnpm built-in)
```

**Automatic deploy (Cloudflare Workers Builds).** GitHub Actions is off (open item E1), so the automatic deploy runs on Cloudflare: Workers Builds watches `main` and deploys every push, so a commit reaches `main` only after the local gate (`pnpm check` + `node --test tools/tts-eleven`) has passed. Set it up once in the Cloudflare dashboard: Workers & Pages, the `arabic-api` Worker (the `name` in `wrangler.jsonc`), Settings, Build, Connect, pick GitHub and `bentzisla/arabic-duolingo`, then:

| Field | Value |
|---|---|
| Git branch | `main` |
| Root directory | `backend/api` (the commands below work from any directory; a Retry build keeps the settings of the build it repeats, so test a change with a new push) |
| Build command | `cd "$(git rev-parse --show-toplevel)" && bash backend/api/scripts/cf-build.sh` |
| Deploy command | `cd "$(git rev-parse --show-toplevel)/backend/api" && npx wrangler d1 migrations apply arabic --remote && npx wrangler deploy` |
| Preview command | the default (`npx wrangler versions upload`) |
| Build variables | `NODE_VERSION` = `22`; `CLOUDFLARE_API_TOKEN` = a token with Workers Scripts edit and D1 edit (the token Workers Builds creates has no D1 permission, so the migrations step fails without it) |
| Non-production branch builds | off |

`scripts/cf-build.sh` installs, runs `pnpm build-content`, exports the web app and assembles `dist-public`; the deploy command applies the D1 migrations and deploys, so every deploy ships the API, the web app and the content packs together. A failed build shows in the dashboard (Deployments) and Cloudflare emails the account. The `deploy-api` job in `.github/workflows/ci.yml` does the same from GitHub Actions; it runs only by hand since 2026-10-27 and needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` and the variable `CF_DEPLOY` = `1`.

Migrations are append-only: add `migrations/0002_<name>.sql`, never edit one that has been applied remotely.

## Free tier

Workers: 100,000 requests/day, 5 cron triggers (one is used: the daily sweep of dead sessions, old nudges, stale follow requests, old problem reports and usage days over 180 days old, under "Security notes" and "Problem reports"). D1: 100,000 rows written and 5 million rows read per day, 5 GB. Static assets: unlimited requests. Since 2026-09-01 D1 queries fail once a daily free limit is exceeded; the app is offline-first, so sync simply retries later. One finished session costs one `events` row plus one `user_stats` upsert, which D1 bills as about 6 rows written because index entries count (see the cost table above); Workers Free also allows only 10 ms of CPU per request, and validating a maximal push of 200 sessions with 30 reviews each takes about 10 ms, so a client should send at most a few dozen events per request. `/v1/health` touches no binding. See ADR 0007 section 2 for the budget and the portability rule (Hono and Drizzle run on Node, Bun and Deno; no Cloudflare-only API outside `env.ts` and `db/client.ts`).

## Usage data

ADR 0029 §2–§5. The app sends `POST /v1/usage` at most once a day, from guests and signed-in learners alike, with no token: one `UsageBatch` (`packages/sync-protocol/src/usage.ts`) holding the finished local days of the device's usage log. Per day: the path lessons played (lesson id, played to the end or left and at which exercise, active seconds, first-try share), per exercise kind the timed first-try answers, their median seconds and how many were skipped with speaking or listening off, and the day's totals (lessons done, reviews, goal met). The schema is strict and every string is a closed pattern, so there is no field for an account, a name, a device id or free text.

What is stored (migration `0012_usage.sql`): one row per (`analytics_id`, `day`) in `usage_days`, with the two lists as JSON, the app version, the platform, the content schema version and `received_on`, the server's UTC date. No IP (it is only an in-memory limiter key), no user agent, no time of day, and no column that links a row to `users`. `analytics_id` is 32 random hex characters made on the device; it changes when the learner resets progress or turns the Settings switch off and on. The first batch of an (id, day) is kept and a later one is ignored; a day in the future or more than 9 days old is dropped. The answer is always 204.

Retention: the daily Cron Trigger (`src/usage/sweep.ts`) folds days older than 180 days into `usage_lesson_months` (month, lesson: plays, completions, timed completions, active seconds) and `usage_months` (month: active days, lessons done, reviews, goal days), neither of which has an analytics id, and deletes the rows, in one D1 batch. The per-kind numbers are not kept beyond the 180 days. Deleting an account does not touch these tables: nothing in them belongs to an account.

Limits, per isolate and in memory like the other limiters: 5 batches a minute per IP, 30 a minute in all, 5,000 per 24 hours in all (7 rows a batch at most, so a flood cannot spend the D1 write quota of the day). A real install sends one request a day.

Reading it: there is no read endpoint.

```bash
pnpm --filter @app/api usage                 # the last 180 days as Markdown: totals, a table per lesson, a table per exercise kind
pnpm --filter @app/api usage --days 30       # a shorter period (1 to 180)
pnpm --filter @app/api usage --json --local  # as JSON; --local reads the local D1
```

It prints the installs that sent data, lessons per active day, the share of days the goal was met, the median active time of a lesson, and per lesson: plays, the share played to the end, median minutes, median first-try share and the exercise index where it is left most often. ADR 0029 §5: docs/07 §7's hours and `LESSON_MINUTES` follow the measured median only from 20 installs; the report says so below that.

## Monitoring

No third-party crash or analytics service (ADR 0001 section 7, ADR 0007 section 7; the usage data above is our own, ADR 0029). Two things are watched, both on Cloudflare's free tier.

**Invocation logs are off.** `wrangler.jsonc` has `"observability": { "enabled": true, "logs": { "invocation_logs": false } }`. Cloudflare otherwise writes one automatic line per request with its full URL, and our URLs carry personal data (invite codes in `/i/<code>` and `/v1/invites/<code>`, user ids in `/v1/users/<id>/summary`). The key is `observability.logs.invocation_logs` (a boolean, "Set to false to disable invocation logs"; present in wrangler's `config-schema.json` and validated in wrangler 4.147.0's config checker). With it set, `logs.enabled` still follows the top-level `enabled`, so the Worker's own `console` lines (below) are kept. Check after the first deploy: Workers Logs should show no line per request, only the two kinds below.

**Errors.** `wrangler.jsonc` has `"observability": { "enabled": true, ... }`, so the Worker's console output lands in Workers Logs: Cloudflare dashboard, Workers & Pages, `arabic-api`, **Logs**. Free-tier Workers Logs keep a few days of events and take a limited number per day, which is why the app and the Worker both cap how much they send. Two kinds of line appear, each one JSON object:

- **Worker errors** (`src/http.ts`, an unexpected exception inside a request): `{"requestId", "method", "route", "status": 500, "error"}`. `route` is the registered pattern (`/v1/users/:userId/summary`), never the requested path, because paths can hold invite codes and user ids; no header, body, query, token, IP or exception text is logged. Search by `requestId` to match a line with the `X-Request-Id` header of a user's report.
- **App errors** (`POST /v1/client-errors`): `{"type": "client_error", "appVersion", "platform", "kind", "name", "message", "stack"?, "route"?, "at", "requestId"}`. `kind` is `render` (the Expo Router error boundary caught it), `init` (loading the saved progress failed), `unhandled` (an uncaught error: React Native's `ErrorUtils` on native, `window` `error` on web) or `promise` (an unhandled rejection, web only). Filter on `type = client_error` in the dashboard.

What a client error report contains, and why it holds no personal data: the app version, the platform, the kind, the error's name and message, the first 12 lines of its stack (at most 2,000 characters), the route with every id-like segment replaced by `:param` (and every segment after `/i/` or `/add/`), and the time. The schema (`ClientErrorReport` in `packages/sync-protocol`) is strict, so there is no field for a user id, device id, email, name, handle or token and an extra one is a 400. The free-text fields are scrubbed on the device and scrubbed again in the Worker with the same code: emails, `@handles` (`@` and 3 or more word characters become `@:handle`; `@scope/package` and the file of a `render@entry.js:1:2` frame stay), JWT-like tokens, bearer strings, any run of 24 or more base64/hex characters (which also covers UUIDs), runs of 6 or more digits, URL query strings, invite codes, home-directory names and every run of Hebrew or Arabic letters (replaced by `:text`, because a name or a typed answer is in those scripts and code is not) are removed (`scrubText`, `scrubStack` and `scrubRoute` in `packages/sync-protocol/src/clientError.ts`). This is a filter, not a guarantee: an error thrown by a library can still hold free text in another script (a Latin-script name inside a message, say) that no rule can recognise, so treat Workers Logs as sensitive and do not forward them. Stack frames keep their `:line:column`. The Worker does not read the `Authorization` header or the user agent and never logs the IP (`cf-connecting-ip` is only a rate limiter key, in memory), never touches D1, and logs exactly one line per accepted report. The app sends at most 5 per run (each distinct name and message once), once, with a 5 second timeout and no retry, only in a release build that has a backend, and a Worker isolate accepts at most 10 a minute per IP and 30 in all (429 beyond that, not logged). A stack from a release build has bytecode offsets, not source lines: to read one, keep the source map of the build it came from.

**Free-tier quota.** (Its schedule is off with the rest of GitHub Actions since 2026-10-27, open item E1.) `.github/workflows/quota.yml` runs `scripts/quota-check.mjs` every day at 20:40 UTC (and on demand: Actions, "Cloudflare quota", Run workflow), only when the repository variable `CF_DEPLOY` is `1`. It asks Cloudflare's GraphQL Analytics API for today's (UTC) Workers requests (`workersInvocationsAdaptive`) and D1 rows read and written (`d1AnalyticsAdaptiveGroups`) for the whole account, prints one line per metric with its share of the daily free limit (100,000 requests, 5,000,000 rows read, 100,000 rows written) and exits 1 when any is at or above 70% (`ALERT_THRESHOLD` in `scripts/quota.mjs`), or 2 when the check itself fails (missing secret, HTTP or GraphQL error, no account in the answer). A failed scheduled run makes GitHub email the repository owner: that email is the alert. The usage also goes to the run's summary page. The pure part, `evaluateUsage`, is tested with fixture JSON in `test/quota.test.ts`; run it by hand with `CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... node backend/api/scripts/quota-check.mjs`.

The workflow reuses the deploy job's secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The token needs **Account Analytics: Read** in addition to the Workers and D1 edit permissions that deploying needs; without it the job fails with exit 2 and "no account in the response". GitHub switches off scheduled workflows in a repository that has had no activity for 60 days; re-enable it in the Actions tab if the daily run stops.

## Security notes

Known limits of what is built, so nobody has to rediscover them. Each has an id from the security review (F-numbers).

- **Dead auth sessions are swept daily (F16).** A sign-in only cleans up the signing-in user's own sessions, so a user who never returns would keep expired and revoked rows for ever. A Cron Trigger (`triggers.crons` in `wrangler.jsonc`, `17 3 * * *` = 03:17 UTC every day) runs `scheduled()` in `src/index.ts`, which calls `sweepAuthSessions` (`src/auth/sweep.ts`): `DELETE FROM auth_sessions WHERE expires_at < now OR (revoked_at IS NOT NULL AND revoked_at < now - 30 days)`, with `now` the time the trigger was scheduled for. A session expiring at that very instant, or revoked exactly 30 days earlier, is kept. A revoked row stays 30 days on purpose: it is the evidence that a refresh token was replayed. The run logs one line, `{"type":"session_sweep","deleted":N}`; a failing run shows as a failed cron invocation in the Cloudflare dashboard and is retried the next day by doing the same work. Cost: a scan of `auth_sessions` (a few live rows per user, no index on `expires_at`) and, per deleted session, about 4 rows written (the row and its three index entries).
- **Nudges (ADR 0010).** A nudge is a row in `nudges` (`id`, `from_id`, `to_id`, `template`, `text` for `custom` only, `sender_day`, `created_at`, `seen_at`), sent only between two people who follow each other (both follows `active`, no block either way) and only while the recipient has not studied on the sender's `today`. Limits, all enforced by the Worker: one nudge per sender per recipient per `sender_day` (409 `already_nudged`), 20 per sender per `sender_day` (429 `nudge_limit`), on top of the 60-a-minute per-user rate limit of the gate. The checks read, then insert (the same shape as the other friends writes), so two simultaneous requests could both pass the one-per-day check; the cost of that is one extra message, so there is no extra locking. The recipient reads them with `GET /v1/nudges` (unseen only, newest 20) and marks them with `POST /v1/nudges/seen`; there is no reply, no thread and no history of seen ones. Every refusal that depends on the other person is the same 404, and a block hides the nudges already received from the blocked sender. The daily Cron Trigger also runs `sweepNudges` (`src/friends/sweepNudges.ts`): `DELETE FROM nudges WHERE created_at < now - 7 days` (seen or not; a nudge exactly 7 days old is kept), logging `{"type":"nudge_sweep","deleted":N}`. Custom text is cleaned like a display name (control and format characters removed) before it is stored.
- **A custom domain must not have third-party subdomains (F18).** The web sign-in callback (`POST /v1/auth/google/web-callback`) is protected by Google's double-submit check: the `g_csrf_token` cookie must equal the form field. A cookie can be planted for a whole domain from any sibling subdomain ("cookie tossing"), which would let that subdomain satisfy the check. The app is served from its own `*.workers.dev` hostname today, where there is no sibling of ours. Before a custom domain goes live, either make sure every subdomain of it is controlled by us, or make the callback also require `Sec-Fetch-Site: cross-site` and `Origin: https://accounts.google.com`.
- **A Google ID token signs in once; account deletion needs no second factor (F19, audit B11).** The Worker verifies the signature, issuer, audience, `azp` (when the token has one it must be one of the configured client ids; a token without it is accepted), expiry and `email_verified`. Then, before touching the account, it records the token (`src/auth/usedTokens.ts`, table `used_google_tokens`, migration `0010_used_google_tokens.sql`): the SHA-256 (hex) of the raw token string and the token's own `exp` (at most 2 hours ahead), never the token. A second use of the same string, even a valid one, is `401 invalid_token`, whichever of `/google` and `/google/web-callback` it comes to; two simultaneous uses race on the primary key and exactly one wins. Only a token that passed every other check is recorded, so a bad try burns nothing. Every sign-in first deletes up to 50 rows already past their `exp`, so the table holds about an hour of sign-ins (a handful of rows) and needs no cron; a sign-in costs two more rows written (the row and its index entry) and a few reads. A sign-in whose answer was lost needs a new token: the app asks Google again on every tap (`google.native.ts`, `AccountScreen.tsx`) and does not retry with the old one. **Not done:** a nonce bound to the sign-in request (it needs the client to send one; planned with the iOS work), so a token stolen before its first use can still be used once, and `DELETE /v1/me` needs only a valid access token (also one hour), not a fresh Google sign-in, so a stolen access token can delete the account. Both are accepted for v1: the tokens are short-lived, and the learner's own progress lives on the device, so a deleted account loses the synced copy and the friend links, not the lessons. Tighten with a nonce and a recent-sign-in requirement when accounts hold anything that cannot be rebuilt.
- **Friends' streak and XP are reported by the client (F5).** The Worker cannot see a lesson, so a session event is the client's word. What it enforces: at most 50 XP per session, 40 sessions per local day (2,000 XP a day at most), a `localDay` within 2 days of the event's `createdAt`, and the per-user event caps (100,000 events and 40 MB stored, 300 new events a day). Sessions back-dated as far as 2025-01-01 are still accepted and stored on purpose, so that the sessions of an old guest install can merge into an account and an offline phone loses nothing. Since migration 0009 (audit B7, decision D6) they do not feed what friends see unless the Worker received them within `FRIEND_COUNT_GRACE_DAYS` (3) of their `localDay` (see `user_stats` above), so a client cannot back-date sessions to fake a streak or an XP total. What a determined user can still do is claim the last 3 days once, and give themselves up to 40 sessions and 2,000 XP a day for today; nobody else's numbers move. A learner who plays as a guest and signs in later shows friends only the last days of that history, not the whole run. Friends see streaks and a week's dots, never an XP ranking (there is no XP field in any list), which keeps the incentive small.
