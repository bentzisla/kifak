# Audit: mobile data layer, account feature, storage feature (app-data)

Scope: `apps/mobile/src/data/**` (store slices, stores.ts, sync engine + syncRuntime, packs, reports queue, ProgressRepo
native/web, migrations, content access, voice), `apps/mobile/src/features/account/**`, `apps/mobile/src/features/storage/**`,
and the transport injection in `apps/mobile/src/app/_layout.tsx`. Read-only. Verified against code on `main` (c78e4bbb).

Test state: `npx vitest run src/data src/features/account src/features/storage` → 60 files, 1250 tests, all pass.

Cross-checked against `docs/open-items.md` and `docs/plans/2026-10-audit.md` (M1–M17, B1–B15, C4). Everything below is
NEW unless tagged KNOWN. M1 (web quota: memory wins) and M5 (useOnline on native) are fixed in the code and were not
re-raised; DATA-05 is a different, still-open part of the web-storage problem.

What held up well (checked, no finding): the SQLite migration runner (one `BEGIN IMMEDIATE`, idempotent v1/v3, downgrade
left alone); the engine's per-round atomic apply (cursor never moves without its events); the transport generation
guard + per-request `userId` check (F15); single-flight refresh with cross-tab `navigator.locks` and the 30 s server
grace window; store pointer written before the switch; claim-in-one-transaction; pack download verify (size + SHA-256)
and atomic manifest commit with `.tmp` recovery; report queue serialisation; zustand selectors (all return primitives
or stable refs; no `useShallow` needed today).

Severity counts: critical 0, high 0, medium 5, low 9, nit 5 (19 findings).

---

## DATA-01 Reset progress while a sync is in flight leaves a signed-in device permanently partial

- Severity: medium. Confidence: high.
- Location: `apps/mobile/src/data/store/progress.ts:260-268` (`resetProgress`), `apps/mobile/src/data/store/syncRuntime.ts:214-242`
  (`syncOnce`), `apps/mobile/src/data/sync/engine.ts:162-171` (apply transaction).
- Evidence: `resetProgress` calls `r.resetAll()` (events gone, NEW device id, cursor null) and re-sets the owner, but never
  calls `stopSyncing()` / waits for `whenSyncIdle()`, and does not bump the sync generation. A sync whose request is on the
  wire keeps the same `repo` object and generation, so `stillOurs()` stays true. When its answer lands, the engine's
  transaction appends only the pulled delta and runs `repo.setSyncState({ cursor: answer.cursor, ... })`, writing the
  server's head cursor into the freshly reset store. The next round/sync sends the new device id with that head cursor, so
  the server sends nothing older. `finish()` then rebuilds the caches from the tiny local log.
  Contrast: `detachAccount` / `accountDeleted` / `attachAccount` all `await stopSyncing()` first (`data/store/sync.ts:155-200`).
  The existing test (`accounts.test.ts:842-875`, "it comes back with the next sync") only covers the sequential case.
- Why it matters: the comment promises "a learner who is signed in stays the owner (the progress ... comes back with the
  next sync)". With a request in flight (a sync starts on foreground, after every session, on network-back, 30 s timeout),
  the device instead keeps a near-empty history forever: path, cards, XP and streak are wrong on that device, with no
  error shown. Only signing out and in again (renewDevice) repairs it. The server copy is intact.
- Best fix: two layers.
  1. In `resetProgress`: `await stopSyncing()` before `resetAll()`, then `startSyncing(owner)` and `syncNow('manual')` after
     (same pattern as detach). Effort S.
  2. Engine invariant (robust against any future caller): inside the apply transaction, re-read `getSyncState()` and abort
     the round (status `error`, nothing applied) when `deviceId` or `cursor` differ from the values the request was built
     from. Effort S. Trade-off: one extra read per round; none functionally.
  Add a test: start a sync with a fake transport that resolves late, reset, resolve, assert cursor null and a full pull next.
- NEW.

## DATA-02 "Sign out and remove from this device" can wipe unsynced progress without trying to send it

- Severity: medium. Confidence: high.
- Location: `apps/mobile/src/features/account/store.ts:213-229` (`signOut`), `apps/mobile/src/features/account/runtime.ts:74-76`
  (`flush` = `syncNow('sign-out')`), `apps/mobile/src/data/store/syncRuntime.ts:264`.
- Evidence: the flush calls `syncNow('sign-out')`. `syncNow` returns `undefined` at once when
  `reason !== 'retry' && reason !== 'manual' && Date.now() < runtime.blockedUntil` (a 429 pause, up to 10 min). The flush's
  report is never inspected: `signOut` races it against a 6 s deadline, then `detach({ removeLocal: true })` →
  `resetActiveStore()` → `resetAll()`. A run that stops at `maxRounds` (20 × 50 events) or at the 6 s deadline is also not
  re-checked. The modal's warning (`SignOutModal.tsx:59`) says what is left "is sent as the learner confirms, but that needs
  the network": a learner who is online and confirms reasonably believes it was sent.
- Why it matters: silent loss of sessions that never reached the account (the exact data this option promises to keep in
  the account). Most likely right after a big backlog push (that is when 429 happens).
- Best fix: treat `'sign-out'` like `'manual'` for the 429 gate (or let the flush wait the remaining `Retry-After` within
  the deadline); loop `syncNow` until `report.complete` or the deadline; afterwards `refreshUnsynced()` and, if anything is
  still unsynced, do NOT reset: keep the store, finish the sign-out as "keep", and tell the learner N sessions stayed on the
  device (or reopen the modal with the exact count). Effort S–M. Add tests for the 429 and maxRounds cases.
- NEW.

## DATA-03 Pulled events the client cannot parse are skipped and the cursor moves past them for good

- Severity: medium. Confidence: high (mechanism), medium (likelihood: needs a schema change in a future release).
- Location: `apps/mobile/src/data/sync/engine.ts:154-160` (skip) and `:170` (cursor), `apps/mobile/src/data/store/syncRuntime.ts:226-241`
  (`report.skipped` ignored); strict enums in `packages/sync-protocol/src/events.ts:17,36` (`MistakeType`, `SessionKind`),
  `:102` (`challenge`).
- Evidence: `SyncEventSchema.safeParse(item)` failures increment `report.skipped`; the round still stores
  `answer.cursor`. Objects strip unknown keys, but enum values are strict, so an event written by a NEWER app on another
  device (a new mistake type, a new session kind, a new prefs value) fails as a whole on an older app. The engine comment
  states the cursor deliberately moves on. Nothing records the skip or re-pulls after the app is updated. Separately, the
  parsed copy that IS stored has unknown fields stripped, so fields a newer device added (e.g. ADR 0018's `mistake`/`contrast`
  before this app knew them) are lost from this device's log even after it updates.
- Why it matters: the Worker is deployed before or with a release (open item I21 says exactly that), so during every
  rollout window older phones can permanently drop whole sessions (cards, completed steps, XP) from other devices. Silent,
  and it does not heal on app update.
- Best fix: (a) keep what cannot be parsed: store the raw payload (events table already stores JSON; add a `parse_failed`
  flag, or a kv list of raw skipped events) and re-validate on start when `appVersion` changed; (b) cheaper alternative:
  when `skipped > 0`, remember `{ appVersion }` in kv and, on the first start with a newer `appVersion`, reset the cursor to
  null (full re-pull; set union makes it safe; cost one full pull); (c) make non-essential enums lenient in the client
  parse (`mistake` dropped instead of failing the event). (b)+(c) is effort S; (a) effort M. Add a test with an unknown
  `mistake.type` and an unknown `sessionKind`.
- NEW.

## DATA-04 Server-rejected events vanish from the account silently but stay in this device's progress

- Severity: medium. Confidence: high (mechanism), medium (how often learners hit the caps).
- Location: `apps/mobile/src/data/sync/engine.ts:166-167`, `apps/mobile/src/data/sync/rejected.ts:1-44`; caps in
  `packages/sync-protocol/src/limits.ts:11` (`MAX_SESSIONS_PER_DAY = 40`) and `backend/api/src/sync/plan.ts:81-93`
  (`quota_exceeded`, `too_many_sessions`, `id_conflict`).
- Evidence: a rejected id is marked synced and its reason kept in kv `sync_rejected` (diagnostics only, capped at 100).
  The local caches already contain the session's effects (cards, XP, completed step) and the local log keeps the event, so
  rebuilds on this device keep it; the account and every other device never get it. Nothing in the UI reads
  `loadRejectedEvents`. Reachable: a binge day (lessons + practice reviews + review steps + a test-out, which writes one
  event per skipped lesson) can exceed 40 sessions on one local day.
- Why it matters: progress that looks saved is missing after a reinstall, on the web app or on a second phone (including
  completed lessons, so the path goes backwards there). No signal anywhere.
- Best fix: client: surface rejections in the sync card ("N sessions could not be saved to the account") and in the
  problem-report diagnostics; never mark a `too_many_sessions` rejection as final if the cap is per day (it can never
  succeed later, so at least tell the learner). Server (out of this scope, flag to backend agent): accept a
  completion-bearing session past the cap with its XP clamped to 0 instead of rejecting it, so anti-cheat still holds for
  XP but the path and cards sync. Effort S (client surfacing), M (server rule).
- NEW.

## DATA-05 Web: the whole progress store lives in 5 MB of localStorage; a full quota loses data silently

- Severity: medium. Confidence: high (mechanism), medium (timeline: years of daily use, sooner with other `account.`/friends keys).
- Location: `apps/mobile/src/data/repo.web.ts:53-61` (`store`), `:68-92` (`storeAll`), `:95-101` (`read`), `:248-265`
  (events as one JSON array rewritten on every append).
- Evidence: the event log, cards, lessons, XP log and kv are each one JSON value under `arabic.*`, sharing the origin's
  quota with `account.*` tokens, the friends cache and the report queue. Every append re-serialises the whole log. On a
  quota error the write goes to the in-memory map (M1's fix: memory wins), which keeps the session working but is gone on
  reload. There is no flag, no warning and no surfacing anywhere (grep: nothing outside `repo.web.ts` mentions quota). For a
  signed-in learner it is worse than "not saved": events pushed and acknowledged while memory-only are lost locally after a
  reload, and the server never sends a device its own events back (same device id), so that device never recovers them. A
  token write failing for the same reason leaves the rotated refresh token only in memory; after a reload the old one is
  presented → `refresh_reused` → session revoked.
- Why it matters: the web app is the stand-in for iPhone users (ADR 0007). A guest on web who studies daily will
  eventually lose new progress on every reload without being told.
- Best fix: move the web ProgressRepo to IndexedDB (already used for voice recordings in `data/voice/files.web.ts`), one
  object store per table, keeping the `transaction` semantics with an IDB transaction. Effort L. Interim, effort S: set a
  `storageDegraded` flag when `store`/`storeAll` falls back to memory, show a banner ("progress on this browser is not
  being saved; sign in to keep it"), and on the next successful start with that flag, renew the device id so the server
  re-sends the device's own events. Tag: NEW (M1 fixed the precedence part only).

## DATA-06 Every session finish and every sync re-reads and re-parses the whole event log

- Severity: low. Confidence: high.
- Location: `apps/mobile/src/data/store/load.ts:86-98` (`loadNumbers` → `loadDerivedSignals`), `apps/mobile/src/data/store/signals.ts:104-108`,
  `apps/mobile/src/data/persist.ts:528-530` (`loadSectionRefreshes`), `apps/mobile/src/data/sync/clientStats.ts:231-238`
  (before every sync), `apps/mobile/src/data/store/sync.ts:150-153` (`refreshUnsynced` lists to count),
  `apps/mobile/src/data/sync/rebuild.ts:90-161` (full replay after any pull); web `read()` JSON-parses the whole blob on every
  call with no cache (`repo.web.ts:95-101`).
- Evidence: each `recordLessonResult` runs `loadNumbers` (all session+baseline events + all cards) and the sync that follows
  lists all session events again for client stats; a pull replays every review of every item.
- Why it matters: cost grows linearly with history (a year of daily use is thousands of sessions); on low-end Android this
  becomes noticeable jank on the lesson-complete screen and during sync; on web it multiplies with DATA-05.
- Best fix: derive signals/section refreshes incrementally (fold the new event into the in-memory result after a write;
  full derive only at load and after a pull), add `countEvents({ unsyncedOnly })`, cache the parsed web log keyed by the raw
  string. Effort M.
- NEW.

## DATA-07 Migration backups are never deleted, never restorable, and outlive "remove from this device"

- Severity: low. Confidence: high.
- Location: `apps/mobile/src/data/repo.native.ts:103-121`; `backupDatabaseName` in `apps/mobile/src/data/db/migrations.ts:155-157`.
- Evidence: every migration of a store with data writes `arabic[.<key>].backup-v<N>.db`, a full copy. Nothing in the app
  reads, restores or deletes these files (grep "backup": only these call sites). `resetAll`, sign-out with `removeLocal` and
  account deletion with `removeLocal` clear the live DB only.
- Why it matters: storage grows with every schema bump; personal progress (and an account owner id in `kv`) survives a
  "remove from this device" the learner chose for privacy. A "safety net" with no restore path is dead weight.
- Best fix: on the first successful start after a migration (or one app version later), delete older backups; delete a
  store's backups in the `removeLocal` paths; optionally document a manual restore. Consider `PRAGMA secure_delete` or a
  `VACUUM` after `resetAll` on removeLocal. Effort S.
- NEW.

## DATA-08 Web: two tabs run two stores' worth of state and two sync runtimes over one localStorage

- Severity: low. Confidence: medium.
- Location: `apps/mobile/src/data/repo.web.ts` (no change notification), `apps/mobile/src/data/store/*` (in-memory state per
  tab); no `storage`/`BroadcastChannel` listener anywhere in `src/`.
- Evidence: each tab holds its own zustand state; writes such as `savePrefs(prefs)` and `setStreak(streak)` write whole
  values computed from that tab's memory (`prefs.ts:52-68`, `progress.ts:179`), so a stale tab overwrites the other tab's
  settings and streak. A sign-out with removeLocal or a reset in tab A clears `arabic.*`, while tab B keeps its in-memory
  owner/user and keeps writing (and syncing) into the emptied store. Only the token refresh is coordinated
  (`runtime.ts:43-53`).
- Why it matters: confusing state and small lost updates for anyone who keeps two tabs open; rare cross-account mix-ups.
- Best fix: listen to the `storage` event for `arabic.*` / `device.active_store` / `account.auth.tokens` and re-run
  `loadStoreState` (and account `init`) in the passive tab; or hold a `navigator.locks` "app-active" lock and show "open in
  another tab" in the second. Effort M.
- NEW.

## DATA-09 A refresh whose answer is lost (or not persisted) ends the session after 30 s

- Severity: low. Confidence: medium.
- Location: `apps/mobile/src/features/account/api.ts:122-135` (`saveTokens` gives up after one retry), `:261-280` (refresh).
- Evidence: the server rotates the refresh token on every use and treats the previous one as theft after
  `REFRESH_GRACE_MS = 30_000` (`backend/api/src/routes/auth.ts:26,283-292`). If the refresh response is lost (timeout at 15 s
  after the server answered, flaky mobile data) the client keeps the old token and retries only on the next trigger, often
  minutes later → `refresh_reused` → `onSessionLost('expired')`. Likewise if `saveTokens` fails twice the new tokens live only
  in memory and a restart presents the old refresh token.
- Why it matters: avoidable "your sign-in expired" for learners on poor connections.
- Best fix: on a network/timeout failure of `/v1/auth/refresh`, retry once immediately (inside the grace window) before
  giving up; if persisting the rotated tokens fails, retry the write on the next request and keep a "dirty" flag. Effort S.
- NEW (B5 added the server-side grace window; the client never uses it deliberately).

## DATA-10 A failed `attach` is swallowed: "signed in" with no sync, possibly on another account's store

- Severity: low. Confidence: high (mechanism), low (frequency: needs a store that cannot be opened or claimed).
- Location: `apps/mobile/src/features/account/store.ts:129-136` (`dataCall` logs and continues), `:196-201`, `:174-180`;
  `apps/mobile/src/data/store/sync.ts:155-174` (`attachAccount`: `stopSyncing()` happens before the switch that can throw).
- Evidence: if `switchTo(target)` or `claimStore` throws, the account store still sets `status: 'signed-in'`; the sync
  runtime was already stopped and never restarted. When the throw was in the switch, the active store is still the
  previous account's, so the learner sees and extends someone else's progress (pushed to that account at its next sign-in).
- Why it matters: silent no-sync and possible cross-account mixing in a corner case.
- Best fix: have `attach` failures set an account state the UI shows ("could not link this device's progress, retry"), and
  retry on the next start; when the switch fails, do not leave the previous owner's store active as if it were the new
  account's. Effort S.
- NEW.

## DATA-11 Storage screen alert shows raw gendered markup

- Severity: low. Confidence: high.
- Location: `apps/mobile/src/features/storage/StorageScreen.tsx:56`.
- Evidence: `Alert.alert('אי אפשר להוריד כרגע', ... : 'ההורדה לא התחילה. {נסה|נסי} שוב בעוד רגע.')`. `Alert.alert` takes a plain
  string; nothing resolves `{m|f}` there, so the braces and both forms are shown.
- Why it matters: visible copy bug (ADR 0005 gendered Hebrew), the only such case in scope.
- Best fix: resolve with the learner's gender (`heG`/`g(text, prefs.addressGender)`, as the account screen does). Effort S.
- NEW.

## DATA-12 Transactions are not isolated from writes made outside them

- Severity: low. Confidence: medium (mechanism verified; real-world trigger needs a non-repo await inside a transaction).
- Location: `apps/mobile/src/data/db/transaction.ts:60-84`, `apps/mobile/src/data/repo.native.ts:135-138` (`atomically` joins
  any open transaction), `apps/mobile/src/data/repo.web.ts:103-107` (any write lands in the open `pending` buffer).
- Evidence: on native, BEGIN IMMEDIATE stays open across `await fn()`; any repo write from another async flow in that window
  joins the transaction (and is rolled back with it). On web, any write while `pending` is set is buffered into the other
  flow's transaction. Today every `fn` awaits only synchronous-in-disguise repo calls, so the window is microtask-only and
  no UI event can interleave; one future `await` of a file/network call inside a transaction makes it real.
- Why it matters: latent data-loss trap for future code (voice, packs, kv writes are outside transactions).
- Best fix: document the invariant on `ProgressRepo.transaction` ("fn must not await anything but repo calls") and add a dev
  assertion (e.g. a flag set by the runner; non-transaction write paths warn when called while another flow's transaction
  is open). Effort S.
- NEW.

## DATA-13 Missing tests for the race and failure paths above

- Severity: low. Confidence: high.
- Location: `apps/mobile/src/data/store/accounts.test.ts`, `apps/mobile/src/data/sync/engine.test.ts`,
  `apps/mobile/src/features/account/store.test.ts`.
- Evidence: no test covers: reset while a request is in flight (DATA-01); the removeLocal flush under a 429 pause or a
  backlog over `maxRounds` (DATA-02); a pulled event with an unknown enum value and what happens after an app update
  (DATA-03; `engine.test.ts:409` only asserts the skip count); rejected events reaching the UI (DATA-04); a response applied
  after the device id changed; web storage degraded across a reload (DATA-05).
- Best fix: add these as the fixes land. Effort S each.
- NEW.

## DATA-14 Signed out ("keep") is presented as guest, but the store still belongs to the account

- Severity: low. Confidence: high.
- Location: `apps/mobile/src/data/store/sync.ts:30-37` (doc), `:176-183`; copy in `features/account/copy.ts` (`signOut.keepNote`).
- Evidence: after sign-out with "keep", `account_owner` stays U and every later session is written into U's store and
  pushed to U at U's next sign-in. If someone else uses the phone "as a guest" after U signed out, their play is merged into
  U's account. The behaviour is deliberate in code; whether the copy says so is the question.
- Why it matters: data integrity of shared devices; a learner cannot start a truly separate guest without removing local data.
- Best fix: say it in the keep option's note ("what you do here is added to your account when you sign in again"), or offer
  "keep for the account, start a new guest" by switching to an empty guest store. Effort S (copy) / M (new store).
- NEW (product decision for Ben).

## DATA-15 `appendXp` writes the unclamped XP while the event carries the clamped one

- Severity: nit. Confidence: high.
- Location: `apps/mobile/src/data/persist.ts:274` and `:442`; clamp in `apps/mobile/src/data/events.ts:39-41`.
- Evidence: `eventXp` clamps to `MAX_XP_PER_SESSION` (50) for the event; the cache gets `xp` as computed. Unreachable today
  (max ~22), but a future XP rule over 50 makes the cache disagree with the log until a pull-triggered rebuild.
- Best fix: append `event.xp` (build the event first, or clamp once). Effort S.
- NEW.

## DATA-16 Base URLs accept plain http

- Severity: nit. Confidence: high.
- Location: `apps/mobile/src/features/account/config.ts:444-455`, `apps/mobile/src/data/packs/manifest.ts:278-282`.
- Evidence: both normalisers accept `http:`. A misconfigured build would send tokens in clear and fetch the pack manifest
  (the only source of the pack hashes) without TLS, so the SHA-256 check would protect nothing.
- Best fix: require `https:` except for `localhost`/`10.0.2.2` dev hosts. Effort S.
- NEW.

## DATA-17 Stored prefs are not validated on load

- Severity: nit. Confidence: high.
- Location: `apps/mobile/src/data/repo.web.ts:170-173`, `apps/mobile/src/data/repo.native.ts:148,156-157`.
- Evidence: web spreads whatever JSON is stored over the defaults (only `challenge` is checked); native casts
  `dailyGoalMinutes` and passes `reminderTime` through. A corrupt or hand-edited value reaches goal math and the reminder
  scheduler.
- Best fix: one `sanitizePrefs` shared by both repos (enum/regex checks, default on mismatch). Effort S.
- NEW.

## DATA-18 Root layout selector calls a native API on every store update

- Severity: nit. Confidence: medium.
- Location: `apps/mobile/src/app/_layout.tsx:60`.
- Evidence: `useAppStore((s) => studiedToday(s, toLocalDay(new Date(), deviceTimeZone())))` runs `getCalendars()` (a native
  call) on every `set` of the app store.
- Best fix: compute the local day once per minute (the layout already has a minute timer) and pass it in. Effort S.
- NEW.

## DATA-19 `refreshUnsynced` parses every unsynced event to count them

- Severity: nit. Confidence: high.
- Location: `apps/mobile/src/data/store/sync.ts:150-153`, also `syncRuntime.ts:233`.
- Evidence: `listEvents({ unsyncedOnly: true })` then `.length`; after a long offline period this is the whole backlog
  parsed for a number. Called when the account screen and the sign-out modal open.
- Best fix: `countEvents({ unsyncedOnly })` in `ProgressRepo` (SQL `count(*)`, web filter count). Effort S.
- NEW.

---

## Improvement ideas

1. **One sync-state guard instead of many caller rules.** Make the engine refuse to apply an answer unless the store's
   `{deviceId, cursor}` is still what the request was built from (DATA-01). It turns every future "something reset the
   store mid-sync" into a harmless dropped round.
2. **IndexedDB for the web repo** (DATA-05, DATA-06, DATA-08): removes the quota cliff, makes appends O(1), and gives real
   transactions and a natural place for a cross-tab change signal.
3. **Make the account's own view of "what is saved" visible.** A small "saved to account" line per session (or in the sync
   card: unsynced, deferred, rejected counts) would have exposed DATA-02 and DATA-04 to learners and to Ben's own testing.
4. **Forward-compatible pulls** (DATA-03): keep raw payloads for anything the client does not understand and re-validate
   after an update; this also lets a newer app recover fields an older app stripped.
5. **Incremental derivations**: fold each written event into the in-memory signals, section refreshes and client stats
   instead of re-deriving from the full log; keep the full derive for load and after pulls.
6. **Housekeeping on start**: delete migration backups older than one version, orphaned account stores whose owner is gone
   and empty, and stale `.tmp` files; log sizes into the client-error diagnostics so storage growth is visible.
7. **A single place for "who may write to the active store right now"** (attach/detach/reset/sync all serialised through
   the same `serial()` queue in `data/store/sync.ts`): `resetProgress` should go through it too.
