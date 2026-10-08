# ADR 0010 · A sessions-and-XP day chart on the friend profile; nudges between mutual friends

- Status: **accepted** (Ben, 2026-10-09; plan `docs/plans/2026-10-ux-streaks-friends-nudges.md`)
- Amends: [ADR 0007](0007-accounts-backend-sync-friends.md) §6 (the friend profile's chart; "no notifications about friends"). Everything else in 0001, 0002 and 0007 still holds: no chat, no leagues, no leaderboards, no ranking by XP, no analytics, no payments.

## Context

ADR 0007 §6 kept XP out of the friends feature on purpose (a list cannot be ranked by it) and ruled out notifications about friends, so that the feature could not turn into a social feed. Two learner requests ask for a little more: to see, on one friend's profile, how much that friend actually did on each of the last seven days, and to be able to tell a friend who has not studied yet today "come on, it's time", the way one would by text message, without leaving the app.

## Decision

1. **Friend day chart.** `GET /v1/users/:id/summary` (full summary only: the caller themselves or an active follower) adds `recentDays`: for the newest active day and the six days before it, the number of **sessions** (every kind: lesson, review, checkpoint, warm-up, unit test) and the **XP** of that day. The Worker stores it in `user_stats.recent_days` on the same push upsert that already computes the week's XP, so a profile read costs nothing extra. The friend profile draws the seven days that end on the viewer's today as bars (`DayBars`); the 30-day squares stay. The Friends **list** still carries no XP (`FriendRow` has no such field), nothing sorts or ranks by XP, and there is no "you versus them".
2. **Nudges.** Two people who follow **each other** (active follows both ways, no block either way) may send one another a **nudge**: one of six fixed Hebrew messages (`packages/sync-protocol/src/nudges.ts`), at most **one per sender per recipient per day**, and only while the recipient's `last_active_day` is **before the sender's today**. A nudge is not a message thread: it has no reply, no reaction and no history on the recipient's side beyond "seen". It is stored by the Worker (`nudges` table, swept after 7 days) and **delivered in-app**: the signed-in app fetches unseen nudges on foreground and after a sync, and shows them as one card on the Learn screen with a "יאללה, לומדים" button; dismissing it, or finishing a session, marks them seen. The recipient can turn nudges off in Friends settings. Push notifications are **not** part of this decision; a later ADR may add them.
   - **Free text.** A nudge may carry the sender's own text (`template: "custom"`, 1 to 80 characters, one line) only when the sender has unlocked the option on their device (seven taps on the Friends settings title). It is not discoverable in the normal UI. The usual safeguards apply: the sender is always named, a block removes the follow and so the ability to nudge, and reports stay available.
3. **No badge, no feed.** The Friends tab still has no badge and no activity feed. A nudge appears only on the Learn screen, only once, and never lists past nudges.

## Consequences

- One migration (`0007_recent_days_and_nudges.sql`): a JSON column on `user_stats` and a `nudges` table. Old servers do not send `recentDays` and old clients ignore it (optional field), like `activity30`.
- A nudge costs the sender one write and the recipient one indexed read per app open; the per-day limits (one per pair, 20 per sender) and the 60-a-minute rate limit bound abuse.
- The friend profile now shows XP per day for one person. That is more than ADR 0007 allowed and is accepted knowingly, because it is per person, on a read-only profile, and never comparative.
