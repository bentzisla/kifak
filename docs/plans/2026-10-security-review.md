# Security and privacy review (A-12), 2026-10-06

Status on 2026-10-15: **done and applied**; the findings are fixed or accepted (see the decision column). It stays as the record of why the limits exist. Where a number here differs from the code, the code wins: the per-user cap in F1 was later raised from 4 MB / 10k events to **100,000 events and 40 MB** (`backend/api/src/sync/limits.ts`, explained in `backend/api/README.md`).

Scope: the backend (`backend/api`), the sync protocol, friends, and the app's account, store and sync code at `ccr-b4b4f393-v9a57x` 301e731. Reviewer: T1. Method: code reading plus throwaway probe tests against the vitest-pool-workers setup (deleted afterwards).

**Result:** no authentication bypass, IDOR, SQL injection or cross-account data access was found. The real risks are free-tier exhaustion by one or a few accounts, and request URLs in the Workers invocation logs.

## Findings and decisions

| id | sev | Finding | Decision |
|---|---|---|---|
| F1 | high | Per-user quota 64 MB / 50k events, no per-event size cap, unlimited baseline/prefs events: ~8 accounts fill the 500 MB free D1 | Fix: per-event caps (session 64 KB, prefs 2 KB, baseline 512 KB), 4 MB / 10k events per user, ≤ 3 baselines, ≤ 100 prefs/day, global guard at 400 MB |
| F2 | medium | No per-user daily D1 budget: one account can spend the 100k writes/day for everyone | Fix: ≤ 300 new events per user per UTC day (counter on `user_stats`), 10 syncs/min per user; a Cloudflare WAF rate rule on `/v1/*` is recommended when deploying |
| F3 | low | Web app HTML has no frame/nosniff/referrer headers | Fix: `X-Frame-Options`, `nosniff`, `Referrer-Policy`, CSP `frame-ancestors/base-uri/object-src`; a full script CSP later |
| F4 | medium | `observability.enabled` keeps invocation logs (URLs with ids, invite codes, search text; coarse location) | Fix: `invocation_logs: false` |
| F5 | low | Streak/XP history can be back-dated to 2025 | Documented as self-reported. Not rejected: old guest progress must be able to merge into an account |
| F6 | low | Report limit is per isolate | Fix: enforced in SQL |
| F7 | low | Block and report endpoints reveal whether an account exists (and so a block) | Fix: uniform answers |
| F8 | low | Prefix search allows crawling searchable handles | Fix: exact match from 3 chars, prefix from 5, ≤ 10 results |
| F9 | low | New accounts are followable without approval, with the full Google name | Fix: default display name = Google given name; new accounts private (requests need approval), a follow through the user's own invite link stays instant |
| F10 | low | Invite codes cannot be rotated | Fix: `DELETE /v1/invites` (app button in the friends WP) |
| F11 | low | UUIDv7 user ids leak the sign-up time | Fix: v4 ids for new users |
| F12 | info | A foreign event id makes the client drop its own event | Later (needs same-device knowledge of the ids) |
| F13 | info | Display names of only invisible characters | Fix: strip format characters, require a letter or digit |
| F14 | info | Error reports may carry handles or Hebrew/Arabic free text | Fix: scrub `@handle` and Hebrew/Arabic runs |
| F15 | info | Narrow race between session loss and a new sign-in in the sync transport | Fix in the app (expected user id per request) |
| F16 | info | Expired sessions are only swept at the user's next sign-in | Fix: daily Cron Trigger |
| F17 | info | `/account/delete` is answered by the Worker, so the app's own screen of that name cannot be reloaded on web | Fix: rename the app route |
| F18 | info | Web sign-in CSRF relies on the cookie being settable only by our origin; safe on `workers.dev` | Note for a future custom domain |
| F19 | info | No ID-token replay check; deleting the account needs only an access token | Accepted, noted |

## Deletion completeness

`DELETE /v1/me` deletes the `users` row. D1 enforces foreign keys, and every table with user data cascades from it: `auth_sessions`, `events`, `account_prefs`, `user_stats`, `follows` (both sides), `blocks` (both sides), `invite_codes`, `reports` (reporter and target). Covered by tests. Outside D1: Time Travel backups (7 days Free, 30 days Paid), Workers Logs retention, the learner's choice to keep progress on the device, and the Google third-party grant (not revoked).

## Privacy facts for the policy (R-02)

- **Server (Cloudflare D1):** Google account id and email; display name (default: Google given name), optional handle, Google photo URL, privacy switches; hashed refresh tokens per device (≤ 20, 180 days from last use) with a device label; learning events (step, local day, XP, accuracy, per-item grades with time, latency, exercise kind and skill; one baseline snapshot; settings: name, address gender, Section 0 choice, daily goal, transliteration, speech check, challenge mode) with a random per-install device id; derived stats; follows, requests, blocks, the invite code, reports.
- **Logs (Workers Logs, ~3 days Free):** server error lines without personal data; app error reports without an account link (free text scrubbed).
- **Retention:** until the account is deleted; deletion is immediate in D1, backups and logs expire as above.
- **Visibility:** the user sees everything of their own. Anyone with the invite link: display name and handle. Any signed-in user: search by handle (if the user has one and is searchable) and the locked summary (name, handle). Approved followers: avatar, streak, last active day, active days this week, words strengthened this week, current unit and level; on the profile also the longest streak and total XP. Blocked users see nothing but the public invite page. Nobody else sees an email or Google id; no list ranks by XP.
- **Device:** tokens (secure storage on native, `localStorage` on web), a cached profile with the email, progress per account (kept after sign-out unless "remove from this device" is chosen).
- **Third parties:** Google (sign-in; avatars load from googleusercontent.com), Cloudflare (hosting, database, logs). No analytics, no ads.
