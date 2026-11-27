# Privacy policy and terms of use

**Published** (2026-11-10): <https://arabic-api.arabic-v1.workers.dev/privacy> and <https://arabic-api.arabic-v1.workers.dev/terms>,
Hebrew first, then English. The published text is the source: `backend/api/src/routes/legal.ts` (`PRIVACY_PAGE`,
`TERMS_PAGE`), tested in `backend/api/test/api.test.ts`. The app links both from Settings > אודות and the account screen
(`privacyPolicyUrl`, `termsUrl` in `apps/mobile/app.json`); the Play listing and the Google consent screen link `/privacy`.

Contact: kifak.app@gmail.com (Ben, 2026-10-27). Minimum age 13 (Ben, 2026-10-25).

## How the open lines of the draft were settled (2026-11-10)

- **Android backup.** `expo-secure-store`'s config plugin installs the app's backup rules
  (`secure_store_backup_rules.xml`, `secure_store_data_extraction_rules.xml`): they *include* only shared preferences and
  exclude SecureStore. So Google's phone backup holds neither the SQLite progress database nor the recordings
  (`documentDirectory/voice`) nor the sign-in tokens. The policy says so. A change to backup rules must update §4.
- **Database backups.** D1 Time Travel keeps 30 days on the paid plan and 7 on the free one; "within at most 30 days"
  is true on both.

## When to update the text

Any change to what the app or the Worker stores, sends or shows to others (a new sync field, a new report field, a new
third party, a change of retention) updates `legal.ts` in the same PR: the facts, `UPDATED_HE` / `UPDATED_EN`, and, for
a change of substance, a What's new line (policy §8). The Play Data safety answers in
[store/google-play.md](store/google-play.md) follow the same facts.

Sources of the facts: [the security review](plans/2026-10-security-review.md) ("Privacy facts for the policy"),
[ADR 0007](adr/0007-accounts-backend-sync-friends.md) §7, [ADR 0010](adr/0010-friend-day-chart-and-nudges.md),
[ADR 0011](adr/0011-problem-reports.md), [ADR 0016](adr/0016-teacher-not-game.md) §4,
[ADR 0029](adr/0029-first-party-usage-analytics.md) (the anonymous usage data: §1 of the policy, changed 2026-11-22).
