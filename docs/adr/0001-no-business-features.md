# ADR 0001 · No business features, accounts or usage limits in this stage

- Status: **accepted** (Ben, 2026-10-01). **Partly superseded by [ADR 0007](0007-accounts-backend-sync-friends.md)**: §2 (accounts), §4 (local-only progress), §5 (friends) and §6 (minimal backend) are replaced there; §1, §3 and §7 still hold.
- Amended by: [ADR 0007](0007-accounts-backend-sync-friends.md), [ADR 0011](0011-problem-reports.md), [ADR 0018](0018-learning-signals.md), [ADR 0029](0029-first-party-usage-analytics.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Supersedes: monetization, accounts, sync, hearts and leagues in the original 01/02/06 drafts

## Decision
At this stage nothing business-related is built. The user downloads the app and uses all of it, without limits.

1. **No payments.** No subscription ("Super"), paywall, in-app purchases, ads, RevenueCat or B2B.
2. **No sign-up, login or accounts.** The app opens straight into onboarding and the first lesson. Name and address gender are stored on the device only.
3. **No usage limits.** No hearts or energy, and no locked features. A mistake costs nothing except that the exercise is repeated. Legendary mode, mistake practice, offline download and (later) AI conversations are open to everyone.
4. **Progress is local only.** SQLite on the device is the sole store. There is no cloud sync and no user database. P2: export or import a backup file (local, user-initiated).
5. **Features that need identity are out:** leagues, friends, and any server-side leaderboard. Kept, all computed locally: streak, XP, daily goal, achievements. The streak freeze is earned automatically (1 per 7-day streak, max 2), with no currency. Gems are removed.
6. **Minimal backend, no user data:** a static content CDN, plus stateless Edge Functions (`stt-proxy`, later `ai-conversation`). Abuse is guarded by device attestation (App Attest / Play Integrity) and per-install rate limits, with no accounts. Speech audio is processed and discarded, never stored.
7. **Analytics:** anonymous and opt-out, using a random install ID with no PII.

## Consequences
- Store review gets simpler: no Sign in with Apple, no account-deletion flow, no subscription disclosures. The privacy labels show only anonymous diagnostics, plus audio that is sent for processing and not stored.
- Uninstalling the app loses progress. This is accepted for now, and backup export is planned for P2.
- If monetization or accounts come back later, it needs a new ADR. The local-first data model in 02 §4 is kept so that sync can be added without a rewrite.
